import { findCvByIdAndCandidateUserId, findCvForApplication } from "../cvs/cv-repository.js";
import {
    findPublishedJob,
    getRecruiterCompany,
    listCompanyJobs,
    verifyCompanyJob,
    verifyRecruitingMembership,
} from "../../clients/jobs-client.js";
import type { CompanyJobsQuery } from "../../clients/jobs-client.js";
import type { ApplicationStatus } from "../../generated/prisma/enums.js";
import {
    countApplicationsByJobIds,
    createApplication,
    findApplicationById,
    findCandidateApplications,
    findApplicationChatContext,
    findApplicationChatContexts,
    findJobApplications,
    updateApplicationStatus,
} from "./application-repository.js";
import { AppError } from "../../utils/app-error.js";

function presentChatContext(application: NonNullable<Awaited<ReturnType<typeof findApplicationChatContext>>>) {
    const { id, candidateId, candidateUserId, recruiterId, recruiterUserId, status } = application;
    if (candidateUserId !== null && recruiterId === null) {
        return { applicationId: id, candidateUserId, recruiterUserId, status };
    }
    if (candidateId === null || recruiterUserId !== null) {
        return undefined;
    }
    return { applicationId: id, candidateId, recruiterId, status };
}

export async function getApplicationChatContext(applicationId: number) {
    const application = await findApplicationChatContext(applicationId);
    if (!application) throw new AppError(404, "Application not found");
    const context = presentChatContext(application);
    if (!context) throw new AppError(501, "Chat context for mixed participant identities is unsupported");
    return context;
}

export async function getApplicationChatContexts(applicationIds: number[]) {
    const applications = await findApplicationChatContexts(applicationIds);
    return applications.flatMap(application => {
        const context = presentChatContext(application);
        return context ? [{ ...context, jobId: application.jobId }] : [];
    });
}

export async function getRecruiterJobs(recruiterUserId: string, query: CompanyJobsQuery) {
    const { companyId } = await getRecruiterCompany(recruiterUserId);
    await verifyRecruitingMembership(companyId, recruiterUserId);
    const page = await listCompanyJobs(companyId, query);
    const groups = await countApplicationsByJobIds(page.jobs.map(job => job.id));
    const countsByJobId = new Map(groups.map(group => [group.jobId, group._count._all]));

    return {
        ...page,
        jobs: page.jobs.map(job => ({
            ...job,
            applicationCount: countsByJobId.get(job.id) ?? 0,
        })),
    };
}

async function requireRecruiterJob(recruiterUserId: string, jobId: number) {
    const { companyId } = await getRecruiterCompany(recruiterUserId, "Job not found");
    await verifyCompanyJob(companyId, jobId);
    await verifyRecruitingMembership(companyId, recruiterUserId);
}

export async function getRecruiterJobApplications(
    recruiterUserId: string,
    jobId: number,
    page: number,
    limit: number,
    status?: ApplicationStatus,
) {
    await requireRecruiterJob(recruiterUserId, jobId);

    const { applications, total, statusCounts } = await findJobApplications(jobId, page, limit, status);
    const countsByStatus = new Map(statusCounts.map(group => [group.status, group._count._all]));

    return {
        jobId,
        applications,
        counts: {
            all: statusCounts.reduce((sum, group) => sum + group._count._all, 0),
            underReview: countsByStatus.get("UNDER_REVIEW") ?? 0,
            shortlisted: countsByStatus.get("SHORTLISTED") ?? 0,
            interview: countsByStatus.get("INTERVIEW") ?? 0,
            accepted: countsByStatus.get("ACCEPTED") ?? 0,
            rejected: countsByStatus.get("REJECTED") ?? 0,
        },
        pagination: { page, limit, total },
    };
}

export async function findAuthorizedApplication(recruiterUserId: string, applicationId: number) {
    const application = await findApplicationById(applicationId);
    if (!application) throw new AppError(404, "Application not found");

    try {
        await requireRecruiterJob(recruiterUserId, application.jobId);
    } catch (error) {
        if (error instanceof AppError && error.statusCode === 404) {
            throw new AppError(404, "Application not found");
        }
        throw error;
    }

    return application;
}

