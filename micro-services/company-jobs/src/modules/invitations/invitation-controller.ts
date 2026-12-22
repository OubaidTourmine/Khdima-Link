import type { RequestHandler } from "express";
import type { RecruiterAuthLocals } from "../../middleware/identity-recruiter-auth.js";
import { parseInvitationEmail, parseInvitationId, parsePendingFilter } from "./invitation-input.js";
import {
    cancelInvitation, inviteRecruiter, listCompanyInvitations, listMyInvitations, respondToMyInvitation,
} from "./invitation-service.js";

type InvitationHandler<Params = object> = RequestHandler<Params, unknown, unknown, { status?: unknown }, RecruiterAuthLocals>;

export const postInvitation: InvitationHandler = async (req, res) => {
    const invitation = await inviteRecruiter(res.locals.identityUserId, parseInvitationEmail(req.body));
    res.status(201).json({ invitation });
};

export const getCompanyInvitations: InvitationHandler = async (req, res) => {
    res.json({ invitations: await listCompanyInvitations(res.locals.identityUserId, parsePendingFilter(req.query.status)) });
};

export const getMyInvitations: InvitationHandler = async (req, res) => {
    res.json({ invitations: await listMyInvitations(res.locals.identityUserId, parsePendingFilter(req.query.status)) });
};

export function patchMyInvitation(status: "ACCEPTED" | "DECLINED"): InvitationHandler<{ id: string }> {
    return async (req, res) => {
        const invitation = await respondToMyInvitation(parseInvitationId(req.params.id), res.locals.identityUserId, status);
        res.json({ invitation });
    };
}

export const patchCancelInvitation: InvitationHandler<{ id: string }> = async (req, res) => {
    const invitation = await cancelInvitation(parseInvitationId(req.params.id), res.locals.identityUserId);
    res.json({ invitation });
};
