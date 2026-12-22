import { timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { prisma } from "./prisma.js";

export const eraseAccount: RequestHandler = async (req, res) => {
    const expected = process.env.IDENTITY_RECRUITER_LOOKUP_TOKEN?.trim();
    const actual = req.get("Authorization") ?? "";
    const credential = Buffer.from(`Bearer ${expected}`);
    const received = Buffer.from(actual);
    if (!expected || credential.length !== received.length || !timingSafeEqual(credential, received)) {
        res.sendStatus(401);
        return;
    }
    const userId = req.params.userId;
    if (typeof userId !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(userId)) {
        res.sendStatus(400);
        return;
    }
    await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${userId}, 717))`;
        await tx.erasedAccount.upsert({ where: { userId }, create: { userId }, update: {} });
        await tx.notification.deleteMany({ where: { userId } });
        await tx.$executeRaw`UPDATE "Notification"
            SET "sourceUserId" = NULL, body = 'This update involved a deleted account.', data = data - 'candidateUserId'
            WHERE "sourceUserId" = ${userId}`;
    });
    res.sendStatus(204);
};
