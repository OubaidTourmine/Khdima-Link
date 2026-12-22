import { createHash } from "node:crypto";
import { prisma } from "../../lib/prisma.js";
import { lookupTeamMemberProfiles, resolveActiveRecruiterByEmail, verifyActiveRecruiter } from "../../clients/identity-client.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { MembershipError } from "../memberships/membership-error.js";
import {
    createCompanyMembership, findRecruiterMembership, lockCompanyMembership, withRecruiterMembershipLock,
} from "../memberships/membership-repository.js";
import {
    createInvitation, expireInvitations, findInvitation, findPendingInvitation, listInvitations, respondToInvitation,
} from "./invitation-repository.js";

const sevenDays = 7 * 24 * 60 * 60 * 1000;
type Invitation = NonNullable<Awaited<ReturnType<typeof findInvitation>>>;

function effectiveStatus(invitation: Invitation, now: Date) {
    return invitation.status === "PENDING" && invitation.expiresAt <= now ? "EXPIRED" : invitation.status;
}

function invitationResponse(invitation: Invitation, now: Date) {
    return {
        id: invitation.id,
        companyId: invitation.companyId,
        companyName: invitation.company.name,
        status: effectiveStatus(invitation, now),
        createdAt: invitation.createdAt,
        expiresAt: invitation.expiresAt,
        respondedAt: invitation.respondedAt,
    };
}

async function requireOwner(actorId: string, db?: Prisma.TransactionClient, companyId?: number) {
    const member = await findRecruiterMembership(actorId, db);
    if (companyId !== undefined && member?.companyId !== companyId) {
        throw new MembershipError(404, "Invitation not found");
    }
    if (!member) throw new MembershipError(404, "Company membership not found");
    if (member.role !== "OWNER") throw new MembershipError(403, "Company owner access is required");
    return member;
}

function unavailableRecipient() {
    return new MembershipError(409, "Invitation could not be created");
}

