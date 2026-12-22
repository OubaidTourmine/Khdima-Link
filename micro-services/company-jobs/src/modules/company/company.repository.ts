import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { createCompanyMembership, findRecruiterMembership, withRecruiterMembershipLock } from "../memberships/membership-repository.js";
import type { CompanyProfilePatch } from "./company.input.js";

const publicCompanyProfileSelect = {
    id: true,
    name: true,
    description: true,
    industry: true,
    companySize: true,
    country: true,
    city: true,
    website: true,
    foundedYear: true,
    linkedinUrl: true,
    logo: { select: { companyId: true } },
} satisfies Prisma.CompanySelect;

const companyProfileSelect = { ...publicCompanyProfileSelect, contactEmail: true } satisfies Prisma.CompanySelect;

export function findCompanyProfile(id: number) {
    return prisma.company.findUnique({ where: { id, deletedAt: null }, select: publicCompanyProfileSelect });
}

export function findRecruiterCompanyProfile(identityUserId: string) {
    return prisma.companyMember.findUnique({
        where: { identityUserId, company: { deletedAt: null } },
        select: { role: true, membershipId: true, company: { select: companyProfileSelect } },
    });
}

export function updateCompanyProfile(id: number, data: CompanyProfilePatch, db: Prisma.TransactionClient) {
    return db.company.update({ where: { id }, data, select: companyProfileSelect });
}

export function findCompanyLogo(companyId: number) {
    return prisma.companyLogo.findUnique({
        where: { companyId, company: { deletedAt: null } },
        select: { mediaType: true, content: true },
    });
}

export function markCompanyDeleted(id: number, deletedAt: Date, db: Prisma.TransactionClient) {
    return db.company.update({ where: { id }, data: { deletedAt }, select: { id: true } });
}

export function upsertCompanyLogo(companyId: number, { mediaType, content }: { mediaType: string; content: Buffer }, db: Prisma.TransactionClient) {
    const image = { mediaType, content: new Uint8Array(content) };
    return db.companyLogo.upsert({
        where: { companyId }, create: { companyId, ...image }, update: image, select: { companyId: true },
    });
}

export function createCompanyWithOwner(profile: Prisma.CompanyCreateInput, identityUserId: string) {
    return withRecruiterMembershipLock(identityUserId, async db => {
        if (await findRecruiterMembership(identityUserId, db)) return null;

        const company = await db.company.create({ data: profile, select: companyProfileSelect });
        await createCompanyMembership(company.id, identityUserId, "OWNER", db);
        return { company, membership: { companyId: company.id, identityUserId, role: "OWNER" as const } };
    });
}
