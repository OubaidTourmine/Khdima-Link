import { isDeepStrictEqual } from "node:util";
import type { Prisma } from "../../generated/prisma/client.js";
import type { AssignmentAction } from "../../generated/prisma/enums.js";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../utils/app-error.js";

type Assignment = { recruiterUserId: string | null; recruiterMembershipId: string | null };
export type MembershipEnded = {
    id: string;
    payload: {
        membershipId: string; companyId: number; identityUserId: string;
        actorUserId: string; role: "OWNER" | "RECRUITER"; departedAt: string;
    };
};

export async function lockAssignmentMemberships(db: Prisma.TransactionClient, ...ids: string[]) {
    for (const id of [...new Set(ids)].sort()) {
        await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}::text, 1600))`;
    }
}

export async function requireOpenMemberships(db: Prisma.TransactionClient, ...ids: string[]) {
    await lockAssignmentMemberships(db, ...ids);
    if (await db.endedMembership.findFirst({ where: { membershipId: { in: ids } }, select: { membershipId: true } })) {
        throw new AppError(409, "A membership has ended");
    }
}

export function recordAssignment(
    db: Prisma.TransactionClient, applicationId: number, version: number, action: AssignmentAction,
    actorUserId: string | null, previous: Assignment, next: Assignment,
) {
    return db.applicationAssignmentHistory.create({ data: {
        applicationId, version, action, actorUserId,
        previousRecruiterId: previous.recruiterUserId, previousMembershipId: previous.recruiterMembershipId,
        newRecruiterId: next.recruiterUserId, newMembershipId: next.recruiterMembershipId,
    } });
}

export async function applyMembershipEnded({ id, payload }: MembershipEnded) {
    const { membershipId, companyId, identityUserId, actorUserId, ...details } = payload;
    const anonymous = "00000000-0000-4000-8000-000000000000";
    return prisma.$transaction(async db => {
        const ids = [...new Set([identityUserId, actorUserId])].sort();
        await lockAssignmentMemberships(db, id, membershipId);
        for (const userId of ids) {
            await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${userId}, 717))`;
        }
        const deleted = await db.erasedAccount.findMany({ where: { userId: { in: ids } } });
        const erased = (userId: string) => userId === anonymous || deleted.some(row => row.userId === userId);
        const storedPayload = {
            membershipId, companyId, ...details,
            ...(!erased(identityUserId) && { identityUserId }),
            ...(!erased(actorUserId) && { actorUserId }),
        };
        const existing = await db.endedMembership.findFirst({
            where: { OR: [{ eventId: id }, { membershipId }] },
        });
        if (existing) {
            if (existing.eventId === id && existing.membershipId === membershipId && isDeepStrictEqual(existing.payload, storedPayload)) return;
            if (existing.eventId === id && existing.membershipId === membershipId &&
                existing.payload && typeof existing.payload === "object" && !Array.isArray(existing.payload)) {
                const { identityUserId: previousUser, actorUserId: previousActor, ...previousDetails } = existing.payload;
                const { identityUserId: nextUser, actorUserId: nextActor, ...nextDetails } = storedPayload;
                if (isDeepStrictEqual(previousDetails, nextDetails) &&
                    (previousUser === nextUser || nextUser === undefined) &&
                    (previousActor === nextActor || nextActor === undefined)) {
                    await db.endedMembership.update({ where: { membershipId }, data: { payload: storedPayload } });
                    return;
                }
            }
            throw new AppError(409, "Conflicting membership event");
        }
        await db.endedMembership.create({ data: { eventId: id, membershipId, payload: storedPayload } });
        const current = await db.application.findMany({
            where: { recruiterMembershipId: membershipId, recruiterCompanyId: companyId, ...(!erased(identityUserId) && { recruiterUserId: identityUserId }) },
            select: { id: true, status: true, recruiterUserId: true, recruiterMembershipId: true },
        });
        const cleared = { recruiterUserId: null, recruiterMembershipId: null };
        for (const application of current) {
            const assignmentState = application.status === "ACCEPTED" || application.status === "REJECTED"
                ? "CLOSED" : "AWAITING_REASSIGNMENT";
            const updated = await db.application.update({
                where: { id: application.id },
                data: { ...cleared, assignmentState, assignmentVersion: { increment: 1 } },
                select: { assignmentVersion: true },
            });
            await recordAssignment(db, application.id, updated.assignmentVersion, "MEMBERSHIP_ENDED", erased(actorUserId) ? null : actorUserId,
                erased(identityUserId) ? { ...application, recruiterUserId: null } : application, cleared);
        }
    });
}

export type QueueFilter = { page: number; limit: number; jobId?: number; status?: "SHORTLISTED" | "INTERVIEW" };

export async function findReassignmentQueue(companyId: number, filter: QueueFilter) {
    const { page, limit, jobId, status } = filter;
    const where = {
        recruiterCompanyId: companyId, assignmentState: "AWAITING_REASSIGNMENT",
        ...(jobId === undefined ? {} : { jobId }),
        status: status ?? { in: ["SHORTLISTED", "INTERVIEW"] },
    } satisfies Prisma.ApplicationWhereInput;
    const [applications, total] = await prisma.$transaction([
        prisma.application.findMany({
            where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * limit, take: limit,
            select: { id: true, jobId: true, status: true, assignmentState: true, assignmentVersion: true, createdAt: true },
        }),
        prisma.application.count({ where }),
    ], { isolationLevel: "RepeatableRead" });
    return { applications, pagination: { page, limit, total } };
}

export async function reassignApplication(
    applicationId: number, companyId: number, expectedVersion: number, actor: { id: string; membershipId: string },
    replacement: { id: string; membershipId: string },
) {
    return prisma.$transaction(async db => {
        await requireOpenMemberships(db, actor.membershipId, replacement.membershipId);
        const current = await db.application.findUnique({ where: { id: applicationId } });
        if (!current || current.recruiterCompanyId !== companyId) throw new AppError(404, "Application not found");
        const next = { recruiterUserId: replacement.id, recruiterMembershipId: replacement.membershipId };
        const [updated] = await db.application.updateManyAndReturn({
            where: {
                id: applicationId, recruiterCompanyId: companyId, assignmentState: "AWAITING_REASSIGNMENT",
                assignmentVersion: expectedVersion, status: { in: ["SHORTLISTED", "INTERVIEW"] },
            },
            data: { ...next, assignmentState: "ASSIGNED", assignmentVersion: { increment: 1 }, chatHandoffPending: true },
            select: { id: true, recruiterUserId: true, status: true, assignmentState: true, assignmentVersion: true },
        });
        if (!updated) throw new AppError(409, "Application assignment changed or is no longer awaiting reassignment");
        await recordAssignment(db, applicationId, updated.assignmentVersion, "REASSIGNED", actor.id, current, next);
        return updated;
    });
}
