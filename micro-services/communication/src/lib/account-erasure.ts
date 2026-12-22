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
        await tx.message.updateMany({
            where: { senderUserId: userId }, data: { senderErased: true, senderUserId: null, senderId: null, text: "[Deleted message]" },
        });
        await tx.conversation.updateMany({
            where: { candidateUserId: userId }, data: { participantErased: true, candidateUserId: null, candidateId: null, candidateLastReadMessageId: null },
        });
        await tx.conversation.updateMany({
            where: { recruiterUserId: userId }, data: { participantErased: true, recruiterUserId: null, recruiterId: null, recruiterLastReadMessageId: null },
        });
    });
    res.sendStatus(204);
};
