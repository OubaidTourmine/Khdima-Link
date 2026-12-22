import { findPublishedJobsPage, findJobById, findCompanyJob, findCompanyJobsPage, findJobNotificationSummary, createRecruiterJob as insertRecruiterJob, findRecruiterJobById, listRecruiterJobs as findRecruiterJobs, updateEditableRecruiterJob, transitionRecruiterJobStatus, deleteDraftRecruiterJob } from "./job-repository.js"
import type { CompanyJobStatusFilter } from "./job-repository.js";
import { WorkMode } from "../../generated/prisma/enums.js";
import { HttpError } from "../../utils/http-error.js";
import type { CreateJobInput } from "./job-validation.js";
import type { ListJobsQuery } from "./job-validation.js";
import type { UpdateJobInput } from "./job-validation.js";
import { JOB_TRANSITIONS, type JobLifecycleAction } from "./job-lifecycle.js";

export function toRecruiterJobDto(job: {
    id: number;
    companyId: number;
    title: string;
    location: string;
    workMode: WorkMode;
    jobType: string;
    status: string;
    description: string;
    responsibilities: string[];
    requirements: string[];
    createdAt: Date;
    updatedAt: Date;
}) {
    return {
        id: job.id,
        companyId: job.companyId,
        title: job.title,
        location: job.location,
        workMode: job.workMode,
        jobType: job.jobType,
        status: job.status,
        description: job.description,
        responsibilities: job.responsibilities,
        requirements: job.requirements,
        createdAt: job.createdAt.toISOString(),
        updatedAt: job.updatedAt.toISOString(),
    };
}

export async function createRecruiterJob(companyId: number, input: CreateJobInput) {
    const job = await insertRecruiterJob(companyId, input);
    return toRecruiterJobDto(job);
}

export async function getRecruiterJobById(jobId: number, companyId: number) {
    const job = await findRecruiterJobById(jobId, companyId);
    if (!job) {
        throw new HttpError(404, "Job not found");
    }
    return toRecruiterJobDto(job);
}

export async function listRecruiterJobs(companyId: number, query: ListJobsQuery) {
    const { items, total } = await findRecruiterJobs({ companyId, ...query });
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);

    return {
        data: items.map((job) => ({
            id: job.id,
            title: job.title,
            location: job.location,
            workMode: job.workMode,
            jobType: job.jobType,
            status: job.status,
            createdAt: job.createdAt.toISOString(),
            updatedAt: job.updatedAt.toISOString(),
        })),
        meta: { page: query.page, limit: query.limit, total, totalPages },
    };
}

export async function updateRecruiterJob(jobId: number, companyId: number, input: UpdateJobInput) {
    const updated = await updateEditableRecruiterJob(jobId, companyId, input);
    if (!updated) {
        const existing = await findRecruiterJobById(jobId, companyId);
        if (!existing) {
            throw new HttpError(404, "Job not found");
        }
        throw new HttpError(409, "Closed jobs cannot be edited; reopen it first");
    }
    return toRecruiterJobDto(updated);
}

export async function transitionRecruiterJob(
    jobId: number,
    companyId: number,
    action: JobLifecycleAction,
) {
    const { from, to } = JOB_TRANSITIONS[action];
    const updated = await transitionRecruiterJobStatus(jobId, companyId, from, to);
    if (!updated) {
        const existing = await findRecruiterJobById(jobId, companyId);
        if (!existing) {
            throw new HttpError(404, "Job not found");
        }
        throw new HttpError(409, `Cannot ${action} job from status ${existing.status}`);
    }
    return toRecruiterJobDto(updated);
}

export async function deleteRecruiterJob(jobId: number, companyId: number): Promise<void> {
    const deletedCount = await deleteDraftRecruiterJob(jobId, companyId);
    if (deletedCount === 1) {
        return;
    }

    const existing = await findRecruiterJobById(jobId, companyId);
    if (!existing) {
        throw new HttpError(404, "Job not found");
    }
    throw new HttpError(409, "Cannot delete a published or closed job; close it instead of deleting");
}

export async function getCompanyJob(companyId: number, jobId: number) {
    return findCompanyJob(companyId, jobId);
}

export function mapJobNotificationSummary(job: NonNullable<Awaited<ReturnType<typeof findJobNotificationSummary>>>) {
    return {
        jobId: job.id,
        title: job.title,
        companyName: job.company.name,
        recruiterUserIds: [...new Set(job.company.members.map(member => member.identityUserId))].sort(),
    };
}

export async function getJobNotificationSummary(jobId: number) {
    const job = await findJobNotificationSummary(jobId);
    if (!job) throw new HttpError(404, "Job not found");
    return mapJobNotificationSummary(job);
}

export async function getPaginatedCompanyJobs(
    companyId: number,
    page: number,
    limit: number,
    status: CompanyJobStatusFilter,
    search: string,
) {
    const result = await findCompanyJobsPage(companyId, page, limit, status, search);
    if (!result) return null;

    return {
        jobs: result.jobs,
        counts: result.counts,
        pagination: { page, limit, total: result.counts[status] },
    };
}

export async function getPaginatedJobs(page : number , limit : number , search : string , location : string , workMode:WorkMode | undefined) 
{
    const skip = (page - 1) * limit
    const [totalJobs, records] = await findPublishedJobsPage(skip, limit, search, location, workMode);
    const jobs = records.map(job => ({
            id : job.id,
            title : job.title,
            description : job.description,
            location : job.location, 
            workMode : job.workMode,
            companyName : job.company.name,
            skills : job.skills,
            requirements : job.requirements,
            responsibilities : job.responsibilities
            
            
        }))
    return {
        "page" : page,
        "limit" : limit,
        "skip" : skip,
        "total" : totalJobs ,
        "totalPages" :   Math.ceil(totalJobs / limit) ,
        "jobs" : jobs
    }
}

export async function getJobById(id: number) {

    const job = await findJobById(id)
    if (!job)
        return null
    return {
        id : job.id,
        title : job.title,
        description : job.description,
        location : job.location, 
        workMode : job.workMode,
        companyName : job.company.name,
        skills : job.skills,
        requirements : job.requirements,
        responsibilities : job.requirements
    }
}
