import { Router } from "express";

import { requireRecruiterLookupService } from "../../middleware/requireRecruiterLookupService";
import { getRecruiterEligibility, lookupRecruiterByEmail, lookupTeamMembers } from "./recruiter.controller";

const router = Router();

router.get("/:userId", requireRecruiterLookupService, getRecruiterEligibility);
router.post("/lookup", requireRecruiterLookupService, lookupRecruiterByEmail);
router.post("/team-members", requireRecruiterLookupService, lookupTeamMembers);

export default router;
