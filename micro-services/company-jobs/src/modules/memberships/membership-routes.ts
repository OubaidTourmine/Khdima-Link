import { Router, json } from "express";
import type { ErrorRequestHandler } from "express";

import { requireIdentityRecruiter } from "../../middleware/identity-recruiter-auth.js";
import { requireInternalService } from "../../middleware/internal-auth.js";
import { deleteMember, getMembers, getRecruiterCompany, getRecruitingMembership, patchMember, postMember } from "./membership-controller.js";
import { MembershipError } from "./membership-error.js";

const handleMembershipError: ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof MembershipError) {
        res.status(error.status).json({ error: error.message });
        return;
    }
    if (error instanceof URIError || error.type === "entity.parse.failed") {
        res.status(400).json({ error: "Malformed membership request" });
        return;
    }
    if (error.type === "entity.too.large") {
        res.status(413).json({ error: "Membership request is too large" });
        return;
    }
    next(error);
};

export const membershipRouter = Router();
membershipRouter.use("/:companyId/members", requireIdentityRecruiter);
membershipRouter.get("/:companyId/members", getMembers);
membershipRouter.post("/:companyId/members", json(), postMember);
membershipRouter.patch("/:companyId/members/:userId", json(), patchMember);
membershipRouter.delete("/:companyId/members/:userId", deleteMember);
membershipRouter.use(handleMembershipError);

export const internalMembershipRouter = Router();
internalMembershipRouter.get("/:companyId/recruiters/:userId", requireInternalService, getRecruitingMembership);
internalMembershipRouter.use(handleMembershipError);

export const internalRecruiterRouter = Router();
internalRecruiterRouter.get("/:userId/company", requireInternalService, getRecruiterCompany);
internalRecruiterRouter.use(handleMembershipError);
