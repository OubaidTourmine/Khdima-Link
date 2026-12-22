import { win32 } from "node:path";
import { pipeline } from "node:stream/promises";
import { getRecruiterCompany } from "../../clients/jobs-client.js";
import {
    assignApplication,
    changeRecruiterApplicationStatus,
    getApplicationChatContext,
    getApplicationChatContexts,
    getCandidateApplications,
    getRecruiterApplication,
    getRecruiterApplicationCv,
    getRecruiterJobApplications,
    getRecruiterJobs,
    listAwaitingReassignment,
    submitApplication,
} from "./application-service.js";
import type { Request , Response } from "express";
import { ApplicationStatus } from "../../generated/prisma/enums.js";
import type { CandidateAuthLocals } from "../../middleware/candidate-auth.js";
import type { RecruiterAuthLocals } from "../../middleware/recruiter-auth.js";
import { AppError } from "../../utils/app-error.js";
import { openCvFile } from "../../utils/file-storage.js";

type RecruiterResponse = Response<unknown, RecruiterAuthLocals>;

function parsePositiveInteger(value: unknown, max: number, field: string) {
    if (typeof value !== "string" || !/^[0-9]+$/.test(value)) {
        throw new AppError(400, `Invalid ${field} parameter`);
    }
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
        throw new AppError(400, `Invalid ${field} parameter`);
    }
    return parsed;
}

export async function showApplicationChatContext(req: Request, res: Response) {
    const applicationId = parsePositiveInteger(req.params.applicationId, 2_147_483_647, "applicationId");
    res.json(await getApplicationChatContext(applicationId));
}

export async function showApplicationChatContexts(req: Request, res: Response) {
    const ids: unknown = req.body?.applicationIds;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 1000 ||
        ids.some(id => !Number.isInteger(id) || id < 1 || id > 2_147_483_647)) {
        throw new AppError(400, "Invalid applicationIds");
    }
    res.json({ contexts: await getApplicationChatContexts(ids) });
}

export async function showRecruiterCompany(_req: Request, res: RecruiterResponse) {
    res.json(await getRecruiterCompany(res.locals.recruiterUserId));
}

export async function listRecruiterJobs(req: Request, res: RecruiterResponse) {
    const allowedQueryKeys = ["search", "status", "page", "limit"];
    if (Object.keys(req.query).some(key => !allowedQueryKeys.includes(key))) {
        throw new AppError(400, "Unknown query parameter");
    }

    const search = req.query.search ?? "";
    if (typeof search !== "string" || search.length > 200 || search.includes("\0")) {
        throw new AppError(400, "Invalid search parameter");
    }

    const status = req.query.status ?? "all";
    if (status !== "all" && status !== "active" && status !== "closed") {
        throw new AppError(400, "Invalid status parameter");
    }

    const page = parsePositiveInteger(req.query.page ?? "1", Number.MAX_SAFE_INTEGER, "page");
    const limit = parsePositiveInteger(req.query.limit ?? "10", 100, "limit");
    const result = await getRecruiterJobs(res.locals.recruiterUserId, {
        search: search.trim(), status, page, limit,
    });
    res.json(result);
}

export async function listRecruiterJobApplications(req: Request, res: RecruiterResponse) {
    const jobId = parsePositiveInteger(req.params.jobId, 2_147_483_647, "jobId");
    const allowedQueryKeys = ["status", "page", "limit"];
    if (Object.keys(req.query).some(key => !allowedQueryKeys.includes(key))) {
        throw new AppError(400, "Unknown query parameter");
    }

    const filter = req.query.status ?? "all";
    const status = Object.values(ApplicationStatus).find(value => value === filter && value !== "SUBMITTED");
    if (filter !== "all" && status === undefined) {
        throw new AppError(400, "Invalid status parameter");
    }

    const page = parsePositiveInteger(req.query.page ?? "1", Number.MAX_SAFE_INTEGER, "page");
    const limit = parsePositiveInteger(req.query.limit ?? "10", 100, "limit");
    const result = await getRecruiterJobApplications(res.locals.recruiterUserId, jobId, page, limit, status);
    res.json(result);
}

export async function showRecruiterApplication(req: Request, res: RecruiterResponse) {
    const applicationId = parsePositiveInteger(req.params.applicationId, 2_147_483_647, "applicationId");
    const result = await getRecruiterApplication(res.locals.recruiterUserId, applicationId);
    res.json(result);
}

