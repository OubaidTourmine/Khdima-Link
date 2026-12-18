import { Router } from "express";
import { requireCandidate } from "../../middleware/candidate-auth.js";
import { requireRecruiter } from "../../middleware/recruiter-auth.js";
import {
  getMyInterviewById,
  getMyInterviews,
  getRecruiterApplicationInterview,
  getRecruiterInterviewById,
  getRecruiterInterviews,
  createInterview,
  patchInterview,
  postCompleteInterview,
  postInterviewDecision,
} from "./interview-controller.js";

const router = Router();

router.get("/me", requireCandidate, getMyInterviews);
router.get("/me/:interviewId", requireCandidate, getMyInterviewById);
router.get("/application/:applicationId", requireRecruiter, getRecruiterApplicationInterview);
router.get("/", requireRecruiter, getRecruiterInterviews);
router.get("/:interviewId", requireRecruiter, getRecruiterInterviewById);
router.post("/", requireRecruiter, createInterview);
router.patch("/:interviewId", requireRecruiter, patchInterview);
router.post("/:interviewId/complete", requireRecruiter, postCompleteInterview);
router.post("/:interviewId/decision", requireRecruiter, postInterviewDecision);

export default router;
