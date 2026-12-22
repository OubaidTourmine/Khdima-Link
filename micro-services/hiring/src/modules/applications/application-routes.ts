import { Router } from "express";
import type { ErrorRequestHandler } from "express";
import {
    createApplication,
    downloadRecruiterCv,
    listCandidateApplications,
    listRecruiterJobApplications,
    listRecruiterJobs,
    patchRecruiterApplicationStatus,
    patchApplicationAssignment,
    listUnassignedApplications,
    showApplicationChatContext,
    showApplicationChatContexts,
    showRecruiterApplication,
    showRecruiterCompany,
    viewRecruiterCv,
} from "./application-controller.js";
import { requireInternalService } from "../../middleware/internal-auth.js";
import { requireCandidate } from "../../middleware/candidate-auth.js";
import { requireRecruiter } from "../../middleware/recruiter-auth.js";

const router = Router();

router.post("/", requireCandidate, createApplication);
router.get("/me", requireCandidate, listCandidateApplications);

export const recruiterRouter = Router();
recruiterRouter.get("/company", requireRecruiter, showRecruiterCompany);
recruiterRouter.get("/jobs", requireRecruiter, listRecruiterJobs);
recruiterRouter.get("/jobs/:jobId/applications", requireRecruiter, listRecruiterJobApplications);
recruiterRouter.get("/applications/unassigned", requireRecruiter, listUnassignedApplications);
recruiterRouter.get("/applications/:applicationId", requireRecruiter, showRecruiterApplication);
recruiterRouter.get("/applications/:applicationId/cv", requireRecruiter, viewRecruiterCv);
recruiterRouter.get("/applications/:applicationId/cv/download", requireRecruiter, downloadRecruiterCv);
recruiterRouter.patch("/applications/:applicationId/status", requireRecruiter, patchRecruiterApplicationStatus);
recruiterRouter.patch("/applications/:applicationId/assignment", requireRecruiter, patchApplicationAssignment);

export const internalApplicationRouter = Router();
internalApplicationRouter.use("/applications", requireInternalService);
internalApplicationRouter.get("/applications/:applicationId/chat-context", showApplicationChatContext);
internalApplicationRouter.post("/applications/chat-contexts", showApplicationChatContexts);

const handleInvalidRouteParameter: ErrorRequestHandler = (error, req, res, next) => {
    if (error instanceof URIError && "status" in error && error.status === 400) {
        const id = req.path.toLowerCase().startsWith("/applications/") ? "applicationId" : "jobId";
        res.status(400).json({ error: `Invalid ${id} parameter` });
        return;
    }
    next(error);
};
recruiterRouter.use(handleInvalidRouteParameter);
internalApplicationRouter.use(handleInvalidRouteParameter);

export default router;