function recipientHash(email: string) {
    return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

async function queueInvitation(db: Prisma.TransactionClient, invitation: Invitation) {
    if (!invitation.recruiterUserId) return;
    await db.membershipOutbox.create({ data: {
        eventType: "CompanyInvitationCreated", createdAt: invitation.createdAt,
        payload: {
            invitationId: invitation.id, companyId: String(invitation.companyId),
            companyName: invitation.company.name, recruiterUserId: invitation.recruiterUserId,
        },
    } });
}

export async function inviteRecruiter(actorId: string, email: string) {
    const owner = await requireOwner(actorId);
    const recruiterUserId = await resolveActiveRecruiterByEmail(email);
    const pendingEmailHash = recipientHash(email);

    return withRecruiterMembershipLock(recruiterUserId ?? pendingEmailHash, async db => {
        if (!await lockCompanyMembership(owner.companyId, db)) {
            throw new MembershipError(404, "Company membership not found");
        }
        await requireOwner(actorId, db, owner.companyId);
        const now = new Date();
        const pending = { companyId: owner.companyId, pendingEmailHash, status: "PENDING" } as const;
        await db.companyInvitation.updateMany({
            where: { ...pending, expiresAt: { lte: now } }, data: { status: "EXPIRED" },
        });
        if (await db.companyInvitation.findFirst({ where: pending })) throw unavailableRecipient();
        if (recruiterUserId) {
            if (await db.deletedAccount.findUnique({ where: { identityUserId: recruiterUserId } }) ||
                await findRecruiterMembership(recruiterUserId, db)) throw unavailableRecipient();
            await expireInvitations(recruiterUserId, now, db);
            if (await findPendingInvitation(owner.companyId, recruiterUserId, db)) throw unavailableRecipient();
        }
        const invitation = await createInvitation({
            companyId: owner.companyId, recruiterUserId, invitedByUserId: actorId,
            pendingEmailHash: recruiterUserId ? null : pendingEmailHash,
            createdAt: now, expiresAt: new Date(now.getTime() + sevenDays),
        }, db);
        await queueInvitation(db, invitation);
        return invitationResponse(invitation, now);
    });
}

async function listInvitationResponses(scope: Prisma.CompanyInvitationWhereInput, pendingOnly: boolean) {
    const now = new Date();
    const invitations = await listInvitations({
        ...scope, ...(pendingOnly ? { status: "PENDING", expiresAt: { gt: now } } : {}),
    });
    return invitations.map(invitation => invitationResponse(invitation, now));
}

export async function listCompanyInvitations(actorId: string, pendingOnly: boolean) {
    const { companyId } = await requireOwner(actorId);
    return listInvitationResponses({ companyId, company: { deletedAt: null } }, pendingOnly);
}

// Only Identity can supply the email. Never accept a claim address from the client.
async function resolvePendingInvitations(actorId: string) {
    const unresolved = await prisma.companyInvitation.findFirst({
        where: { pendingEmailHash: { not: null }, status: "PENDING", expiresAt: { gt: new Date() } },
        select: { id: true },
    });
    if (!unresolved) return;
    const email = (await lookupTeamMemberProfiles([actorId])).get(actorId)?.email;
    if (!email) return;
    const pendingEmailHash = recipientHash(email);
    const pending = await prisma.companyInvitation.findMany({
        where: { pendingEmailHash, status: "PENDING", expiresAt: { gt: new Date() } },
        select: { id: true, companyId: true },
    });
    // Registration alone does not prove ownership of a previously invited address.
    if (!pending.length || await resolveActiveRecruiterByEmail(email, true) !== actorId) return;
    for (const { id, companyId } of pending) {
        await withRecruiterMembershipLock(actorId, async db => {
            if (await db.deletedAccount.findUnique({ where: { identityUserId: actorId } })) return;
            if (!await lockCompanyMembership(companyId, db)) return;
            const now = new Date();
            const current = await findInvitation(id, db);
            if (current?.pendingEmailHash !== pendingEmailHash || effectiveStatus(current, now) !== "PENDING") return;
            await expireInvitations(actorId, now, db);
            if (await findRecruiterMembership(actorId, db) || await findPendingInvitation(companyId, actorId, db)) {
                await respondToInvitation(id, "CANCELLED", now, db);
                return;
            }
            const invitation = await db.companyInvitation.update({
                where: { id }, data: { recruiterUserId: actorId, pendingEmailHash: null },
                include: { company: { select: { name: true } } },
            });
            await queueInvitation(db, invitation);
        });
    }
}

export async function listMyInvitations(actorId: string, pendingOnly: boolean) {
    try {
        await resolvePendingInvitations(actorId);
    } catch (error) {
        // Keep already linked invitations available when the lookup service is down.
        if (!(error instanceof MembershipError && error.status === 503)) throw error;
        console.warn("Pending invitation lookup unavailable");
    }
    return listInvitationResponses({ recruiterUserId: actorId }, pendingOnly);
}

function requirePending(invitation: Invitation, now: Date) {
    const status = effectiveStatus(invitation, now);
    if (status === "EXPIRED") throw new MembershipError(410, "Invitation has expired");
    if (status !== "PENDING") throw new MembershipError(409, "Invitation is no longer pending");
}

async function requireRecipient(id: string, actorId: string, db?: Prisma.TransactionClient) {
    const invitation = await findInvitation(id, db);
    if (invitation?.recruiterUserId !== actorId) throw new MembershipError(404, "Invitation not found");
    return invitation;
}

export async function respondToMyInvitation(id: string, actorId: string, status: "ACCEPTED" | "DECLINED") {
    const existing = await requireRecipient(id, actorId);
    if (status === "ACCEPTED") {
        requirePending(existing, new Date());
        // Complete the bounded Identity request before taking PostgreSQL locks.
        await verifyActiveRecruiter(actorId);
    }

    return withRecruiterMembershipLock(actorId, async db => {
        if (!await lockCompanyMembership(existing.companyId, db)) {
            throw new MembershipError(409, "Invitation is no longer pending");
        }
        const invitation = await requireRecipient(id, actorId, db);
        const now = new Date();
        requirePending(invitation, now);
        if (status === "ACCEPTED" && await findRecruiterMembership(actorId, db)) {
            throw new MembershipError(409, "Recruiter already belongs to a company");
        }
        const updated = await respondToInvitation(id, status, now, db);
        if (status === "ACCEPTED") {
            await createCompanyMembership(invitation.companyId, actorId, "RECRUITER", db, now);
        }
        return invitationResponse(updated, now);
    });
}

export async function cancelInvitation(id: string, actorId: string) {
    const existing = await findInvitation(id);
    if (!existing) throw new MembershipError(404, "Invitation not found");
    await requireOwner(actorId, undefined, existing.companyId);

    return withRecruiterMembershipLock(existing.recruiterUserId ?? existing.pendingEmailHash!, async db => {
        if (!await lockCompanyMembership(existing.companyId, db)) {
            throw new MembershipError(404, "Invitation not found");
        }
        await requireOwner(actorId, db, existing.companyId);
        const invitation = await findInvitation(id, db);
        if (!invitation) throw new MembershipError(404, "Invitation not found");
        const now = new Date();
        requirePending(invitation, now);
        return invitationResponse(await respondToInvitation(id, "CANCELLED", now, db), now);
    });
}
