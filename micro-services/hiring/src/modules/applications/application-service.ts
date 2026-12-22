import { publishOutcome } from "../../events/application-outcomes.js";
import { syncApplicationChat } from "../../clients/communication-client.js";
import { findCvByIdAndCandidateUserId, findCvForApplication } from "../cvs/cv-repository.js";
import {
    findJobsAtActiveCompanies,
    findPublishedJob,
    findJobNotificationSummary,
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
import { findReassignmentQueue, reassignApplication } from "./assignment-repository.js";
import type { QueueFilter } from "./assignment-repository.js";
import { findDisplayNames } from "../../clients/metadata-client.js";
import { APPLICATION_CREATED_EVENT_TYPE, APPLICATION_CREATED_ROUTING_KEY, buildDomainEvent } from "../../events/event-contracts.js";
import { publishDomainEvent } from "../../events/rabbitmq-publisher.js";

type ChatApplication = NonNullable<Awaited<ReturnType<typeof findApplicationChatContext>>>;
type MembershipChecks = Map<string, Promise<string | null>>;

function legacyRecruiterJobIds(applications: ChatApplication[]) {
    return applications.filter(row => row.candidateId !== null && row.recruiterId !== null &&
        row.recruiterUserId === null).map(row => row.jobId);
}

async function presentChatContext(
    application: ChatApplication, memberships: MembershipChecks, legacyActiveJobs: ReadonlySet<number>,
) {
    const { id, candidateId, candidateUserId, recruiterId, recruiterUserId, status, recruiterCompanyId, recruiterMembershipId } = application;
    if (candidateUserId !== null && recruiterId === null) {
        let verifiedRecruiter: string | null = null;
        if (recruiterUserId && recruiterCompanyId && recruiterMembershipId) {
            const key = `${recruiterCompanyId}:${recruiterUserId}`;
            let membership = memberships.get(key);
            if (!membership) {
                membership = verifyRecruitingMembership(recruiterCompanyId, recruiterUserId)
                    .then(result => result.membershipId, error => {
                        // Keep verified candidate history readable when recruiter authorization is unavailable.
                        if (error instanceof AppError) return null;
                        throw error;
                    });
                memberships.set(key, membership);
            }
            if (await membership === recruiterMembershipId) verifiedRecruiter = recruiterUserId;
        }
        return {
            applicationId: id, candidateUserId, status,
            recruiterUserId: application.chatHandoffPending ? null : verifiedRecruiter,
            effectiveRecruiterUserId: verifiedRecruiter,
            assignmentState: application.assignmentState, assignmentVersion: application.assignmentVersion,
            chatHandoffPending: application.chatHandoffPending,
        };
    }
    if (candidateId === null || recruiterUserId !== null) {
        return undefined;
    }
    return { applicationId: id, candidateId, recruiterId: legacyActiveJobs.has(application.jobId) ? recruiterId : null, status };
}

export async function getApplicationChatContext(applicationId: number) {
    const application = await findApplicationChatContext(applicationId);
    if (!application) throw new AppError(404, "Application not found");
    const legacyActiveJobs = await findJobsAtActiveCompanies(legacyRecruiterJobIds([application]));
    const context = await presentChatContext(application, new Map(), legacyActiveJobs);
    if (!context) throw new AppError(501, "Chat context for mixed participant identities is unsupported");
    return context;
}

export async function getApplicationChatContexts(applicationIds: number[]) {
    const applications = await findApplicationChatContexts(applicationIds);
    const memberships: MembershipChecks = new Map();
    const legacyActiveJobs = await findJobsAtActiveCompanies(legacyRecruiterJobIds(applications));
    const contexts = [];
    for (let offset = 0; offset < applications.length; offset += 16) {
        const batch = await Promise.all(applications.slice(offset, offset + 16).map(async application => {
            const context = await presentChatContext(application, memberships, legacyActiveJobs);
            return context ? [{ ...context, jobId: application.jobId }] : [];
        }));
        contexts.push(...batch.flat());
    }
    return contexts;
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
    return verifyRecruitingMembership(companyId, recruiterUserId);
}

async function requireAssignmentOwner(actorId: string) {
    const { companyId } = await getRecruiterCompany(actorId);
    const membership = await verifyRecruitingMembership(companyId, actorId);
    if (membership.role !== "OWNER") throw new AppError(403, "Company owner access is required");
    return membership;
}

export async function listAwaitingReassignment(actorId: string, filter: QueueFilter) {
    const { companyId } = await requireAssignmentOwner(actorId);
    return findReassignmentQueue(companyId, filter);
}

export async function assignApplication(actorId: string, applicationId: number, targetId: string, expectedVersion: number) {
    const owner = await requireAssignmentOwner(actorId);
    const application = await findApplicationById(applicationId);
    if (!application) throw new AppError(404, "Application not found");
    try {
        await verifyCompanyJob(owner.companyId, application.jobId);
    } catch (error) {
        if (error instanceof AppError && error.statusCode === 404) throw new AppError(404, "Application not found");
        throw error;
    }
    if (application.assignmentState !== "AWAITING_REASSIGNMENT" || application.assignmentVersion !== expectedVersion) {
        throw new AppError(409, "Application assignment changed or is no longer awaiting reassignment");
    }
    if (application.recruiterCompanyId !== owner.companyId) throw new AppError(404, "Application not found");
    let target = owner;
    if (targetId !== actorId) {
        try {
            target = await verifyRecruitingMembership(owner.companyId, targetId);
        } catch (error) {
            if (error instanceof AppError && error.statusCode === 404) throw new AppError(409, "Replacement recruiter is unavailable");
            throw error;
        }
    }
    // Recheck the acting owner after the replacement lookup and just before the local write.
    let confirmedOwner;
    try {
        confirmedOwner = await verifyRecruitingMembership(owner.companyId, actorId);
    } catch (error) {
        if (error instanceof AppError && error.statusCode === 404) throw new AppError(403, "Company owner access is required");
        throw error;
    }
    if (confirmedOwner.role !== "OWNER" || confirmedOwner.membershipId !== owner.membershipId) {
        throw new AppError(403, "Company owner access is required");
    }
    return reassignApplication(applicationId, owner.companyId, expectedVersion,
        { id: actorId, membershipId: owner.membershipId }, { id: targetId, membershipId: target.membershipId });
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
        const membership = await requireRecruiterJob(recruiterUserId, application.jobId);
        return { application, membership };
    } catch (error) {
        if (error instanceof AppError && error.statusCode === 404) {
            throw new AppError(404, "Application not found");
        }
        throw error;
    }

}

