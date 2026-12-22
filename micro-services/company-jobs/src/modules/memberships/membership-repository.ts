import type { CompanyMember, Prisma } from "../../generated/prisma/client.js";
import type { CompanyRole } from "../../generated/prisma/enums.js";
import { prisma } from "../../lib/prisma.js";
import { closePendingInvitations } from "../invitations/invitation-repository.js";
import { MembershipError } from "./membership-error.js";

export function withRecruiterMembershipLock<T>(identityUserId: string, action: (db: Prisma.TransactionClient) => Promise<T>) {
    return prisma.$transaction(async db => {
        // Paths needing both locks always acquire the recipient lock first.
        await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${identityUserId}::text, 0))`;
        return action(db);
    }, { isolationLevel: "ReadCommitted" });
}

export async function lockCompanyMembership(companyId: number, db: Prisma.TransactionClient) {
    const rows = await db.$queryRaw<{ id: number }[]>`
        SELECT id FROM "Company" WHERE id = ${companyId} AND "deletedAt" IS NULL FOR UPDATE
    `;
    return rows.length !== 0;
}

export function withCompanyMembershipLock<T>(companyId: number, action: (db: Prisma.TransactionClient) => Promise<T>) {
    return prisma.$transaction(async db => await lockCompanyMembership(companyId, db) ? action(db) : null,
        { isolationLevel: "ReadCommitted" });
}

export function findCompanyMembership(companyId: number, identityUserId: string, db: Prisma.TransactionClient = prisma) {
    return db.companyMember.findUnique({ where: { companyId_identityUserId: { companyId, identityUserId } } });
}

export function findRecruiterMembership(identityUserId: string, db: Prisma.TransactionClient = prisma) {
    return db.companyMember.findUnique({ where: { identityUserId } });
}

export function findCompanyMembers(companyId: number, db: Prisma.TransactionClient) {
    return db.companyMember.findMany({ where: { companyId }, orderBy: { identityUserId: "asc" } });
}

export function countCompanyMembers(companyId: number, db: Prisma.TransactionClient, role?: CompanyRole) {
    return db.companyMember.count({ where: { companyId, ...(role ? { role } : {}) } });
}

export async function createCompanyMembership(companyId: number, identityUserId: string, role: CompanyRole, db: Prisma.TransactionClient, now = new Date()) {
    // Membership acquisition and invitation cleanup run under the recipient lock.
    if (await db.deletedAccount.findUnique({ where: { identityUserId } })) {
        throw new MembershipError(409, "Account has been deleted");
    }
    const membership = await db.companyMember.create({ data: { companyId, identityUserId, role } });
    await closePendingInvitations(identityUserId, now, db);
    return membership;
}

export function updateCompanyMembership(companyId: number, identityUserId: string, role: CompanyRole, db: Prisma.TransactionClient) {
    return db.companyMember.update({ where: { companyId_identityUserId: { companyId, identityUserId } }, data: { role } });
}

export async function endCompanyMemberships(members: CompanyMember[], actorUserId: string, db: Prisma.TransactionClient, departedAt = new Date()) {
    const departures = members.map(({ membershipId, companyId, identityUserId, role }) => ({
        membershipId, companyId, identityUserId, role, actorUserId, departedAt,
    }));
    await db.companyMember.deleteMany({ where: { membershipId: { in: departures.map(row => row.membershipId) } } });
    await db.membershipDeparture.createMany({ data: departures });
    await db.membershipOutbox.createMany({
        data: departures.map(({ membershipId, ...departure }) => ({
            membershipId, eventType: "MembershipEnded", createdAt: departedAt,
            payload: { membershipId, ...departure, departedAt: departedAt.toISOString() },
        })),
    });
}
