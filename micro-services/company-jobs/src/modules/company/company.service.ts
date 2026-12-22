import { Prisma } from "../../generated/prisma/client.js";
import { cancelCompanyInvitations } from "../invitations/invitation-repository.js";
import { MembershipError } from "../memberships/membership-error.js";
import { parseMembershipPrecondition } from "../memberships/membership-input.js";
import { membershipTag } from "../memberships/membership-service.js";
import {
    endCompanyMemberships, findCompanyMembers, findCompanyMembership, findRecruiterMembership, withCompanyMembershipLock,
} from "../memberships/membership-repository.js";
import type { CompanyProfilePatch, parseCompanyInput } from "./company.input.js";
import {
    createCompanyWithOwner, findCompanyLogo, findCompanyProfile, findRecruiterCompanyProfile,
    markCompanyDeleted, updateCompanyProfile, upsertCompanyLogo,
} from "./company.repository.js";

function logoUrl(companyId: number) {
    return `/api/company-jobs/companies/${companyId}/logo`;
}

function presentCompany<Fields extends { id: number }>({ logo, ...company }: Fields & { logo: { companyId: number } | null }) {
    return { ...company, logoUrl: logo ? logoUrl(company.id) : null };
}

export async function getCompanyProfile(id: number) {
    const company = await findCompanyProfile(id);
    if (!company) throw new MembershipError(404, "Company not found");
    return { company: presentCompany(company) };
}

export async function getMyCompanyProfile(identityUserId: string) {
    const profile = await findRecruiterCompanyProfile(identityUserId);
    if (!profile) return { tag: null, profile: { company: null, membership: null } };
    return {
        tag: membershipTag(profile.membershipId),
        profile: { company: presentCompany(profile.company), membership: { role: profile.role } },
    };
}

async function withOwnedCompany<T>(
    identityUserId: string,
    write: (companyId: number, db: Prisma.TransactionClient, membershipId: string) => Promise<T>,
) {
    const existing = await findRecruiterMembership(identityUserId);
    if (!existing) throw new MembershipError(404, "Company membership not found");

    // Membership changes take this same lock. Recheck the role after acquiring it.
    const updated = await withCompanyMembershipLock(existing.companyId, async db => {
        const member = await findCompanyMembership(existing.companyId, identityUserId, db);
        if (member?.membershipId !== existing.membershipId) throw new MembershipError(404, "Company membership not found");
        if (member.role !== "OWNER") throw new MembershipError(403, "Company owner access is required");
        return write(member.companyId, db, member.membershipId);
    });
    if (updated === null) throw new MembershipError(404, "Company membership not found");
    return updated;
}

export function deleteMyCompany(identityUserId: string, ifMatch: string | undefined) {
    return withOwnedCompany(identityUserId, async (companyId, db, membershipId) => {
        const tag = parseMembershipPrecondition(ifMatch);
        if (!tag) throw new MembershipError(428, "Membership If-Match header is required");
        if (tag !== membershipTag(membershipId)) throw new MembershipError(412, "Membership has changed");

        // Invitation and team writes share the company row lock. Deletion takes no recipient locks.
        const deletedAt = new Date();
        await markCompanyDeleted(companyId, deletedAt, db);
        await cancelCompanyInvitations(companyId, deletedAt, db);
        const members = await findCompanyMembers(companyId, db);
        await endCompanyMemberships(members, identityUserId, db, deletedAt);
    });
}

export function updateMyCompanyProfile(identityUserId: string, patch: CompanyProfilePatch) {
    return withOwnedCompany(identityUserId, async (companyId, db) => {
        const company = await updateCompanyProfile(companyId, patch, db);
        return { company: presentCompany(company), membership: { role: "OWNER" as const } };
    });
}

export async function getCompanyLogo(companyId: number) {
    const logo = await findCompanyLogo(companyId);
    if (!logo) throw new MembershipError(404, "Company logo not found");
    return logo;
}

export function replaceMyCompanyLogo(identityUserId: string, image: Parameters<typeof upsertCompanyLogo>[1]) {
    return withOwnedCompany(identityUserId, async (companyId, db) => {
        const logo = await upsertCompanyLogo(companyId, image, db);
        return { logoUrl: logoUrl(logo.companyId) };
    });
}

export async function createCompany(profile: ReturnType<typeof parseCompanyInput>, identityUserId: string) {
    try {
        const created = await createCompanyWithOwner(profile, identityUserId);
        return created && { company: presentCompany(created.company), membership: created.membership };
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" &&
            error.meta?.modelName === "CompanyMember" &&
            Array.isArray(error.meta.target) && error.meta.target.length === 1 &&
            error.meta.target[0] === "identityUserId") {
            return null;
        }
        throw error;
    }
}
