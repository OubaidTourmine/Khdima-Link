import { deleteCvFile } from "../utils/file-storage.js";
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
        const files = await tx.cV.findMany({ where: { candidateUserId: userId }, select: { storageKey: true } });
        await tx.erasedCvFile.createMany({ data: files.map(file => ({ ...file, userId })), skipDuplicates: true });
        const candidate = { candidateUserId: userId };
        await tx.applicationStatusHistory.updateMany({ where: { application: candidate }, data: { pendingNotificationId: null } });
        await tx.application.updateMany({
            where: candidate, data: { candidateErased: true, candidateUserId: null, candidateId: null, candidateName: null, candidateAvatarUrl: null, applicationNote: null },
        });
        await tx.application.updateMany({
            where: { cv: { candidateUserId: userId } }, data: { cvId: null },
        });
        await tx.cV.deleteMany({ where: candidate });
        for (const [state, terminal] of [["CLOSED", true], ["AWAITING_REASSIGNMENT", false]] as const) {
            await tx.application.updateMany({
                where: { recruiterUserId: userId, status: { [terminal ? "in" : "notIn"]: ["ACCEPTED", "REJECTED"] } },
                data: { recruiterUserId: null, recruiterMembershipId: null, assignmentState: state, assignmentVersion: { increment: 1 } },
            });
        }
        await tx.application.updateMany({ where: { decidedBy: userId }, data: { decidedBy: null } });
        await tx.interview.updateMany({ where: { scheduledBy: userId }, data: { scheduledBy: null, meetingUrl: null, location: null } });
        await tx.applicationStatusHistory.updateMany({ where: { changedBy: userId }, data: { changedBy: null, note: null } });
        await tx.applicationAssignmentHistory.updateMany({ where: { previousRecruiterId: userId }, data: { previousRecruiterId: null } });
        await tx.applicationAssignmentHistory.updateMany({ where: { newRecruiterId: userId }, data: { newRecruiterId: null } });
        await tx.applicationAssignmentHistory.updateMany({ where: { actorUserId: userId }, data: { actorUserId: null } });
        await tx.$executeRaw`UPDATE "EndedMembership" SET payload =
            (CASE WHEN payload->>'identityUserId' = ${userId} THEN payload - 'identityUserId' ELSE payload END)
            - (CASE WHEN payload->>'actorUserId' = ${userId} THEN 'actorUserId' ELSE '' END)
            WHERE payload->>'identityUserId' = ${userId} OR payload->>'actorUserId' = ${userId}`;
    });
    const pending = await prisma.erasedCvFile.findMany({ where: { userId } });
    for (const { storageKey } of pending) {
        await deleteCvFile(storageKey).catch(error => {
            if (error?.code !== "ENOENT") throw error;
        });
        await prisma.erasedCvFile.deleteMany({ where: { storageKey, userId } });
    }
    res.sendStatus(204);
};
