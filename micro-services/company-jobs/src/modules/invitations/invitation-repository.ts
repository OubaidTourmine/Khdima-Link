import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";

const invitationDetails = { company: { select: { name: true } } } satisfies Prisma.CompanyInvitationInclude;

export function findInvitation(id: string, db: Prisma.TransactionClient = prisma) {
    return db.companyInvitation.findUnique({ where: { id }, include: invitationDetails });
}

export function listInvitations(where: Prisma.CompanyInvitationWhereInput) {
    return prisma.companyInvitation.findMany({
        where, include: invitationDetails, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
}

export function findPendingInvitation(companyId: number, recruiterUserId: string, db: Prisma.TransactionClient) {
    return db.companyInvitation.findFirst({ where: { companyId, recruiterUserId, status: "PENDING" }, select: { id: true } });
}

export function createInvitation(data: Prisma.CompanyInvitationUncheckedCreateInput, db: Prisma.TransactionClient) {
    return db.companyInvitation.create({ data, include: invitationDetails });
}

export function respondToInvitation(id: string, status: "ACCEPTED" | "DECLINED" | "CANCELLED", now: Date, db: Prisma.TransactionClient) {
    return db.companyInvitation.update({
        where: { id }, data: { status, respondedAt: now }, include: invitationDetails,
    });
}

export function expireInvitations(recruiterUserId: string, now: Date, db: Prisma.TransactionClient) {
    return db.companyInvitation.updateMany({
        where: { recruiterUserId, status: "PENDING", expiresAt: { lte: now } },
        data: { status: "EXPIRED" },
    });
}

export async function closePendingInvitations(recruiterUserId: string, now: Date, db: Prisma.TransactionClient) {
    await expireInvitations(recruiterUserId, now, db);
    await db.companyInvitation.updateMany({
        where: { recruiterUserId, status: "PENDING" },
        data: { status: "CANCELLED", respondedAt: now },
    });
}

export function cancelCompanyInvitations(companyId: number, now: Date, db: Prisma.TransactionClient) {
    return db.companyInvitation.updateMany({
        where: { companyId, status: "PENDING" },
        data: { status: "CANCELLED", respondedAt: now },
    });
}
