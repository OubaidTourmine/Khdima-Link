import { Router } from "express";

import { requireRecruiterLookupService } from "../../middleware/requireRecruiterLookupService";
import { getRecruiterEligibility } from "./recruiter.controller";

const router = Router();

router.get("/:userId", requireRecruiterLookupService, getRecruiterEligibility);

export default router;
