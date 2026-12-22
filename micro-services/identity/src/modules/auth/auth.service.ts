import crypto from "node:crypto";
import { prisma } from "../../db/prisma";
import { env } from "../../config/env";
import { HttpError } from "../../middleware/errorHandler";
import { hashPassword, verifyPassword, verifyDummy } from "./password";
import { signAccessToken, generateRefreshToken, hashToken } from "./tokens";
import { getSessionOptions } from "./session-options";
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { RegisterInput, LoginInput, GoogleLoginInput, AdminUserUpdateInput } from "./auth.schemas";
import { createLoginChallenge } from "./mfa.service";

const publicUser = (u: {
    id: string;
    email: string;
    role: string;
    firstName: string;
    lastName: string;
}) => ({
    id: u.id,
    email: u.email,
    role: u.role,
    firstName: u.firstName,
    lastName: u.lastName,
});

const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

async function verifyGoogleCredential(idToken: string) {
    if (!env.GOOGLE_CLIENT_ID) throw new HttpError(503, "Google sign-in is not configured");
    let claims;
    try {
        ({ payload: claims } = await jwtVerify(idToken, googleKeys, {
            algorithms: ["RS256"],
            audience: env.GOOGLE_CLIENT_ID,
            issuer: GOOGLE_ISSUERS,
        }));
    } catch {
        throw new HttpError(401, "Invalid Google credential");
    }

    const subject = claims.sub;
    const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
    if (!subject || !email || claims.email_verified !== true) {
        throw new HttpError(401, "Google account must have a verified email");
    }
    const firstName = typeof claims.given_name === "string" ? claims.given_name.trim() : "";
    const lastName = typeof claims.family_name === "string" ? claims.family_name.trim() : "";
    return { subject, email, firstName, lastName };
}

export async function googleLogin(input: GoogleLoginInput) {
    const { subject, email, firstName, lastName } = await verifyGoogleCredential(input.idToken);
    let user = await prisma.user.findFirst({
        where: { oauthAccounts: { some: { provider: "GOOGLE", providerUserId: subject } } },
    });

    if (!user) {
        const existingEmail = await prisma.user.findUnique({ where: { email }, select: { id: true } });
        if (existingEmail) {
            throw new HttpError(409, "An account with this email already exists. Sign in to it, then link Google from your account settings.");
        }
        if (!input.role) throw new HttpError(400, "Role is required for a new Google account");
        if (!firstName || !lastName || firstName.length > 100 || lastName.length > 100) {
            throw new HttpError(400, "Google account must provide a valid first and last name");
        }
        try {
            user = await prisma.user.create({
                data: {
                    email,
                    firstName,
                    lastName,
                    role: input.role,
                    emailVerifiedAt: new Date(),
                    oauthAccounts: { create: { provider: "GOOGLE", providerUserId: subject } },
                },
            });
        } catch (error) {
            if (!(typeof error === "object" && error !== null && "code" in error && error.code === "P2002")) throw error;
            const linked = await prisma.oAuthAccount.findUnique({
                where: { provider_providerUserId: { provider: "GOOGLE", providerUserId: subject } },
            });
            user = linked ? await prisma.user.findUnique({ where: { id: linked.userId } }) : null;
            if (!user) {
                const emailOwner = await prisma.user.findUnique({ where: { email }, select: { id: true } });
                if (emailOwner) throw new HttpError(409, "An account with this email already exists. Sign in to it, then link Google from your account settings.");
                throw error;
            }
        }
    }

    if (!user || user.status !== "ACTIVE") throw new HttpError(401, "Invalid Google credential");
    return createLoginResult(user);
}

export async function linkGoogleAccount(userId: string, idToken: string) {
    const { subject, email } = await verifyGoogleCredential(idToken);
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== "ACTIVE") throw new HttpError(401, "Inactive or invalid account");

    const linked = await prisma.oAuthAccount.findUnique({
        where: { provider_providerUserId: { provider: "GOOGLE", providerUserId: subject } },
    });
    if (linked) {
        if (linked.userId !== userId) throw new HttpError(409, "This Google account is linked to another HireFlow account");
        return publicUser(user);
    }

    const emailOwner = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (emailOwner && emailOwner.id !== userId) {
        throw new HttpError(409, "This Google email belongs to another HireFlow account");
    }
    try {
        await prisma.oAuthAccount.create({ data: { userId, provider: "GOOGLE", providerUserId: subject } });
    } catch (error) {
        if (!(typeof error === "object" && error !== null && "code" in error && error.code === "P2002")) throw error;
        const racedLink = await prisma.oAuthAccount.findUnique({
            where: { provider_providerUserId: { provider: "GOOGLE", providerUserId: subject } },
        });
        if (racedLink?.userId !== userId) throw new HttpError(409, "This Google account is linked to another HireFlow account");
    }
    return publicUser(user);
}

export async function reauthenticateForMfa(
    userId: string,
    proof: { password: string } | { googleIdToken: string },
) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== "ACTIVE") throw new HttpError(401, "Inactive or invalid account");

    if ("password" in proof) {
        if (!user.passwordHash || !(await verifyPassword(user.passwordHash, proof.password))) {
            throw new HttpError(401, "Reauthentication failed");
        }
        return;
    }

    const { subject } = await verifyGoogleCredential(proof.googleIdToken);
    const linked = await prisma.oAuthAccount.findUnique({
        where: { provider_providerUserId: { provider: "GOOGLE", providerUserId: subject } },
    });
    if (linked?.userId !== userId) throw new HttpError(401, "Reauthentication failed");
}