export async function listUnassignedApplications(req: Request, res: RecruiterResponse) {
    if (Object.keys(req.query).some(key => !["page", "limit", "jobId", "status"].includes(key))) {
        throw new AppError(400, "Unknown query parameter");
    }
    const status = req.query.status;
    if (status !== undefined && status !== "SHORTLISTED" && status !== "INTERVIEW") {
        throw new AppError(400, "Invalid status parameter");
    }
    const page = parsePositiveInteger(req.query.page ?? "1", 21_474_836, "page");
    const limit = parsePositiveInteger(req.query.limit ?? "10", 100, "limit");
    const jobId = req.query.jobId === undefined ? undefined : parsePositiveInteger(req.query.jobId, 2_147_483_647, "jobId");
    res.json(await listAwaitingReassignment(res.locals.recruiterUserId, {
        page, limit, ...(jobId === undefined ? {} : { jobId }), ...(status === undefined ? {} : { status }),
    }));
}

export async function patchApplicationAssignment(req: Request, res: RecruiterResponse) {
    const applicationId = parsePositiveInteger(req.params.applicationId, 2_147_483_647, "applicationId");
    const body: { recruiterUserId?: unknown; expectedVersion?: unknown } | null | undefined = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 2 ||
        !Object.hasOwn(body, "recruiterUserId") || !Object.hasOwn(body, "expectedVersion")) {
        throw new AppError(400, "Request body must contain only recruiterUserId and expectedVersion");
    }
    const { recruiterUserId, expectedVersion } = body;
    if (typeof recruiterUserId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(recruiterUserId)) {
        throw new AppError(400, "Invalid recruiterUserId");
    }
    if (typeof expectedVersion !== "number" || !Number.isInteger(expectedVersion) || expectedVersion < 0 || expectedVersion > 2_147_483_647) {
        throw new AppError(400, "Invalid expectedVersion");
    }
    const application = await assignApplication(res.locals.recruiterUserId, applicationId, recruiterUserId.toLowerCase(), expectedVersion);
    res.json({ application });
}

export async function patchRecruiterApplicationStatus(req: Request, res: RecruiterResponse) {
    const applicationId = parsePositiveInteger(req.params.applicationId, 2_147_483_647, "applicationId");
    const body: { status?: unknown } | null | undefined = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        !Object.hasOwn(body, "status") || Object.keys(body).length !== 1) {
        throw new AppError(400, "Request body must contain only status");
    }
    if (body.status !== ApplicationStatus.SHORTLISTED && body.status !== ApplicationStatus.INTERVIEW &&
        body.status !== ApplicationStatus.ACCEPTED && body.status !== ApplicationStatus.REJECTED) {
        throw new AppError(400, "Invalid status");
    }

    const result = await changeRecruiterApplicationStatus(res.locals.recruiterUserId, applicationId, body.status);
    res.json(result);
}

async function sendRecruiterCv(
    req: Request,
    res: RecruiterResponse,
    disposition: "inline" | "attachment",
) {
    const applicationId = parsePositiveInteger(req.params.applicationId, 2_147_483_647, "applicationId");
    const cv = await getRecruiterApplicationCv(res.locals.recruiterUserId, applicationId);
    const name = win32.basename(cv.filename).replace(/[^a-zA-Z0-9._ -]/g, "_").replace(/^[. ]+/, "").slice(0, 120) || "cv";
    const filename = /\.pdf$/i.test(name) ? name : `${name}.pdf`;
    const { stream, sizeBytes } = await openCvFile(cv.storageKey);

    res.set({
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="${filename}"`,
        "Content-Length": String(sizeBytes),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
    });

    try {
        await pipeline(stream, res);
    } catch {
        // A stream failure or client disconnect can leave a partial response.
        res.destroy();
    }
}

export function viewRecruiterCv(req: Request, res: RecruiterResponse) {
    return sendRecruiterCv(req, res, "inline");
}

export function downloadRecruiterCv(req: Request, res: RecruiterResponse) {
    return sendRecruiterCv(req, res, "attachment");
}


export async function listCandidateApplications(_req: Request, res: Response<unknown, CandidateAuthLocals>) {
    const applications = await getCandidateApplications(res.locals.candidateAuth.userId);
    res.json({ applications });
}

export async function createApplication(req: Request, res: Response<unknown, CandidateAuthLocals>) {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
        throw new AppError(400, "Request body is required");
    }

    const { jobId, cvId, applicationNote } = req.body;
    if (applicationNote !== undefined && (typeof applicationNote !== "string" || applicationNote.length > 2000)) {
        throw new AppError(400, "Application note must be a string of at most 2000 characters");
    }
    if (!Number.isInteger(jobId) || jobId <= 0 || jobId > 2_147_483_647) {
        throw new AppError(400, "Invalid jobId");
    }
    if (!Number.isInteger(cvId) || cvId <= 0 || cvId > 2_147_483_647) {
        throw new AppError(400, "Invalid cvId");
    }

    const application = await submitApplication(res.locals.candidateAuth.userId, jobId, cvId, applicationNote);
    res.status(201).json({
        id: application.id,
        jobId: application.jobId,
        status: application.status,
        createdAt: application.createdAt,
    });
}
