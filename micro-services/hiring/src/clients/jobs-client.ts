import { AppError } from "../utils/app-error.js";

const JOBS_SERVICE_URL = process.env.JOBS_SERVICE_URL;

export async function findPublishedJob(jobId: number) {
    if (!JOBS_SERVICE_URL) {
        throw new Error("JOBS_SERVICE_URL is not configured");
    }

    let response: Response;

    try {
        response = await fetch(
            `${JOBS_SERVICE_URL}/api/company-jobs/jobs/${jobId}`,
            {
                signal: AbortSignal.timeout(5000)
            }
        );
    } catch (error) {
        console.error("Jobs service connection failed:", error);

        throw new AppError(
            503,
            "Jobs service is temporarily unavailable"
        );
    }

    if (response.status === 404) {
        return null;
    }

    if (!response.ok) {
        throw new AppError(
            502,
            "Jobs service returned an unexpected response"
        );
    }

    return response.json();
}

export type CompanyJobsQuery = {
    search: string;
    status: "all" | "active" | "closed";
    page: number;
    limit: number;
};

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isResourceId(value: unknown): value is number {
    return isCount(value) && value > 0 && value <= 2_147_483_647;
}

function invalidJobsResponse() {
    return new AppError(502, "Jobs service returned invalid data");
}

function parseCompanyJob(value: unknown, companyId: number, filter: CompanyJobsQuery["status"]) {
    if (!isObject(value)) throw invalidJobsResponse();

    const { id, title, location, workMode, status } = value;
    if (
        value.companyId !== companyId ||
        !isResourceId(id) ||
        typeof title !== "string" || typeof location !== "string" ||
        (workMode !== "REMOTE" && workMode !== "HYBRID" && workMode !== "ONSITE") ||
        (status !== "DRAFT" && status !== "PUBLISHED" && status !== "CLOSED") ||
        (filter === "active" && status !== "PUBLISHED") ||
        (filter === "closed" && status !== "CLOSED")
    ) {
        throw invalidJobsResponse();
    }
    return { id, companyId, title, location, workMode, status };
}

function parseCompanyJobsPage(data: unknown, companyId: number, query: CompanyJobsQuery) {
    if (!isObject(data) || !Array.isArray(data.jobs) || !isObject(data.counts) || !isObject(data.pagination)) {
        throw invalidJobsResponse();
    }

    const { all, active, closed } = data.counts;
    if (!isCount(all) || !isCount(active) || !isCount(closed) || active + closed > all) {
        throw invalidJobsResponse();
    }
    const counts = { all, active, closed };
    const { page, limit, total } = data.pagination;
    if (page !== query.page || limit !== query.limit || total !== counts[query.status]) {
        throw invalidJobsResponse();
    }

    const expectedSize = page > Math.ceil(total / limit) ? 0 : Math.min(limit, total - (page - 1) * limit);
    if (data.jobs.length !== expectedSize) throw invalidJobsResponse();

    const jobs = data.jobs.map((job: unknown) => parseCompanyJob(job, companyId, query.status));
    if (new Set(jobs.map(job => job.id)).size !== jobs.length) throw invalidJobsResponse();

    return {
        jobs,
        counts,
        pagination: { page, limit, total },
    };
}

async function getInternalJobs(
    path: string,
    notFoundMessage: string,
    body?: { jobIds: number[]; activeCompaniesOnly: true },
): Promise<unknown> {
    const token = process.env.COMPANY_JOBS_INTERNAL_TOKEN?.trim();
    if (!JOBS_SERVICE_URL?.trim() || !token) {
        throw new AppError(503, "Jobs service is not configured");
    }

    const baseUrl = JOBS_SERVICE_URL.trim().replace(/\/+$/, "");
    const signal = AbortSignal.timeout(5000);
    try {
        const response = await fetch(`${baseUrl}${path}`, {
            headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
            ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
            redirect: "manual",
            cache: "no-store",
            signal,
        });
        if (!response.ok) {
            // Release the connection without forwarding upstream error bodies.
            void response.body?.cancel().catch(() => {});
            if (response.status === 404) throw new AppError(404, notFoundMessage);
            if (response.status === 503) throw new AppError(503, "Jobs service is temporarily unavailable");
            if (response.status === 401 || response.status === 403) {
                throw new AppError(502, "Jobs service rejected the internal credential");
            }
            throw new AppError(502, "Jobs service returned an unexpected response");
        }

        return await response.json();
    } catch (error) {
        if (error instanceof AppError) throw error;
        if (signal.aborted) throw new AppError(504, "Jobs service request timed out");
        if (error instanceof SyntaxError) throw invalidJobsResponse();
        throw new AppError(503, "Jobs service is temporarily unavailable");
    }
}

