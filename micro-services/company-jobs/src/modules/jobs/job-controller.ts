import type { Response , Request , NextFunction} from 'express'
import {getPaginatedJobs  , getJobById as getOneJob, getCompanyJob, getPaginatedCompanyJobs, getJobNotificationSummary as getJobNotificationSummaryService}   from './job-service.js'

import { WorkMode } from "../../generated/prisma/enums.js";
import { findJobSummaries } from "./job-repository.js";
import type { RecruiterAuthLocals } from "../../middleware/identity-recruiter-auth.js";
import { resolveRecruiterJobCompanyId } from "./recruiter-access.js";
import {
    createRecruiterJob as createRecruiterJobService,
    getRecruiterJobById as getRecruiterJobByIdService,
    listRecruiterJobs as listRecruiterJobsService,
    updateRecruiterJob as updateRecruiterJobService,
    transitionRecruiterJob as transitionRecruiterJobService,
    deleteRecruiterJob as deleteRecruiterJobService,
} from "./job-service.js";
import { validateCreateJobBody, validateJobIdParam, validateListJobsQuery, validateUpdateJobBody } from "./job-validation.js";
import type { JobLifecycleAction } from "./job-lifecycle.js";

type RecruiterResponse = Response<unknown, RecruiterAuthLocals>;

export async function getJobSummaries(req: Request, res: Response) {
    const ids: unknown = req.body?.jobIds;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 1000 ||
        ids.some(id => !Number.isInteger(id) || id < 1 || id > 2_147_483_647)) {
        res.status(400).json({ error: "Invalid jobIds" });
        return;
    }
    const activeCompaniesOnly: unknown = req.body?.activeCompaniesOnly;
    if (activeCompaniesOnly !== undefined && typeof activeCompaniesOnly !== "boolean") {
        res.status(400).json({ error: "Invalid activeCompaniesOnly" });
        return;
    }
    res.json({ jobs: await findJobSummaries(ids, activeCompaniesOnly === true) });
}

export async function getJobNotificationSummary(req: Request, res: Response, next: NextFunction) {
    const param = req.params.jobId;
    if (typeof param !== "string" || !/^[0-9]+$/.test(param)) {
        res.status(400).json({ error: "Invalid job ID" });
        return;
    }

    const jobId = Number(param);
    if (!Number.isSafeInteger(jobId) || jobId <= 0 || jobId > 2_147_483_647) {
        res.status(400).json({ error: "Invalid job ID" });
        return;
    }

    try {
        res.status(200).json(await getJobNotificationSummaryService(jobId));
    } catch (error) {
        next(error);
    }
}

function parsePositiveInteger(value: unknown, max: number) {
    if (typeof value !== "string" || !/^[0-9]+$/.test(value)) return undefined;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= max ? parsed : undefined;
}

export async function getCompanyJobOwnership(req: Request, res: Response, next: NextFunction) {
    const companyId = parsePositiveInteger(req.params.companyId, 2_147_483_647);
    const jobId = parsePositiveInteger(req.params.jobId, 2_147_483_647);
    if (companyId === undefined || jobId === undefined) {
        res.status(400).json({ error: "Invalid company or job ID" });
        return;
    }

    try {
        const job = await getCompanyJob(companyId, jobId);
        if (!job) {
            res.status(404).json({ error: "Job not found" });
            return;
        }
        res.status(200).json(job);
    } catch (error) {
        next(error);
    }
}

export async function getCompanyJobs(req: Request, res: Response, next: NextFunction) {
    const companyId = parsePositiveInteger(req.params.companyId, 2_147_483_647);
    if (companyId === undefined) {
        res.status(400).json({ error: "Invalid company ID" });
        return;
    }

    const allowedQueryKeys = ["page", "limit", "status", "search"];
    if (Object.keys(req.query).some(key => !allowedQueryKeys.includes(key))) {
        res.status(400).json({ error: "Unknown query parameter" });
        return;
    }

    const page = parsePositiveInteger(req.query.page ?? "1", Number.MAX_SAFE_INTEGER);
    if (page === undefined) {
        res.status(400).json({ error: "Invalid page parameter" });
        return;
    }

    const limit = parsePositiveInteger(req.query.limit ?? "10", 100);
    if (limit === undefined) {
        res.status(400).json({ error: "Invalid limit parameter" });
        return;
    }

    const status = req.query.status ?? "all";
    if (status !== "all" && status !== "active" && status !== "closed") {
        res.status(400).json({ error: "Invalid status parameter" });
        return;
    }

    const search = req.query.search ?? "";
    if (typeof search !== "string" || search.length > 200 || search.includes("\0")) {
        res.status(400).json({ error: "Invalid search parameter" });
        return;
    }

    try {
        const result = await getPaginatedCompanyJobs(companyId, page, limit, status, search.trim());
        if (!result) {
            res.status(404).json({ error: "Company not found" });
            return;
        }
        res.status(200).json(result);
    } catch (error) {
        next(error);
    }
}