export async function register(input: RegisterInput) {
    const passwordHash = await hashPassword(input.password);
    try {
        const user = await prisma.user.create({
            data: {
                firstName: input.firstName,
                lastName: input.lastName,
                email: input.email,
                passwordHash,
                role: input.role,
            },
        });
        return publicUser(user);
    } catch (e) {
        if (typeof e === "object" && e !== null && "code" in e && e.code === "P2002") {
            throw new HttpError(409, "Email already in use");
        }
        throw e;
    }
}

export async function issueSession(
    user: {
        id: string;
        email: string;
        role: string;
        firstName: string;
        lastName: string;
    },
    familyId: string = crypto.randomUUID(),
    rememberMe = false,
    authenticatedAt: Date | null = new Date(),
) {
    const refreshToken = generateRefreshToken();
    const { expiresAt } = getSessionOptions(rememberMe);
    await prisma.$transaction(async db => {
        const [current] = await db.$queryRaw<{ status: string }[]>`
            SELECT status FROM "User" WHERE id = ${user.id} FOR UPDATE
        `;
        if (current?.status !== "ACTIVE") throw new HttpError(401, "Inactive or invalid account");
        await db.refreshToken.create({
            data: { userId: user.id, tokenHash: hashToken(refreshToken), familyId, rememberMe, expiresAt, authenticatedAt },
        });
    });
    return {
        accessToken: await signAccessToken(user, authenticatedAt),
        refreshToken,
        rememberMe,
        user: publicUser(user),
    };
}

async function createLoginResult(user: {
    id: string;
    email: string;
    role: string;
    firstName: string;
    lastName: string;
    mfaEnabledAt?: Date | null;
}, rememberMe = false) {
    if (user.mfaEnabledAt) return { ...await createLoginChallenge(user.id), rememberMe };
    return issueSession(user, undefined, rememberMe);
}

export async function login(input: LoginInput) {
    const user = await prisma.user.findUnique({ where: { email: input.email } });

    if (!user || !user.passwordHash) {
        await verifyDummy(input.password);
        throw new HttpError(401, "Invalid credentials");
    }
    if (!(await verifyPassword(user.passwordHash, input.password))) {
        throw new HttpError(401, "Invalid credentials");
    }
    if (user.status !== "ACTIVE") {
        throw new HttpError(401, "Invalid credentials");
    }
    return createLoginResult(user, input.rememberMe ?? false);
}

export async function refresh(rawToken: string) {
    const row = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashToken(rawToken) },
        include: { user: true },
    });
    if (!row) throw new HttpError(401, "Invalid refresh token");

    const revokeFamily = () =>
        prisma.refreshToken.updateMany({
            where: { familyId: row.familyId, revokedAt: null },
            data: { revokedAt: new Date() },
        });

    if (row.revokedAt) {
        await revokeFamily();
        throw new HttpError(401, "Invalid refresh token");
    }
    const now = new Date();

    if (row.expiresAt <= now) {
        await revokeFamily();
        throw new HttpError(401, "Invalid refresh token");
    }

    if (row.user.status !== "ACTIVE") {
        await prisma.refreshToken.updateMany({
            where: { userId: row.userId, revokedAt: null },
            data: { revokedAt: now },
        });
        throw new HttpError(401, "Invalid refresh token");
    }

    const claimed = await prisma.refreshToken.updateMany({
        where: { id: row.id, revokedAt: null },
        data: { revokedAt: new Date() },
    });
    if (claimed.count === 0) {
        await revokeFamily();
        throw new HttpError(401, "Invalid refresh token");
    }

    return issueSession(row.user, row.familyId, row.rememberMe, row.authenticatedAt);
}

export async function logout(rawToken: string) {
    await prisma.refreshToken.updateMany({
        where: { tokenHash: hashToken(rawToken), revokedAt: null },
        data: { revokedAt: new Date() },
    });
}

export async function getMe(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new HttpError(404, "User not found");
    return publicUser(user);
}

export async function listUsers(limit: number, offset: number) {
    const [users, total] = await prisma.$transaction([
        prisma.user.findMany({
            select: { id: true, email: true, role: true, status: true, emailVerifiedAt: true, createdAt: true },
            orderBy: { createdAt: "desc" },
            take: limit,
            skip: offset,
        }),
        prisma.user.count(),
    ]);
    return { users, total, limit, offset };
}

export async function updateUser(userId: string, input: AdminUserUpdateInput) {
    const current = await prisma.user.findUnique({ where: { id: userId } });
    if (!current) throw new HttpError(404, "User not found");
    if (current.status === "DELETING" || current.status === "DELETED") {
        throw new HttpError(409, "Account deletion has started");
    }
    const willLoseAdminAccess = current.role === "ADMIN" && current.status === "ACTIVE"
        && (input.role !== undefined && input.role !== "ADMIN" || input.status === "SUSPENDED");
    if (willLoseAdminAccess) {
        const activeAdmins = await prisma.user.count({ where: { role: "ADMIN", status: "ACTIVE" } });
        if (activeAdmins <= 1) throw new HttpError(409, "Cannot remove or suspend the last active administrator");
    }
    const [user] = await prisma.user.updateManyAndReturn({
        where: { id: userId, status: { in: ["ACTIVE", "SUSPENDED"] } },
        data: input,
        select: { id: true, email: true, role: true, status: true, emailVerifiedAt: true, createdAt: true },
    });
    if (!user) throw new HttpError(409, "Account deletion has started");
    if (user.status === "SUSPENDED") {
        await prisma.refreshToken.updateMany({
            where: { userId, revokedAt: null },
            data: { revokedAt: new Date() },
        });
    }
    return user;
}