export async function findJobsAtActiveCompanies(jobIds: number[]) {
    const uniqueIds = [...new Set(jobIds)];
    const activeJobs = new Set<number>();
    for (let offset = 0; offset < uniqueIds.length; offset += 1000) {
        const batch = uniqueIds.slice(offset, offset + 1000);
        const requested = new Set(batch);
        try {
            const result = await getInternalJobs("/internal/jobs/summaries", "Jobs not found", {
                jobIds: batch, activeCompaniesOnly: true,
            });
            if (!isObject(result) || !Array.isArray(result.jobs)) throw invalidJobsResponse();
            const confirmed = result.jobs.map((job: unknown) => {
                if (!isObject(job) || !isResourceId(job.id) || !requested.has(job.id)) throw invalidJobsResponse();
                return job.id;
            });
            confirmed.forEach(id => activeJobs.add(id));
        } catch (error) {
            // Candidate history is still readable if the legacy recruiter cannot be authorized.
            if (!(error instanceof AppError)) throw error;
        }
    }
    return activeJobs;
}

export async function listCompanyJobs(companyId: number, query: CompanyJobsQuery) {
    const params = new URLSearchParams({
        search: query.search, status: query.status, page: String(query.page), limit: String(query.limit),
    });
    const data = await getInternalJobs(`/internal/companies/${companyId}/jobs?${params}`, "Company not found");
    return parseCompanyJobsPage(data, companyId, query);
}

export async function verifyCompanyJob(companyId: number, jobId: number) {
    const job = await getInternalJobs(`/internal/companies/${companyId}/jobs/${jobId}`, "Job not found");
    if (!isObject(job) || job.id !== jobId || job.companyId !== companyId) {
        throw invalidJobsResponse();
    }
}

export async function getRecruiterCompany(userId: string, notFoundMessage = "Company membership not found") {
    const data = await getInternalJobs(`/internal/recruiters/${userId}/company`, notFoundMessage);
    if (!isObject(data) || !isResourceId(data.companyId)) {
        throw invalidJobsResponse();
    }
    return { companyId: data.companyId };
}

export async function verifyRecruitingMembership(companyId: number, userId: string) {
    const data = await getInternalJobs(`/internal/companies/${companyId}/recruiters/${userId}`, "Company membership not found");
    if (!isObject(data) || data.companyId !== companyId || data.identityUserId !== userId ||
        (data.role !== "OWNER" && data.role !== "RECRUITER") || typeof data.canRecruit !== "boolean") {
        throw invalidJobsResponse();
    }
    if (!data.canRecruit) throw new AppError(404, "Company membership not found");
    if (typeof data.membershipId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.membershipId) ||
        typeof data.eligibleForAssignmentBackfill !== "boolean") {
        throw invalidJobsResponse();
    }
    return { companyId, role: data.role, membershipId: data.membershipId, eligibleForAssignmentBackfill: data.eligibleForAssignmentBackfill };
}


export interface JobNotificationSummary {
    jobId: number;
    title: string;
    companyName: string;
    recruiterUserIds: string[];
}

export async function findJobNotificationSummary(jobId: number): Promise<JobNotificationSummary> {
    const token = process.env.COMPANY_JOBS_INTERNAL_TOKEN?.trim();
    const serviceUrl = process.env.JOBS_SERVICE_URL?.trim();
    if (!serviceUrl || !token) throw new AppError(503, "Jobs service is not configured");

    const signal = AbortSignal.timeout(3000);
    try {
        const response = await fetch(`${serviceUrl.replace(/\/+$/, "")}/internal/jobs/${jobId}/notification-summary`, {
            headers: { Authorization: `Bearer ${token}` },
            redirect: "manual",
            cache: "no-store",
            signal,
        });
        if (!response.ok) {
            void response.body?.cancel().catch(() => {});
            if (response.status === 404) throw new AppError(404, "Job not found");
            if (response.status === 401 || response.status === 403) throw new AppError(502, "Jobs service rejected the internal credential");
            throw new AppError(502, "Jobs service returned an unexpected response");
        }
        const data: unknown = await response.json();
        if (!isObject(data) || data.jobId !== jobId || typeof data.title !== "string" ||
            typeof data.companyName !== "string" || !Array.isArray(data.recruiterUserIds) ||
            data.recruiterUserIds.some((id) => typeof id !== "string" || !id.trim())) {
            throw invalidJobsResponse();
        }
        return { jobId, title: data.title, companyName: data.companyName, recruiterUserIds: data.recruiterUserIds };
    } catch (error) {
        if (error instanceof AppError) throw error;
        if (signal.aborted) throw new AppError(504, "Jobs service request timed out");
        if (error instanceof SyntaxError) throw invalidJobsResponse();
        throw new AppError(503, "Jobs service is temporarily unavailable");
    }
}
