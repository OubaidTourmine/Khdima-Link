import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../db/prisma";
import { HttpError } from "../../middleware/errorHandler";
import { decryptTotpSecret, encryptTotpSecret, createRecoveryCodes, createTotpEnrollment, hashRecoveryCode, verifyTotp } from "./totp";
import { generateRefreshToken, hashToken } from "./tokens";

const MFA_CHALLENGE_TTL_MS = 5 * 60 * 1000;

function publicUser(user: {
    id: string;
    email: string;
    role: string;
    firstName: string;
    lastName: string;
}) {
    return {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role: user.role,
    };
}

async function requireActiveUser(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== "ACTIVE") throw new HttpError(401, "Inactive or invalid account");
    return user;
}

export async function startEnrollment(userId: string) {
    const user = await requireActiveUser(userId);
    if (user.mfaEnabledAt) throw new HttpError(409, "Two-factor authentication is already enabled");
    const enrollment = createTotpEnrollment(user.email);
    await prisma.user.update({
        where: { id: userId, status: "ACTIVE" },
        data: { pendingTotpSecretEncrypted: encryptTotpSecret(enrollment.secret) },
    });
    return { secret: enrollment.secret, otpauthUrl: enrollment.uri };
}

export async function enable(userId: string, code: string) {
    const user = await requireActiveUser(userId);
    if (user.mfaEnabledAt || !user.pendingTotpSecretEncrypted) {
        throw new HttpError(409, "Start two-factor enrollment before confirming it");
    }
    const secret = decryptTotpSecret(user.pendingTotpSecretEncrypted);
    const step = verifyTotp(secret, code, null);
    if (step === null) throw new HttpError(401, "Invalid authenticator code");
    const recoveryCodes = createRecoveryCodes();

    try {
        await prisma.$transaction(async (tx) => {
            const activated = await tx.user.updateMany({
                where: { id: userId, status: "ACTIVE", mfaEnabledAt: null, pendingTotpSecretEncrypted: user.pendingTotpSecretEncrypted },
                data: {
                    totpSecretEncrypted: user.pendingTotpSecretEncrypted,
                    pendingTotpSecretEncrypted: null,
                    mfaEnabledAt: new Date(),
                    totpLastUsedStep: step,
                },
            });
            if (activated.count !== 1) throw new HttpError(409, "Two-factor enrollment changed; start again");
            await tx.mfaRecoveryCode.createMany({
                data: recoveryCodes.map((recoveryCode) => ({ userId, codeHash: hashRecoveryCode(recoveryCode) })),
            });
            await tx.refreshToken.updateMany({
                where: { userId, revokedAt: null },
                data: { revokedAt: new Date() },
            });
        });
    } catch (error) {
        throw error;
    }
    return { enabled: true, recoveryCodes };
}

async function consumeProof(
    tx: Prisma.TransactionClient,
    user: { id: string; totpSecretEncrypted: string | null; totpLastUsedStep: bigint | null; mfaEnabledAt: Date | null },
    code: string,
) {
    const [account] = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM "User" WHERE id = ${user.id} FOR UPDATE
    `;
    if (account?.status !== "ACTIVE") throw new HttpError(401, "Inactive or invalid account");
    if (!user.mfaEnabledAt) throw new HttpError(409, "Two-factor authentication is not enabled");
    if (/^\d{6}$/.test(code) && user.totpSecretEncrypted) {
        const step = verifyTotp(decryptTotpSecret(user.totpSecretEncrypted), code, user.totpLastUsedStep);
        if (step === null) throw new HttpError(401, "Invalid or already used two-factor code");
        const updated = await tx.user.updateMany({
            where: {
                id: user.id,
                mfaEnabledAt: { not: null },
                OR: [
                    { totpLastUsedStep: null },
                    { totpLastUsedStep: { lt: step } },
                ],
            },
            data: { totpLastUsedStep: step },
        });
        if (updated.count !== 1) throw new HttpError(401, "Invalid or already used two-factor code");
        return;
    }

    const consumed = await tx.mfaRecoveryCode.deleteMany({
        where: { userId: user.id, codeHash: hashRecoveryCode(code) },
    });
    if (consumed.count !== 1) throw new HttpError(401, "Invalid or already used recovery code");
}

export async function createLoginChallenge(userId: string) {
    const token = generateRefreshToken();
    const now = new Date();
    await prisma.mfaChallenge.deleteMany({ where: { expiresAt: { lte: now } } });
    await prisma.$transaction(async tx => {
        const [account] = await tx.$queryRaw<{ status: string }[]>`
            SELECT status FROM "User" WHERE id = ${userId} FOR UPDATE
        `;
        if (account?.status !== "ACTIVE") throw new HttpError(401, "Inactive or invalid account");
        await tx.mfaChallenge.create({
            data: { userId, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + MFA_CHALLENGE_TTL_MS) },
        });
    });
    return { mfaRequired: true as const, challengeToken: token };
}

export async function completeLoginChallenge(challengeToken: string, code: string) {
    const challenge = await prisma.mfaChallenge.findUnique({
        where: { tokenHash: hashToken(challengeToken) },
        include: { user: true },
    });
    const now = new Date();
    if (!challenge || challenge.consumedAt || challenge.expiresAt <= now || challenge.user.status !== "ACTIVE") {
        throw new HttpError(401, "Invalid or expired two-factor challenge");
    }
    const user = challenge.user;
    await prisma.$transaction(async (tx) => {
        await consumeProof(tx, user, code);
        const consumed = await tx.mfaChallenge.updateMany({
            where: { id: challenge.id, consumedAt: null, expiresAt: { gt: now } },
            data: { consumedAt: now },
        });
        if (consumed.count !== 1) throw new HttpError(401, "Invalid or expired two-factor challenge");
    });
    return publicUser(user);
}

export async function disable(userId: string, code: string) {
    await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({ where: { id: userId } });
        if (!user || user.status !== "ACTIVE") throw new HttpError(401, "Inactive or invalid account");
        await consumeProof(tx, user, code);
        await tx.user.update({
            where: { id: userId },
            data: {
                totpSecretEncrypted: null,
                pendingTotpSecretEncrypted: null,
                mfaEnabledAt: null,
                totpLastUsedStep: null,
            },
        });
        await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
    });
    return { enabled: false };
}

export async function regenerateRecoveryCodes(userId: string, code: string) {
    const recoveryCodes = createRecoveryCodes();
    await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({ where: { id: userId } });
        if (!user || user.status !== "ACTIVE") throw new HttpError(401, "Inactive or invalid account");
        await consumeProof(tx, user, code);
        await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
        await tx.mfaRecoveryCode.createMany({
            data: recoveryCodes.map((recoveryCode) => ({ userId, codeHash: hashRecoveryCode(recoveryCode) })),
        });
    });
    return { recoveryCodes };
}

export async function status(userId: string) {
    const user = await requireActiveUser(userId);
    const recoveryCodeCount = await prisma.mfaRecoveryCode.count({ where: { userId } });
    return { enabled: Boolean(user.mfaEnabledAt), recoveryCodeCount };
}
