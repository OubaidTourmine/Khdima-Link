import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth";
import { validate } from "../../middleware/validate";
import * as controller from "./candidate.controller";
import { updateCandidateProfileSchema } from "./candidate.schemas";

const router = Router();

router.get("/me", requireAuth, controller.getMyProfile);
router.patch("/me", requireAuth, validate(updateCandidateProfileSchema), controller.patchMyProfile);

export default router;