export async function getJobs(req : Request, res :Response , next :NextFunction)  {
    if (req.query.page !== undefined && typeof req.query.page !== "string") {
        res.status(400).json({ error: "Invalid page parameter" });
        return;
    }
    if (req.query.limit !== undefined && typeof req.query.limit !== "string") {
        res.status(400).json({ error: "Invalid limit parameter" });
        return;
    }
    const rawPage = String(req.query.page ?? 1);
    const rawLimit = String(req.query.limit ?? 10);

    if (!/^[0-9]+$/.test(rawPage)) {
        res.status(400).json({
            error: "Invalid page parameter"
        });
        return;
    }

    if (!/^[0-9]+$/.test(rawLimit)) {
        res.status(400).json({
            error: "Invalid limit parameter"
        });
        return;
    }
    const page   : number = Number(rawPage)
    const limit  : number = Number(rawLimit)
    const search : string = typeof req.query.search === "string" ? req.query.search.trim() : ""
    const location : string = typeof req.query.location === "string" ? req.query.location.trim() : ""
    const workStatus = req.query.workMode
    let workMode : WorkMode | undefined
    if (workStatus !== undefined)
    {
        if (
            workStatus === WorkMode.REMOTE ||
            workStatus === WorkMode.HYBRID ||
            workStatus === WorkMode.ONSITE
        ) 
        {
            workMode = workStatus;
        } else 
        {
            res.status(400).json({
                error: "Invalid work mode"
            });
            return; 
        }
    }
   if (!Number.isSafeInteger(page) || page <= 0) {
        res.status(400).json({
            error: "Invalid page parameter"
        });
        return;
    }

    if (!Number.isSafeInteger(limit) || limit <= 0 || limit > 100) {
        res.status(400).json({
            error: "Invalid limit parameter"
        });
        return;
    }
    const { sort, order = "desc" } = req.query;
    if (sort !== undefined && sort !== "createdAt" && sort !== "title") {
        res.status(400).json({ error: "Invalid sort parameter" });
        return;
    }
    if ((order !== "asc" && order !== "desc") || (sort === undefined && req.query.order !== undefined)) {
        res.status(400).json({ error: "Invalid order parameter" });
        return;
    }
    try {
        const responseObject = await getPaginatedJobs(page, limit, search, location, workMode,
            sort === undefined ? undefined : { field: sort, order });
        res.status(200).json(responseObject)
    }
    catch(error){
     next(error)   
    };
}


export async function getJobById(req: Request, res: Response ,next :NextFunction) {
    const param : string = String(req.params.id)
    if (!(/^[0-9]+$/.test(param)))
    {
        res.status(400).json({error: "Invalid job ID" })
        return
    }
    const id : number = Number(param)
   if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647) {
    res.status(400).json({ error: "Invalid job ID" });
    return;
}
    try {

        const job = await getOneJob(id)
        if (!job){
            res.status(404).json({"error": "Job not found"})
            return
        }
        res.status(200).json(job)
    }
    catch(error){
     next(error)   
    };
}

export async function createRecruiterJobHandler(req: Request, res: RecruiterResponse, next: NextFunction) {
    try {
        const companyId = await resolveRecruiterJobCompanyId(res.locals.identityUserId);
        const input = validateCreateJobBody(req.body);
        const job = await createRecruiterJobService(companyId, input);
        res.status(201).json(job);
    } catch (error) {
        next(error);
    }
}

export async function getRecruiterJobByIdHandler(req: Request, res: RecruiterResponse, next: NextFunction) {
    try {
        const companyId = await resolveRecruiterJobCompanyId(res.locals.identityUserId);
        const jobId = validateJobIdParam(req.params.jobId);
        const job = await getRecruiterJobByIdService(jobId, companyId);
        res.status(200).json(job);
    } catch (error) {
        next(error);
    }
}

export async function listRecruiterJobsHandler(req: Request, res: RecruiterResponse, next: NextFunction) {
    try {
        const companyId = await resolveRecruiterJobCompanyId(res.locals.identityUserId);
        const query = validateListJobsQuery(req.query as Record<string, unknown>);
        const result = await listRecruiterJobsService(companyId, query);
        res.status(200).json(result);
    } catch (error) {
        next(error);
    }
}

export async function updateRecruiterJobHandler(req: Request, res: RecruiterResponse, next: NextFunction) {
    try {
        const companyId = await resolveRecruiterJobCompanyId(res.locals.identityUserId);
        const jobId = validateJobIdParam(req.params.jobId);
        const input = validateUpdateJobBody(req.body);
        const job = await updateRecruiterJobService(jobId, companyId, input);
        res.status(200).json(job);
    } catch (error) {
        next(error);
    }
}

async function handleRecruiterJobTransition(
    req: Request,
    res: RecruiterResponse,
    next: NextFunction,
    action: JobLifecycleAction,
) {
    try {
        const companyId = await resolveRecruiterJobCompanyId(res.locals.identityUserId);
        const jobId = validateJobIdParam(req.params.jobId);
        const job = await transitionRecruiterJobService(jobId, companyId, action);
        res.status(200).json(job);
    } catch (error) {
        next(error);
    }
}

export async function publishRecruiterJobHandler(req: Request, res: RecruiterResponse, next: NextFunction) {
    await handleRecruiterJobTransition(req, res, next, "publish");
}

export async function closeRecruiterJobHandler(req: Request, res: RecruiterResponse, next: NextFunction) {
    await handleRecruiterJobTransition(req, res, next, "close");
}

export async function reopenRecruiterJobHandler(req: Request, res: RecruiterResponse, next: NextFunction) {
    await handleRecruiterJobTransition(req, res, next, "reopen");
}

export async function deleteRecruiterJobHandler(req: Request, res: RecruiterResponse, next: NextFunction) {
    try {
        const companyId = await resolveRecruiterJobCompanyId(res.locals.identityUserId);
        const jobId = validateJobIdParam(req.params.jobId);
        await deleteRecruiterJobService(jobId, companyId);
        res.status(204).send();
    } catch (error) {
        next(error);
    }
}
