import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../../db/prisma";
import { HttpError } from "../../middleware/errorHandler";
import { verifyAccessToken } from "./tokens";

const confirmation = z.strictObject({ confirm: z.literal("DELETE") });
const recentAuthenticationSeconds = 5 * 60;
const ownerConflict = "Transfer ownership or delete the company before deleting your account.";

function membershipDeletionConfig() {
    const origin = process.env.JOBS_SERVICE_URL;
    const token = process.env.IDENTITY_RECRUITER_LOOKUP_TOKEN?.trim();
    if (!origin || !token) throw new HttpError(503, "Account deletion is temporarily unavailable.");
    return { origin, token };
}

async function finishDeletion(userId: string): Promise<"deleted" | "last-owner" | "inactive"> {
    return prisma.$transaction(async db => {
        const [user] = await db.$queryRaw<{ status: string }[]>`
            SELECT status FROM "User" WHERE id = ${userId} FOR UPDATE
        `;
        if (await db.accountErasure.findUnique({ where: { userId } })) return "deleted";
        if (user?.status !== "DELETING") return "inactive";

        const { origin, token } = membershipDeletionConfig();
        const path = `/internal/recruiters/${encodeURIComponent(userId)}/account-membership`;
        let result;
        try {
            result = await fetch(new URL(path, origin), {
                method: "DELETE",
                headers: { Authorization: `Bearer ${token}` },
                redirect: "error",
                signal: AbortSignal.timeout(3500),
            });
        } catch {
            throw new HttpError(503, "Account deletion is pending. Please retry.");
        }
        if (result.status === 409) {
            const body = await result.json().catch(() => null);
            if (body?.error === ownerConflict) {
                await db.user.update({ where: { id: userId }, data: { status: "ACTIVE" } });
                return "last-owner";
            }
        }
        if (result.status !== 204) throw new HttpError(503, "Account deletion is pending. Please retry.");

        // Cascades remove profiles, provider links, refresh sessions and MFA records.
        await db.accountErasure.create({ data: { userId } });
        await db.user.delete({ where: { id: userId } });
        return "deleted";
    }, { timeout: 8000 });
}

async function eraseServiceData(userId: string) {
    const pending = await prisma.accountErasure.findUnique({ where: { userId } });
    if (!pending?.pending) return;
    const { origin: company, token } = membershipDeletionConfig();
    const id = encodeURIComponent(userId);
    const erasurePath = `/internal/account-erasure/${id}`;
    const destinations = [
        new URL(`/internal/recruiters/${id}/account-membership`, company),
        new URL(erasurePath, process.env.HIRING_SERVICE_URL || "http://hiring:3000"),
        new URL(erasurePath, process.env.COMMUNICATION_SERVICE_URL || "http://communication:3000"),
        new URL(erasurePath, process.env.NOTIFICATION_SERVICE_URL || "http://notification:3000"),
    ];
    const results = await Promise.allSettled(destinations.map(async url => {
        const response = await fetch(url, {
            method: "DELETE", headers: { Authorization: `Bearer ${token}` },
            redirect: "error", signal: AbortSignal.timeout(5000),
        });
        await response.body?.cancel();
        if (response.status !== 204) throw new Error("Erasure service did not confirm cleanup");
    }));
    if (results.some(result => result.status === "rejected")) {
        await prisma.accountErasure.updateMany({ where: { userId, pending: true }, data: { updatedAt: new Date() } });
        throw new HttpError(503, "Account deletion is pending. Please retry.");
    }
    await prisma.accountErasure.updateMany({ where: { userId, pending: true }, data: { pending: false } });
}

export async function deleteMyAccount(req: Request, res: Response) {
    res.setHeader("Cache-Control", "no-store");
    const token = /^Bearer ([^\s,]+)$/i.exec(req.get("Authorization") ?? "")?.[1];
    const claims = token && await verifyAccessToken(token).catch(() => undefined);
    if (!claims || typeof claims.sub !== "string") throw new HttpError(401, "Invalid or expired token");
    if (!confirmation.safeParse(req.body).success) throw new HttpError(400, 'Send only {"confirm":"DELETE"}.');
    const userId = claims.sub;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user && await prisma.accountErasure.findUnique({ where: { userId } })) {
        await eraseServiceData(userId);
        res.status(204).end();
        return;
    }
    if (!user || user.status === "SUSPENDED") throw new HttpError(401, "Inactive or invalid account");
    if (user.role !== "CANDIDATE" && user.role !== "RECRUITER") throw new HttpError(403, "Insufficient permissions");

    if (user.status === "ACTIVE") {
        const age = typeof claims.auth_time === "number" ? Date.now() / 1000 - claims.auth_time : Infinity;
        if (!Number.isFinite(age) || age < 0 || age >= recentAuthenticationSeconds ||
            (user.mfaEnabledAt && Number(claims.auth_time) < Math.floor(user.mfaEnabledAt.getTime() / 1000))) {
            throw new HttpError(403, "Sign in again before deleting your account.");
        }
        membershipDeletionConfig();
        await prisma.user.updateMany({
            where: { id: userId, status: "ACTIVE", role: user.role, mfaEnabledAt: user.mfaEnabledAt },
            data: { status: "DELETING" },
        });
    }
    const result = await finishDeletion(userId);
    if (result === "last-owner") throw new HttpError(409, ownerConflict);
    if (result === "inactive") throw new HttpError(409, "Account changed. Sign in again and retry.");
    await eraseServiceData(userId);
    // The old session is revoked in the database. A late response must not
    // overwrite the browser cookie for a newly registered account.
    res.status(204).end();
}

export function startAccountDeletionRetries() {
    let running = false;
    const timer = setInterval(async () => {
        if (running) return;
        running = true;
        try {
            const pending = await prisma.user.findMany({
                where: { status: "DELETING", updatedAt: { lt: new Date(Date.now() - 10000) } },
                select: { id: true },
                orderBy: [{ updatedAt: "asc" }, { id: "asc" }], take: 20,
            });
            const erasures = await prisma.accountErasure.findMany({
                where: { pending: true, updatedAt: { lt: new Date(Date.now() - 10000) } },
                select: { userId: true }, orderBy: [{ updatedAt: "asc" }, { userId: "asc" }], take: 20,
            });
            await Promise.allSettled(erasures.map(({ userId }) => eraseServiceData(userId)));
            for (const { id } of pending) {
                await finishDeletion(id).catch(async () => {
                    // Move a failing account to the back of the queue.
                    await prisma.user.updateMany({ where: { id, status: "DELETING" }, data: { updatedAt: new Date() } });
                });
            }
        } catch {
            console.error("Account deletion retry scan failed");
        } finally {
            running = false;
        }
    }, 15_000);
    timer.unref();
}
