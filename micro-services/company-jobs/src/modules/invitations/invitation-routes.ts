import { Router, json } from "express";
import type { ErrorRequestHandler } from "express";
import { requireIdentityRecruiter } from "../../middleware/identity-recruiter-auth.js";
import { MembershipError } from "../memberships/membership-error.js";
import {
    getCompanyInvitations, getMyInvitations, patchCancelInvitation, patchMyInvitation, postInvitation,
} from "./invitation-controller.js";

const handleInvitationError: ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof MembershipError) {
        res.status(error.status).json({ error: error.message });
        return;
    }
    if (error instanceof URIError) {
        res.status(400).json({ error: "Invalid invitation ID" });
        return;
    }
    next(error);
};

export const companyInvitationRouter = Router();
companyInvitationRouter.post("/me/invitations", requireIdentityRecruiter, json({ limit: "100kb" }), postInvitation);
companyInvitationRouter.get("/me/invitations", requireIdentityRecruiter, getCompanyInvitations);
companyInvitationRouter.use(handleInvitationError);

export const invitationRouter = Router();
invitationRouter.get("/me", requireIdentityRecruiter, getMyInvitations);
invitationRouter.patch("/:id/accept", requireIdentityRecruiter, patchMyInvitation("ACCEPTED"));
invitationRouter.patch("/:id/decline", requireIdentityRecruiter, patchMyInvitation("DECLINED"));
invitationRouter.patch("/:id/cancel", requireIdentityRecruiter, patchCancelInvitation);
invitationRouter.use(handleInvitationError);