export async function getRecruiterApplication(recruiterUserId: string, applicationId: number) {
    const ownedApplication = await findAuthorizedApplication(recruiterUserId, applicationId);
    const cv = await findCvForApplication(ownedApplication);
    const { candidateUserId: _candidateUserId, ...application } = ownedApplication;
    return {
        application,
        cv: cv && { id: cv.id, filename: cv.filename, sizeBytes: cv.sizeBytes },
    };
}

export async function getRecruiterApplicationCv(recruiterUserId: string, applicationId: number) {
    const application = await findAuthorizedApplication(recruiterUserId, applicationId);
    const cv = await findCvForApplication(application);
    if (!cv) throw new AppError(404, "CV not found");
    return { filename: cv.filename, storageKey: cv.storageKey };
}

type RecruiterStatus = "SHORTLISTED" | "INTERVIEW" | "ACCEPTED" | "REJECTED";

const allowedSourceStatuses: Record<RecruiterStatus, ApplicationStatus[]> = {
    SHORTLISTED: ["UNDER_REVIEW"],
    INTERVIEW: ["SHORTLISTED"],
    ACCEPTED: ["INTERVIEW"],
    REJECTED: ["UNDER_REVIEW", "SHORTLISTED", "INTERVIEW"],
};

export async function changeRecruiterApplicationStatus(
    recruiterUserId: string,
    applicationId: number,
    status: RecruiterStatus,
) {
    const current = await findAuthorizedApplication(recruiterUserId, applicationId);
    const advancing = status === "INTERVIEW" || status === "ACCEPTED";
    if (current.recruiterId !== null || (current.recruiterUserId !== null && current.recruiterUserId !== recruiterUserId)) {
        throw new AppError(advancing ? 403 : 409, "Application is assigned to another recruiter");
    }

    const requiresAssignment = advancing || (status === "REJECTED" && current.status !== "UNDER_REVIEW");
    if (!allowedSourceStatuses[status].includes(current.status) || (requiresAssignment && current.recruiterUserId === null)) {
        throw new AppError(409, "Application status transition is not allowed");
    }

    const assignment = status === "SHORTLISTED" && current.recruiterUserId === null ? recruiterUserId : undefined;
    const application = await updateApplicationStatus(current, status, recruiterUserId, assignment);
    if (!application) throw new AppError(409, "Application changed before it could be updated");
    return { application };
}

export function getCandidateApplications(candidateUserId: string) {
    return findCandidateApplications(candidateUserId);
}

export async function submitApplication(
    candidateUserId: string,
    jobId: number,
    cvId: number,
    applicationNote?: string,
) {
    const cv = await findCvByIdAndCandidateUserId(cvId, candidateUserId);
    if (!cv) throw new AppError(404, "CV not found or does not belong to candidate");

    const job = await findPublishedJob(jobId);
    if (!job) throw new AppError(404, "Job not found or not available");

    const jobRecord = typeof job === "object" && job !== null ? (job as Record<string, unknown>) : {};
    const jobTitle = typeof jobRecord.title === "string" && jobRecord.title.trim() ? jobRecord.title.trim() : undefined;
    const companyName = typeof jobRecord.companyName === "string" && jobRecord.companyName.trim()
        ? jobRecord.companyName.trim()
        : undefined;
    const employmentType = typeof jobRecord.workMode === "string" && jobRecord.workMode.trim()
        ? jobRecord.workMode.trim()
        : undefined;
    const location = typeof jobRecord.location === "string" && jobRecord.location.trim()
        ? jobRecord.location.trim()
        : undefined;

    return createApplication({
        candidateUserId,
        jobId,
        cvId,
        ...(applicationNote !== undefined ? { applicationNote } : {}),
        ...(jobTitle !== undefined ? { jobTitle } : {}),
        ...(companyName !== undefined ? { companyName } : {}),
        ...(employmentType !== undefined ? { employmentType } : {}),
        ...(location !== undefined ? { location } : {}),
    });
}
