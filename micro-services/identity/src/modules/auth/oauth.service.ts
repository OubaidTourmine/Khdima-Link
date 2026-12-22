import { prisma } from "../../db/prisma";
import type { User } from "@prisma/client";
import { issueSession } from "./auth.service";
import { emailSchema } from "./auth.schemas";
import type { FortytwoProfile } from "./fortytwo.client";
import type { OAuthErrorCode } from "./oauth.errors";

type OAuthLoginResult =
    | { session: Awaited<ReturnType<typeof issueSession>> }
    | { error: OAuthErrorCode };
type OAuthLookupResult = { user: User } | { error: "oauth_email_already_registered" };

function isUniqueConstraintError(error: unknown) {
    return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

function candidateNames(profile: FortytwoProfile, email: string) {
    const suppliedName = [profile.firstName.trim(), profile.lastName.trim()].filter(Boolean).join(" ");
    const fallbackName = profile.login.trim() || email.slice(0, email.indexOf("@"));
    const displayName = (suppliedName || fallbackName).trim().replace(/\s+/g, " ").slice(0, 100).trim();
    const splitAt = displayName.indexOf(" ");
    return splitAt === -1
        ? { firstName: displayName, lastName: "" }
        : { firstName: displayName.slice(0, splitAt), lastName: displayName.slice(splitAt + 1) };
}

async function findAfterUniqueConstraint(
    providerUserId: string,
    email: string,
): Promise<{ user: User } | { error: "oauth_email_already_registered" } | null> {
    const linked = await prisma.oAuthAccount.findUnique({
        where: { provider_providerUserId: { provider: "FORTYTWO", providerUserId } },
        include: { user: true },
    });
    if (linked) return { user: linked.user };

    const emailOwner = await prisma.user.findUnique({ where: { email } });
    if (emailOwner) return { error: "oauth_email_already_registered" as const };
    return null;
}

export async function loginWithFortytwo(profile: FortytwoProfile, rememberMe: boolean): Promise<OAuthLoginResult> {
    const parsedEmail = emailSchema.safeParse(profile.email);
    if (!parsedEmail.success) return { error: "oauth_failed" };
    const email = parsedEmail.data;
    const providerUserId = String(profile.id);

    let user: User;
    try {
        const result = await prisma.$transaction<OAuthLookupResult>(async (tx) => {
            const linked = await tx.oAuthAccount.findUnique({
                where: { provider_providerUserId: { provider: "FORTYTWO", providerUserId } },
                include: { user: true },
            });
            if (linked) return { user: linked.user };

            const emailOwner = await tx.user.findUnique({ where: { email }, select: { id: true } });
            if (emailOwner) return { error: "oauth_email_already_registered" as const };

            const names = candidateNames(profile, email);
            const created = await tx.user.create({
                data: {
                    ...names,
                    email,
                    passwordHash: null,
                    role: "CANDIDATE",
                    candidateProfile: { create: {} },
                    oauthAccounts: { create: { provider: "FORTYTWO", providerUserId } },
                },
            });
            return { user: created };
        });
        if ("error" in result) return result;
        user = result.user;
    } catch (error) {
        if (!isUniqueConstraintError(error)) throw error;
        const winner = await findAfterUniqueConstraint(providerUserId, email);
        if (!winner) throw error;
        if ("error" in winner) return { error: winner.error };
        user = winner.user;
    }

    if (user.status !== "ACTIVE") return { error: "account_disabled" };
    // A 42 session that has not completed this account's MFA cannot authorize deletion.
    return { session: await issueSession(user, undefined, rememberMe, user.mfaEnabledAt ? null : new Date()) };
}
