import { resolveActiveRecruiterByEmail, verifyActiveRecruiter } from "../../clients/identity-client.js";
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

export async function inviteRecruiter(actorId: string, email: string) {
    const owner = await requireOwner(actorId);
    const recruiterUserId = await resolveActiveRecruiterByEmail(email);
    if (!recruiterUserId) throw unavailableRecipient();

    return withRecruiterMembershipLock(recruiterUserId, async db => {
        if (!await lockCompanyMembership(owner.companyId, db)) {
            throw new MembershipError(404, "Company membership not found");
        }
        await requireOwner(actorId, db, owner.companyId);
        if (await findRecruiterMembership(recruiterUserId, db)) throw unavailableRecipient();

        const now = new Date();
        await expireInvitations(recruiterUserId, now, db);
        if (await findPendingInvitation(owner.companyId, recruiterUserId, db)) throw unavailableRecipient();
        const invitation = await createInvitation({
            companyId: owner.companyId, recruiterUserId, invitedByUserId: actorId,
            createdAt: now, expiresAt: new Date(now.getTime() + sevenDays),
        }, db);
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

export function listMyInvitations(actorId: string, pendingOnly: boolean) {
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

    return withRecruiterMembershipLock(existing.recruiterUserId, async db => {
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
