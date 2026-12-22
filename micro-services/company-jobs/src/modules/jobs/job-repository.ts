import { prisma } from "../../lib/prisma.js";
import { Prisma, type Job } from "../../generated/prisma/client.js";
import { WorkMode } from "../../generated/prisma/enums.js";
import { JobStatus } from "../../generated/prisma/enums.js";
import type { CreateJobInput } from "./job-validation.js";
import type { ListJobsQuery } from "./job-validation.js";
import { EDITABLE_JOB_STATUSES } from "./job-lifecycle.js";

export type CompanyJobStatusFilter = "all" | "active" | "closed";

export async function findJobSummaries(jobIds: number[], activeCompaniesOnly: boolean) {
    return prisma.job.findMany({
        where: { id: { in: jobIds }, ...(activeCompaniesOnly ? { company: { deletedAt: null } } : {}) },
        select: { id: true, title: true, company: { select: { id: true, name: true } } },
    });
}

export async function findJobNotificationSummary(jobId: number) {
    return prisma.job.findUnique({
        where: { id: jobId },
        select: {
            id: true,
            title: true,
            company: {
                select: {
                    name: true,
                    members: {
                        where: { role: { in: ["OWNER", "RECRUITER"] } },
                        select: { identityUserId: true },
                    },
                },
            },
        },
    });
}

export async function findCompanyJob(companyId: number, jobId: number) {
    return prisma.job.findUnique({
        where: { id: jobId, companyId, company: { deletedAt: null } },
        select: { id: true, companyId: true },
    });
}