export async function getRecruiterApplication(recruiterUserId: string, applicationId: number) {
    const { application: ownedApplication } = await findAuthorizedApplication(recruiterUserId, applicationId);
    const cv = await findCvForApplication(ownedApplication);
    const {
        candidateUserId: _candidateUserId, recruiterMembershipId: _membershipId, recruiterCompanyId: _companyId,
        assignmentState: _assignmentState, assignmentVersion: _assignmentVersion, ...application
    } = ownedApplication;
    return {
        application,
        cv: cv && { id: cv.id, filename: cv.filename, sizeBytes: cv.sizeBytes },
    };
}

export async function getRecruiterApplicationCv(recruiterUserId: string, applicationId: number) {
    const { application } = await findAuthorizedApplication(recruiterUserId, applicationId);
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
    const { application: current, membership } = await findAuthorizedApplication(recruiterUserId, applicationId);
    const advancing = status === "INTERVIEW" || status === "ACCEPTED";
    if (current.recruiterId !== null || (current.recruiterUserId !== null && current.recruiterUserId !== recruiterUserId)) {
        throw new AppError(advancing ? 403 : 409, "Application is assigned to another recruiter");
    }
    if (current.recruiterUserId !== null && (current.recruiterMembershipId !== membership.membershipId ||
        current.recruiterCompanyId !== membership.companyId)) {
        throw new AppError(409, "Application assignment is no longer active");
    }
    if (current.assignmentState === "AWAITING_REASSIGNMENT") {
        throw new AppError(409, "Application is awaiting reassignment");
    }

    const requiresAssignment = advancing || (status === "REJECTED" && current.status !== "UNDER_REVIEW");
    if (!allowedSourceStatuses[status].includes(current.status) || (requiresAssignment && current.recruiterUserId === null)) {
        throw new AppError(409, "Application status transition is not allowed");
    }

    const assignment = status === "SHORTLISTED" && current.recruiterUserId === null ? {
        recruiterUserId, recruiterMembershipId: membership.membershipId, recruiterCompanyId: membership.companyId,
    } : undefined;
    const updated = await updateApplicationStatus(current, status, recruiterUserId, membership.membershipId, assignment);
    if (!updated) throw new AppError(409, "Application changed before it could be updated");
    const { candidateUserId, jobTitle, companyName, pendingNotificationId, ...application } = updated;
    if (status !== "INTERVIEW") await publishOutcome(updated, status, pendingNotificationId);
    if (status === "SHORTLISTED") await syncApplicationChat(applicationId);
    if (status === "REJECTED" && current.recruiterUserId) void syncApplicationChat(applicationId);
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

    const application = await createApplication({
        candidateUserId,
        jobId,
        cvId,
        ...(applicationNote !== undefined ? { applicationNote } : {}),
        ...(jobTitle !== undefined ? { jobTitle } : {}),
        ...(companyName !== undefined ? { companyName } : {}),
        ...(employmentType !== undefined ? { employmentType } : {}),
        ...(location !== undefined ? { location } : {}),
    });

    // Enrichment and broker publishing are best effort after persistence; they never delay the apply response.
    void publishApplicationCreated(application, candidateUserId, jobId);
    return application;
}


async function publishApplicationCreated(
    application: Awaited<ReturnType<typeof createApplication>>,
    candidateUserId: string,
    jobId: number,
): Promise<void> {
    try {
        const [summaryResult, namesResult] = await Promise.allSettled([
            findJobNotificationSummary(jobId),
            findDisplayNames([candidateUserId]),
        ]);
        if (summaryResult.status !== "fulfilled" || summaryResult.value.recruiterUserIds.length === 0) {
            console.error("Cannot publish application.created: recruiter recipients unavailable", { applicationId: application.id });
            return;
        }
        const summary = summaryResult.value;
        const displayName = namesResult.status === "fulfilled"
            ? namesResult.value?.get(candidateUserId.toLowerCase())
            : undefined;
        const candidateName = displayName ? `${displayName.firstName} ${displayName.lastName}`.trim() : "A candidate";
        const event = buildDomainEvent(APPLICATION_CREATED_EVENT_TYPE, {
            applicationId: String(application.id),
            jobId: String(application.jobId),
            jobTitle: application.jobTitle?.trim() || summary.title,
            companyName: application.companyName?.trim() || summary.companyName,
            candidateUserId: application.candidateUserId ?? candidateUserId,
            candidateName: candidateName || "A candidate",
            recruiterUserIds: summary.recruiterUserIds,
        });
        await publishDomainEvent(APPLICATION_CREATED_ROUTING_KEY, event);
    } catch (error) {
        console.error("Failed to publish application.created", { applicationId: application.id, error });
    }
}
