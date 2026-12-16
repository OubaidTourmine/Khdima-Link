import type { Prisma } from "../../generated/prisma/client.js";
import type { CompanyRole } from "../../generated/prisma/enums.js";
import { prisma } from "../../lib/prisma.js";

export function withCompanyMembershipLock<T>(companyId: number, action: (db: Prisma.TransactionClient) => Promise<T>) {
    return prisma.$transaction(async db => {
        // All member edits and first-owner provisioning serialize on the same company row.
        const rows = await db.$queryRaw<{ id: number }[]>`SELECT id FROM "Company" WHERE id = ${companyId} FOR UPDATE`;
        return rows.length === 0 ? null : action(db);
    }, { isolationLevel: "ReadCommitted" });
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

export function createCompanyMembership(companyId: number, identityUserId: string, role: CompanyRole, db: Prisma.TransactionClient) {
    return db.companyMember.create({ data: { companyId, identityUserId, role } });
}

export function updateCompanyMembership(companyId: number, identityUserId: string, role: CompanyRole, db: Prisma.TransactionClient) {
    return db.companyMember.update({ where: { companyId_identityUserId: { companyId, identityUserId } }, data: { role } });
}

export async function deleteCompanyMembership(companyId: number, identityUserId: string, db: Prisma.TransactionClient) {
    await db.companyMember.delete({ where: { companyId_identityUserId: { companyId, identityUserId } } });
}
