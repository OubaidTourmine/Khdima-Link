import { Router } from "express";
import type { z } from "zod";
import { HttpError } from "../../middleware/errorHandler";
import { requireAuth, requireRole } from "../../middleware/requireAuth";
import { validate } from "../../middleware/validate";
import { updateCandidateProfileSchema } from "../candidates/candidate.schemas";
import { findRecruiterProfile, updateRecruiterProfile } from "./recruiter.repository";

const updateRecruiterProfileSchema = updateCandidateProfileSchema
    .pick({ displayName: true, professionalTitle: true, phone: true, location: true })
    .strict()
    .refine(input => Object.keys(input).length > 0);

function toProfile(user: NonNullable<Awaited<ReturnType<typeof findRecruiterProfile>>>) {
    return {
        displayName: `${user.firstName} ${user.lastName}`.trim(),
        professionalTitle: user.recruiterProfile?.professionalTitle ?? null,
        email: user.email,
        phone: user.recruiterProfile?.phone ?? null,
        location: user.recruiterProfile?.location ?? null,
    };
}

const router = Router();
router.use("/me", requireAuth, requireRole("RECRUITER"));

router.get("/me", async (_req, res) => {
    const user = await findRecruiterProfile(res.locals.auth.userId);
    if (!user) throw new HttpError(401, "Inactive or invalid account");
    res.set("Cache-Control", "no-store").json({ profile: toProfile(user) });
});

router.patch("/me", validate(updateRecruiterProfileSchema), async (req, res) => {
    const { displayName, ...profileFields }: z.infer<typeof updateRecruiterProfileSchema> = req.body;
    const user = await updateRecruiterProfile(res.locals.auth.userId, displayName, profileFields);
    res.set("Cache-Control", "no-store").json({ profile: toProfile(user) });
});

export default router;