export async function findCompanyJobsPage(
    companyId: number,
    page: number,
    limit: number,
    status: CompanyJobStatusFilter,
    search: string,
) {
    const companyJobs: Prisma.JobWhereInput = { companyId };
    if (search) {
        // Escape PostgreSQL LIKE wildcards so the search matches literal text.
        companyJobs.title = { contains: search.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" };
    }
    const filters = {
        all: companyJobs,
        active: { ...companyJobs, status: JobStatus.PUBLISHED },
        closed: { ...companyJobs, status: JobStatus.CLOSED },
    };

    return prisma.$transaction(async db => {
        const company = await db.company.findUnique({ where: { id: companyId, deletedAt: null }, select: { id: true } });
        if (!company) return null;

        const counts = {
            all: await db.job.count({ where: filters.all }),
            active: await db.job.count({ where: filters.active }),
            closed: await db.job.count({ where: filters.closed }),
        };

        // Check the total first so even a very large page cannot overflow the offset.
        if (page > Math.ceil(counts[status] / limit)) {
            return { jobs: [], counts };
        }
        const jobs = await db.job.findMany({
            where: filters[status],
            select: { id: true, companyId: true, title: true, location: true, workMode: true, status: true },
            orderBy: { id: "asc" },
            skip: (page - 1) * limit,
            take: limit,
        });
        return { jobs, counts };
    }, { isolationLevel: "RepeatableRead" });
}

export type PublishedJobsSort = {
    field: "createdAt" | "title";
    order: ListJobsQuery["order"];
};

type PublishedJob = Pick<Job, "id" | "title" | "description" | "location" | "workMode" |
    "skills" | "requirements" | "responsibilities"> & { companyName: string };

export function findPublishedJobsPage(
    skip: number, limit: number, search: string, location: string,
    workMode?: WorkMode, sort?: PublishedJobsSort,
) {
    const filteredJobs = Prisma.sql`FROM "Job" j JOIN "Company" c ON c.id = j."companyId"
        WHERE j.status = 'PUBLISHED' AND c."deletedAt" IS NULL
          AND j.title ILIKE ${"%" + search + "%"} AND j.location ILIKE ${"%" + location + "%"}
          ${workMode ? Prisma.sql`AND j."workMode" = ${workMode}::"WorkMode"` : Prisma.empty}`;
    let ordering = Prisma.sql`j.id ASC`;
    if (sort) {
        const field = sort.field === "title" ? Prisma.sql`lower(j.title)` : Prisma.sql`j."createdAt"`;
        const direction = sort.order === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
        ordering = Prisma.sql`${field} ${direction}, j.id ASC`;
    }
    return prisma.$transaction([
        prisma.$queryRaw<{ total: bigint }[]>`SELECT count(*) AS total ${filteredJobs}`,
        prisma.$queryRaw<PublishedJob[]>`
            SELECT j.id, j.title, j.description, j.location, j."workMode", c.name AS "companyName",
                   j.skills, j.requirements, j.responsibilities
            ${filteredJobs} ORDER BY ${ordering} LIMIT ${limit} OFFSET ${skip}`,
    ], { isolationLevel: "RepeatableRead" });
}

export async function findJobById(id: number) {
    return await prisma.job.findUnique({
        where : {
            id ,
            status : JobStatus.PUBLISHED,
            company: { deletedAt: null },
        },
        include : {
            company : {
                select : {
                    name : true
                }
            }
        }
    })
}

export async function createRecruiterJob(companyId: number, data: CreateJobInput) {
    return prisma.job.create({
        data: {
            companyId,
            status: JobStatus.DRAFT,
            title: data.title,
            location: data.location,
            workMode: data.workMode,
            jobType: data.jobType,
            description: data.description,
            responsibilities: data.responsibilities,
            requirements: data.requirements,
        },
    });
}

export async function findRecruiterJobById(jobId: number, companyId: number) {
    return prisma.job.findFirst({
        where: { id: jobId, companyId },
    });
}

export async function listRecruiterJobs(params: ListJobsQuery & { companyId: number }) {
    const where: Prisma.JobWhereInput = {
        companyId: params.companyId,
        ...(params.status !== undefined ? { status: params.status } : {}),
        ...(params.q !== undefined
            ? { title: { contains: params.q, mode: "insensitive" } }
            : {}),
    };
    let orderBy: Prisma.JobOrderByWithRelationInput[];
    switch (params.sort) {
        case "title":
            orderBy = [{ title: params.order }, { id: "asc" }];
            break;
        case "createdAt":
            orderBy = [{ createdAt: params.order }, { id: "asc" }];
            break;
        case "updatedAt":
            orderBy = [{ updatedAt: params.order }, { id: "asc" }];
            break;
        default:
            orderBy = [{ id: params.order }];
    }
    const skip = (params.page - 1) * params.limit;

    const [items, total] = await Promise.all([
        prisma.job.findMany({
            where,
            select: {
                id: true,
                title: true,
                location: true,
                workMode: true,
                status: true,
                jobType: true,
                createdAt: true,
                updatedAt: true,
            },
            orderBy,
            skip,
            take: params.limit,
        }),
        prisma.job.count({ where }),
    ]);

    return { items, total };
}

export async function updateEditableRecruiterJob(
    jobId: number,
    companyId: number,
    data: Prisma.JobUpdateManyMutationInput,
) {
    const result = await prisma.job.updateMany({
        where: {
            id: jobId,
            companyId,
            status: { in: [...EDITABLE_JOB_STATUSES] },
        },
        data,
    });
    if (result.count === 0) {
        return null;
    }
    return findRecruiterJobById(jobId, companyId);
}

export async function transitionRecruiterJobStatus(
    jobId: number,
    companyId: number,
    fromStatus: JobStatus,
    toStatus: JobStatus,
) {
    const result = await prisma.job.updateMany({
        where: { id: jobId, companyId, status: fromStatus },
        data: { status: toStatus },
    });
    if (result.count === 0) {
        return null;
    }
    return findRecruiterJobById(jobId, companyId);
}

export async function deleteDraftRecruiterJob(jobId: number, companyId: number): Promise<number> {
    const result = await prisma.job.deleteMany({
        where: { id: jobId, companyId, status: JobStatus.DRAFT },
    });
    return result.count;
}
