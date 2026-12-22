import { createHash } from "node:crypto";
import { lookupTeamMemberProfiles, verifyActiveRecruiter } from "../../clients/identity-client.js";
import { Prisma } from "../../generated/prisma/client.js";
import type { CompanyRole } from "../../generated/prisma/enums.js";
import { MembershipError } from "./membership-error.js";
import {
    countCompanyMembers,
    createCompanyMembership,
    endCompanyMemberships,
    findCompanyMembers,
    findCompanyMembership,
    findRecruiterMembership,
    lockCompanyMembership,
    updateCompanyMembership,
    withCompanyMembershipLock,
    withRecruiterMembershipLock,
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

export async function listMembers(companyId: number, actorId: string) {
    const snapshot = await withOwner(companyId, actorId, db => findCompanyMembers(companyId, db));
    const snapshotIds = new Set(snapshot.map(member => member.membershipId));
    const profiles = await lookupTeamMemberProfiles(snapshot.map(member => member.identityUserId));

    return withOwner(companyId, actorId, async db => {
        const current = await findCompanyMembers(companyId, db);
        if (!current.some(member => member.identityUserId === actorId && snapshotIds.has(member.membershipId))) {
            throw new MembershipError(404, "Company membership not found");
        }
        const ownerCount = current.filter(member => member.role === "OWNER").length;
        return current.filter(member => snapshotIds.has(member.membershipId)).map(member => ({
            ...presentMember(member),
            ...(profiles.get(member.identityUserId) ?? { firstName: null, lastName: null, email: null }),
            isCurrentUser: member.identityUserId === actorId,
            isProtected: member.role === "OWNER" && ownerCount === 1,
            membershipTag: membershipTag(member.membershipId),
        }));
    });
}

export function presentMember({ companyId, identityUserId, role }: { companyId: number; identityUserId: string; role: CompanyRole }) {
    return { companyId, identityUserId, role };
}

export function membershipTag(membershipId: string) {
    return `"${createHash("sha256").update(membershipId).digest("base64url")}"`;
}

export async function changeMemberRole(companyId: number, actorId: string, targetId: string, role: CompanyRole, expectedTag?: string) {
    await requireOwner(companyId, actorId);
    const observed = await requireMembership(companyId, targetId);
    const tag = expectedTag ?? membershipTag(observed.membershipId);
    if (tag !== membershipTag(observed.membershipId)) throw new MembershipError(412, "Membership has changed");
    if (role === "OWNER") {
        await verifyActiveRecruiter(targetId);
    }
    return withOwner(companyId, actorId, async db => {
        const current = await requireMembership(companyId, targetId, db);
        if (tag !== membershipTag(current.membershipId)) throw new MembershipError(412, "Membership has changed");
        if (current.role === role) return current;
        await requireAnotherOwner(companyId, current.role, db);
        return updateCompanyMembership(companyId, targetId, role, db);
    });
}

async function depart(companyId: number, actorId: string, targetId: string, expectedTag: string, ownerRemoval: boolean) {
    return withRecruiterMembershipLock(targetId, async db => {
        if (!await lockCompanyMembership(companyId, db)) {
            if (!ownerRemoval && !await findRecruiterMembership(targetId, db)) return;
            throw new MembershipError(404, "Company not found");
        }
        if (ownerRemoval) await requireOwner(companyId, actorId, db);
        const current = await findCompanyMembership(companyId, targetId, db);
        if (!current) {
            if (!ownerRemoval && !await findRecruiterMembership(targetId, db)) return;
            throw new MembershipError(ownerRemoval ? 404 : 412, ownerRemoval ? "Company membership not found" : "Membership has changed");
        }
        if (membershipTag(current.membershipId) !== expectedTag) throw new MembershipError(412, "Membership has changed");
        await requireAnotherOwner(companyId, current.role, db);
        await endCompanyMemberships([current], actorId, db);
    });
}

export async function removeMember(companyId: number, actorId: string, targetId: string, expectedTag?: string) {
    await requireOwner(companyId, actorId);
    const observed = await requireMembership(companyId, targetId);
    return depart(companyId, actorId, targetId, expectedTag ?? membershipTag(observed.membershipId), true);
}

export async function leaveCompany(actorId: string, expectedTag: string) {
    const observed = await findRecruiterMembership(actorId);
    if (observed) await depart(observed.companyId, actorId, actorId, expectedTag, false);
}

export async function resolveRecruitingMembership(companyId: number, identityUserId: string) {
    const member = await requireMembership(companyId, identityUserId);
    return {
        ...presentMember(member),
        membershipId: member.membershipId,
        eligibleForAssignmentBackfill: member.joinedAt === null,
        canRecruit: recruitingRoles.includes(member.role),
    };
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
    return withRecruiterMembershipLock(identityUserId, async db => {
        if (!await lockCompanyMembership(companyId, db)) throw new MembershipError(404, "Company not found");
        if (await countCompanyMembers(companyId, db) !== 0) {
            throw new MembershipError(409, "Company already has members");
        }
        return grantMembership(companyId, identityUserId, "OWNER", db);
    });
}
