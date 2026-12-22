import { Router, json } from 'express';
import type { ErrorRequestHandler } from 'express';
import {
    getJobs,
    getJobById,
    getCompanyJobOwnership,
    getCompanyJobs,
    getJobSummaries,
    getJobNotificationSummary,
    createRecruiterJobHandler,
    getRecruiterJobByIdHandler,
    listRecruiterJobsHandler,
    updateRecruiterJobHandler,
    publishRecruiterJobHandler,
    closeRecruiterJobHandler,
    reopenRecruiterJobHandler,
    deleteRecruiterJobHandler,
} from './job-controller.js';
import { requireInternalService } from '../../middleware/internal-auth.js';
import { requireIdentityRecruiter } from '../../middleware/identity-recruiter-auth.js';

const router = Router()

router.get( "/", getJobs)
router.get("/:id", getJobById);

export const internalJobRouter = Router();
internalJobRouter.use(requireInternalService);
internalJobRouter.get("/:companyId/jobs", getCompanyJobs);
internalJobRouter.get("/:companyId/jobs/:jobId", getCompanyJobOwnership);

export const internalJobSummaryRouter = Router();
internalJobSummaryRouter.post("/summaries", requireInternalService, json({ limit: "50kb" }), getJobSummaries);
internalJobSummaryRouter.get("/:jobId/notification-summary", requireInternalService, getJobNotificationSummary);

export const recruiterJobRouter = Router();
recruiterJobRouter.use(json({ limit: "100kb" }));
recruiterJobRouter.use(requireIdentityRecruiter);
recruiterJobRouter.post("/", createRecruiterJobHandler);
recruiterJobRouter.get("/:jobId", getRecruiterJobByIdHandler);
recruiterJobRouter.get("/", listRecruiterJobsHandler);
recruiterJobRouter.patch("/:jobId", updateRecruiterJobHandler);
recruiterJobRouter.post("/:jobId/publish", publishRecruiterJobHandler);
recruiterJobRouter.post("/:jobId/close", closeRecruiterJobHandler);
recruiterJobRouter.post("/:jobId/reopen", reopenRecruiterJobHandler);
recruiterJobRouter.delete("/:jobId", deleteRecruiterJobHandler);

const handleInvalidCompanyPath: ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof URIError && "status" in error && error.status === 400) {
        res.status(400).json({ error: "Invalid company ID" });
        return;
    }
    next(error);
};
internalJobRouter.use(handleInvalidCompanyPath);

export default router
