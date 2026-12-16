import { prisma } from "../../lib/prisma.js";
import type { Application } from "../../generated/prisma/client.js";
import type { ApplicationStatus } from "../../generated/prisma/enums.js";

export type CreateApplicationData = {
    candidateUserId: string;
    jobId: number;
    cvId: number;
    applicationNote?: string;
    jobTitle?: string;
    companyName?: string;
    employmentType?: string;
    location?: string;
    candidateName?: string;
};

export async function createApplication(
    data: CreateApplicationData
) {
    return  prisma.application.create({
        data
    })
}

export function findCandidateApplications(candidateUserId: string) {
    return prisma.application.findMany({
        where: { candidateUserId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true, jobId: true, cvId: true, status: true, createdAt: true, updatedAt: true },
    });
}

export async function findApplicationById(applicationId: number) {
    return prisma.application.findUnique({
        where: { id: applicationId },
        select: {
            id: true,
            candidateId: true,
            candidateUserId: true,
            jobId: true,
            cvId: true,
            status: true,
            recruiterId: true,
            recruiterUserId: true,
            createdAt: true,
            applicationNote: true,
        },
    });
}

const chatContextSelect = {
    id: true, candidateId: true, candidateUserId: true, recruiterId: true, recruiterUserId: true, status: true,
} as const;

export async function findApplicationChatContext(applicationId: number) {
    return prisma.application.findUnique({
        where: { id: applicationId },
        select: chatContextSelect,
    });
}

export function findApplicationChatContexts(applicationIds: number[]) {
    return prisma.application.findMany({
        where: { id: { in: applicationIds } },
        select: { ...chatContextSelect, jobId: true },
    });
}

export async function updateApplicationStatus(
    current: Pick<Application, "id" | "jobId" | "status" | "recruiterId" | "recruiterUserId">,
    status: ApplicationStatus,
    actorUserId: string,
    recruiterUserId?: string,
) {
    return prisma.$transaction(async tx => {
        const [updated] = await tx.application.updateManyAndReturn({
            where: {
                id: current.id,
                jobId: current.jobId,
                status: current.status,
                recruiterId: current.recruiterId,
                recruiterUserId: current.recruiterUserId,
            },
            data: { status, ...(recruiterUserId === undefined ? {} : { recruiterUserId }) },
            select: { id: true, candidateId: true, jobId: true, status: true, recruiterId: true, recruiterUserId: true },
        });

        if (!updated) return undefined;

        await tx.applicationStatusHistory.create({
            data: {
                applicationId: updated.id,
                fromStatus: current.status,
                toStatus: updated.status,
                changedBy: actorUserId,
            },
        });
        return updated;
    });
}

export async function countApplicationsByJobIds(jobIds: number[]) {
    if (jobIds.length === 0) {
        return [];
    }

    return prisma.application.groupBy({
        by: ["jobId"],
        where: { jobId: { in: jobIds } },
        _count: { _all: true },
    });
}

export async function findJobApplications(
    jobId: number,
    page: number,
    limit: number,
    status?: ApplicationStatus,
) {
    const where = { jobId, ...(status === undefined ? {} : { status }) };

    return prisma.$transaction(async db => {
        const total = await db.application.count({ where });
        const statusCounts = await db.application.groupBy({
            by: ["status"],
            where: { jobId },
            _count: { _all: true },
        });

        // An out-of-range page needs no query or offset calculation.
        const applications = page > Math.ceil(total / limit) ? [] : await db.application.findMany({
            where,
            select: {
                id: true,
                candidateId: true,
                jobId: true,
                status: true,
                recruiterId: true,
                recruiterUserId: true,
                cvId: true,
                createdAt: true,
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            skip: (page - 1) * limit,
            take: limit,
        });

        return { applications, total, statusCounts };
    }, { isolationLevel: "RepeatableRead" });
}
