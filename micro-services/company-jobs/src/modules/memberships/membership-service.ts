import { verifyActiveRecruiter } from "../../clients/identity-client.js";
import { Prisma } from "../../generated/prisma/client.js";
import type { CompanyRole } from "../../generated/prisma/enums.js";
import { MembershipError } from "./membership-error.js";
import {
    countCompanyMembers,
    createCompanyMembership,
    deleteCompanyMembership,
    findCompanyMembers,
    findCompanyMembership,
    findRecruiterMembership,
    updateCompanyMembership,
    withCompanyMembershipLock,
} from "./membership-repository.js";

const recruitingRoles: CompanyRole[] = ["OWNER", "RECRUITER"];

async function requireMembership(companyId: number, userId: string, db?: Prisma.TransactionClient) {
    const membership = await findCompanyMembership(companyId, userId, db);
    if (!membership) throw new MembershipError(404, "Company membership not found");
    return membership;
}

async function requireOwner(companyId: number, userId: string, db?: Prisma.TransactionClient) {
    const member = await requireMembership(companyId, userId, db);
    if (member.role !== "OWNER") throw new MembershipError(403, "Company owner access is required");
}

async function withCompany<T>(companyId: number, action: (db: Prisma.TransactionClient) => Promise<T>) {
    const result = await withCompanyMembershipLock(companyId, action);
    if (result === null) throw new MembershipError(404, "Company not found");
    return result;
}

function withOwner<T>(companyId: number, actorId: string, action: (db: Prisma.TransactionClient) => Promise<T>) {
    return withCompany(companyId, async db => {
        await requireOwner(companyId, actorId, db);
        return action(db);
    });
}

async function requireAnotherOwner(companyId: number, role: CompanyRole, db: Prisma.TransactionClient) {
    if (role === "OWNER" && await countCompanyMembers(companyId, db, "OWNER") === 1) {
        throw new MembershipError(409, "The company must retain at least one owner");
    }
}

async function grantMembership(companyId: number, identityUserId: string, role: CompanyRole, db: Prisma.TransactionClient) {
    const existing = await findRecruiterMembership(identityUserId, db);
    if (existing) {
        throw new MembershipError(409, existing.companyId === companyId
            ? "Recruiter already belongs to this company"
            : "Recruiter already belongs to another company");
    }

    try {
        return await createCompanyMembership(companyId, identityUserId, role, db);
    } catch (error) {
        // Requests for different companies can pass the lookup before either insert commits.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            throw new MembershipError(409, "Recruiter already belongs to another company");
        }
        throw error;
    }
}

export function listMembers(companyId: number, actorId: string) {
    return withOwner(companyId, actorId, db => findCompanyMembers(companyId, db));
}

export async function addMember(companyId: number, actorId: string, targetId: string, role: CompanyRole) {
    await requireOwner(companyId, actorId);
    await verifyActiveRecruiter(targetId);

    return withOwner(companyId, actorId, db => grantMembership(companyId, targetId, role, db));
}

export async function changeMemberRole(companyId: number, actorId: string, targetId: string, role: CompanyRole) {
    if (role === "OWNER") {
        await requireOwner(companyId, actorId);
        await requireMembership(companyId, targetId);
        await verifyActiveRecruiter(targetId);
    }
    return withOwner(companyId, actorId, async db => {
        const current = await requireMembership(companyId, targetId, db);
        if (current.role === role) return current;
        await requireAnotherOwner(companyId, current.role, db);
        return updateCompanyMembership(companyId, targetId, role, db);
    });
}

export function removeMember(companyId: number, actorId: string, targetId: string) {
    return withOwner(companyId, actorId, async db => {
        const current = await requireMembership(companyId, targetId, db);
        await requireAnotherOwner(companyId, current.role, db);
        await deleteCompanyMembership(companyId, targetId, db);
    });
}

export async function resolveRecruitingMembership(companyId: number, identityUserId: string) {
    const member = await requireMembership(companyId, identityUserId);
    return { ...member, canRecruit: recruitingRoles.includes(member.role) };
}

export async function resolveRecruiterCompany(identityUserId: string) {
    const member = await findRecruiterMembership(identityUserId);
    if (!member || !recruitingRoles.includes(member.role)) {
        throw new MembershipError(404, "Company membership not found");
    }
    return { companyId: member.companyId };
}

export async function bootstrapOwner(companyId: number, identityUserId: string) {
    await verifyActiveRecruiter(identityUserId);
    return withCompany(companyId, async db => {
        if (await countCompanyMembers(companyId, db) !== 0) {
            throw new MembershipError(409, "Company already has members");
        }
        return grantMembership(companyId, identityUserId, "OWNER", db);
    });
}
