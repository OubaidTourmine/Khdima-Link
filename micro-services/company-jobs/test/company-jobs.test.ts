import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { parse } from "dotenv";

const databaseUrl = process.env.COMPANY_JOBS_TEST_DATABASE_URL;
assert(databaseUrl, "Set COMPANY_JOBS_TEST_DATABASE_URL to a disposable, migrated Company & Jobs database");
process.env.DATABASE_URL = databaseUrl;

const token = randomUUID();
process.env.COMPANY_JOBS_INTERNAL_TOKEN = token;

const { default: app } = await import("../src/app.js");
const { prisma } = await import("../src/lib/prisma.js");
const { mapJobNotificationSummary } = await import("../src/modules/jobs/job-service.js");

const marker = randomUUID();
const companyIds: number[] = [];
const jobDetails = {
    description: "Test job description",
    location: "Casablanca",
    workMode: "HYBRID" as const,
    skills: ["TypeScript"],
    requirements: ["Backend experience"],
    responsibilities: ["Maintain APIs"],
};
let companyId: number;
let otherCompanyId: number;
let emptyCompanyId: number;
let draftId: number;
let publishedId: number;
let closedId: number;
let emptyCompanyJobId: number;
let frontendId: number;
let otherJobId: number;
let server: Server | undefined;
let baseUrl: string;
const ownerUserId = randomUUID();
const recruiterUserId = randomUUID();
const otherCompanyUserId = randomUUID();

async function createCompany(name: string) {
    const company = await prisma.company.create({ data: { name } });
    companyIds.push(company.id);
    return company.id;
}

async function createJob(companyId: number, title: string, status: "DRAFT" | "PUBLISHED" | "CLOSED") {
    const job = await prisma.job.create({
        data: { ...jobDetails, companyId, title: `${title} ${marker}`, status },
    });
    return job.id;
}

function internalJobs(suffix = "", id: number | string = companyId, authorization = `Bearer ${token}`) {
    const headers = authorization ? { Authorization: authorization } : undefined;
    return fetch(`${baseUrl}/internal/companies/${id}/jobs${suffix}`, { headers });
}

function internalJobNotificationSummary(jobId: number | string, authorization = `Bearer ${token}`) {
    const headers = authorization ? { Authorization: authorization } : undefined;
    return fetch(`${baseUrl}/internal/jobs/${jobId}/notification-summary`, { headers });
}

before(async () => {
    companyId = await createCompany("Listing test company");
    otherCompanyId = await createCompany("Other test company");
    emptyCompanyId = await createCompany("Empty test company");
    draftId = await createJob(companyId, "Backend 100% Engineer", "DRAFT");
    publishedId = await createJob(companyId, "Backend Developer", "PUBLISHED");
    closedId = await createJob(companyId, "Backend Lead", "CLOSED");
    emptyCompanyJobId = await createJob(emptyCompanyId, "No Members", "DRAFT");
    frontendId = await createJob(companyId, "Frontend Engineer", "PUBLISHED");
    otherJobId = await createJob(otherCompanyId, "Backend Engineer", "PUBLISHED");

    await prisma.companyMember.createMany({
        data: [
            { companyId, identityUserId: ownerUserId, role: "OWNER" },
            { companyId, identityUserId: recruiterUserId, role: "RECRUITER" },
            { companyId: otherCompanyId, identityUserId: otherCompanyUserId, role: "RECRUITER" },
        ],
    });

    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
    try {
        const listener = server;
        if (listener?.listening) {
            await new Promise<void>((resolve, reject) => {
                listener.close(error => error ? reject(error) : resolve());
            });
        }
        if (companyIds.length > 0) {
            await prisma.$transaction([
                prisma.job.deleteMany({ where: { companyId: { in: companyIds } } }),
                prisma.company.deleteMany({ where: { id: { in: companyIds } } }),
            ]);
        }
    } finally {
        await prisma.$disconnect();
    }
});

test("accepts a valid internal credential and returns only the requested company's jobs in all statuses", async () => {
    const response = await internalJobs();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        jobs: [
            { id: draftId, companyId, title: `Backend 100% Engineer ${marker}`, location: "Casablanca", workMode: "HYBRID", status: "DRAFT" },
            { id: publishedId, companyId, title: `Backend Developer ${marker}`, location: "Casablanca", workMode: "HYBRID", status: "PUBLISHED" },
            { id: closedId, companyId, title: `Backend Lead ${marker}`, location: "Casablanca", workMode: "HYBRID", status: "CLOSED" },
            { id: frontendId, companyId, title: `Frontend Engineer ${marker}`, location: "Casablanca", workMode: "HYBRID", status: "PUBLISHED" },
        ],
        counts: { all: 4, active: 2, closed: 1 },
        pagination: { page: 1, limit: 10, total: 4 },
    });
});

test("rejects a missing internal credential", async () => {
    const response = await internalJobs("", companyId, "");
    assert.equal(response.status, 401);
});

test("rejects an incorrect internal credential", async () => {
    const response = await internalJobs("", companyId, `Bearer ${randomUUID()}`);
    assert.equal(response.status, 401);
});

test("protects the notification summary with the internal service credential", async () => {
    for (const authorization of ["", `Bearer ${randomUUID()}`]) {
        const response = await internalJobNotificationSummary(draftId, authorization);
        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), { error: "Unauthorized" });
    }
});

test("validates notification summary job IDs and returns 404 for unknown jobs", async () => {
    for (const id of ["0", "-1", "1.5", "job", "2147483648"]) {
        const response = await internalJobNotificationSummary(id);
        assert.equal(response.status, 400, id);
        assert.deepEqual(await response.json(), { error: "Invalid job ID" });
    }

    const unknown = await internalJobNotificationSummary(2_147_483_647);
    assert.equal(unknown.status, 404);
    assert.deepEqual(await unknown.json(), { error: "Job not found" });
});

test("returns sorted distinct owner and recruiter UUIDs for draft and closed jobs only", async () => {
    for (const [jobId, title] of [[draftId, "Backend 100% Engineer"], [closedId, "Backend Lead"]] as const) {
        const response = await internalJobNotificationSummary(jobId);
        assert.equal(response.status, 200);
        const result = await response.json();
        assert.deepEqual(result, {
            jobId,
            title: `${title} ${marker}`,
            companyName: "Listing test company",
            recruiterUserIds: [ownerUserId, recruiterUserId].sort(),
        });
        assert.equal(new Set(result.recruiterUserIds).size, result.recruiterUserIds.length);
        assert.equal(result.recruiterUserIds.includes(otherCompanyUserId), false);
    }
});

test("returns an empty recipient list when the company has no members", async () => {
    const response = await internalJobNotificationSummary(emptyCompanyJobId);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        jobId: emptyCompanyJobId,
        title: `No Members ${marker}`,
        companyName: "Empty test company",
        recruiterUserIds: [],
    });
});

test("deduplicates repeated membership identities in the notification summary mapper", () => {
    assert.deepEqual(mapJobNotificationSummary({
        id: draftId,
        title: "Duplicate membership test",
        company: {
            name: "Listing test company",
            members: [
                { identityUserId: ownerUserId },
                { identityUserId: recruiterUserId },
                { identityUserId: ownerUserId },
            ],
        },
    }), {
        jobId: draftId,
        title: "Duplicate membership test",
        companyName: "Listing test company",
        recruiterUserIds: [ownerUserId, recruiterUserId].sort(),
    });
});

test("confirms ownership of draft, published, and closed jobs with a valid credential", async () => {
    for (const id of [draftId, publishedId, closedId]) {
        const response = await internalJobs(`/${id}`);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { id, companyId });
    }
});

test("requires a valid internal credential before checking job ownership", async () => {
    for (const authorization of ["", `Bearer ${randomUUID()}`]) {
        const response = await internalJobs(`/${publishedId}`, companyId, authorization);
        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), { error: "Unauthorized" });
    }
});

test("returns the same 404 for a foreign job and an unknown job", async () => {
    for (const id of [otherJobId, 2_147_483_647]) {
        const response = await internalJobs(`/${id}`);
        assert.equal(response.status, 404);
        assert.deepEqual(await response.json(), { error: "Job not found" });
    }
});

test("rejects invalid company and job IDs on the ownership route", async () => {
    for (const id of ["0", "-1", "1.5", "job", "2147483648", "%"]) {
        assert.equal((await internalJobs(`/${publishedId}`, id)).status, 400, id);
        assert.equal((await internalJobs(`/${id}`)).status, 400, id);
    }
});

test("fails closed without a configured secret and with the example environment file", async () => {
    const exampleEnv = parse(await readFile(new URL("../../../.env.example", import.meta.url)));
    const exampleToken = exampleEnv.COMPANY_JOBS_INTERNAL_TOKEN ?? "";

    delete process.env.COMPANY_JOBS_INTERNAL_TOKEN;
    try {
        assert.equal((await internalJobs()).status, 503);
        assert.equal((await internalJobs(`/${publishedId}`)).status, 503);

        process.env.COMPANY_JOBS_INTERNAL_TOKEN = exampleToken;
        const exampleResponse = await internalJobs("", companyId, `Bearer ${exampleToken || token}`);
        assert.equal(exampleResponse.status, 503);
    } finally {
        process.env.COMPANY_JOBS_INTERNAL_TOKEN = token;
    }
});

test("active only lists published jobs and closed only lists closed jobs", async () => {
    for (const [status, ids] of [["active", [publishedId, frontendId]], ["closed", [closedId]]] as const) {
        const response = await internalJobs(`?status=${status}`);
        assert.equal(response.status, 200);
        const result = await response.json();
        assert.deepEqual(result.jobs.map((job: { id: number }) => job.id), ids);
        assert.deepEqual(result.counts, { all: 4, active: 2, closed: 1 });
        assert.deepEqual(result.pagination, { page: 1, limit: 10, total: ids.length });
    }
});

test("searches titles case-insensitively and keeps full search counts on every page", async () => {
    for (const [page, limit, ids] of [
        [1, 1, [draftId]], [2, 1, [publishedId]], [3, 1, [closedId]], [2, 2, [closedId]],
        [4, 1, []], [Number.MAX_SAFE_INTEGER, 100, []],
    ] as const) {
        const response = await internalJobs(`?status=all&search=%20bAcKEnD%20&page=${page}&limit=${limit}`);
        assert.equal(response.status, 200);
        const result = await response.json();
        assert.deepEqual(result.jobs.map((job: { id: number }) => job.id), ids);
        assert.deepEqual(result.counts, { all: 3, active: 1, closed: 1 });
        assert.deepEqual(result.pagination, { page, limit, total: 3 });
    }
});

test("treats percent as a literal character in title searches", async () => {
    const response = await internalJobs("?search=%25");
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result.jobs.map((job: { id: number }) => job.id), [draftId]);
    assert.deepEqual(result.counts, { all: 1, active: 0, closed: 0 });
});

test("returns an empty page for a company with no jobs", async () => {
    const response = await internalJobs("", emptyCompanyId);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        jobs: [],
        counts: { all: 0, active: 0, closed: 0 },
        pagination: { page: 1, limit: 10, total: 0 },
    });
});

test("returns 404 for a missing company", async () => {
    const response = await internalJobs("", 2_147_483_647);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "Company not found" });
});

test("rejects invalid company IDs and query parameters", async () => {
    const invalidIds = ["0", "-1", "1.5", "company", "2147483648", "%"];
    const invalidQueries = [
        "?page=0", "?page=-1", "?page=1.5", "?page=9007199254740992", "?page=1&page=2",
        "?limit=0", "?limit=101", "?limit=2.5", "?limit=1&limit=2",
        "?status=PUBLISHED", "?status=active&status=closed", "?status=",
        "?search=a&search=b", "?search[title]=backend", "?search=%00", `?search=${"a".repeat(201)}`,
    ];
    for (const id of invalidIds) {
        const response = await internalJobs("", id);
        assert.equal(response.status, 400, id);
    }
    for (const query of invalidQueries) {
        const response = await internalJobs(query);
        assert.equal(response.status, 400, query);
    }
});

test("public list and detail still expose only published jobs with their existing response shapes", async () => {
    const publicUrl = `${baseUrl}/api/company-jobs/jobs`;
    const response = await fetch(`${publicUrl}?search=${marker.toUpperCase()}&location=CASABLANCA&workMode=HYBRID&page=1&limit=2`);
    assert.equal(response.status, 200);
    const list = await response.json();
    const publishedJob = {
        ...jobDetails,
        id: publishedId,
        title: `Backend Developer ${marker}`,
        companyName: "Listing test company",
    };
    assert.deepEqual(list, {
        page: 1, limit: 2, skip: 0, total: 3, totalPages: 2,
        jobs: [publishedJob, { ...publishedJob, id: frontendId, title: `Frontend Engineer ${marker}` }],
    });
    const secondPage = await fetch(`${publicUrl}?search=${marker}&page=2&limit=2`);
    assert.equal(secondPage.status, 200);
    assert.deepEqual(
        (await secondPage.json()).jobs.map((job: { id: number }) => job.id),
        [otherJobId],
    );

    const detail = await fetch(`${publicUrl}/${publishedId}`);
    assert.equal(detail.status, 200);
    assert.deepEqual(await detail.json(), { ...publishedJob, responsibilities: jobDetails.requirements });
    for (const id of [draftId, closedId]) {
        assert.equal((await fetch(`${publicUrl}/${id}`)).status, 404);
    }
});

test("GET listing and ownership requests leave company and job records unchanged", async () => {
    const readFixtures = () => prisma.company.findMany({
        where: { id: { in: companyIds } },
        orderBy: { id: "asc" },
        include: { jobs: { orderBy: { id: "asc" } } },
    });
    const before = await readFixtures();
    const response = await internalJobs("?status=closed&search=backend&limit=1");
    assert.equal(response.status, 200);
    await response.json();
    const ownership = await internalJobs(`/${closedId}`);
    assert.equal(ownership.status, 200);
    await ownership.json();
    assert.deepEqual(await readFixtures(), before);
});

test("public sorting orders all filtered jobs before pagination", async () => {
    const fixtureCompany = await createCompany("Sort fixtures");
    const suffix = randomUUID();
    const base = { ...jobDetails, companyId: fixtureCompany };
    const ids: number[] = [];
    for (const [index, title] of ["zeta", "ALPHA", "beta", "alpha", "Gamma"].entries()) {
        const job = await prisma.job.create({ data: {
            ...base, title: `${title} ${suffix}`,
            createdAt: new Date(Date.UTC(2026, 0, [3, 1, 4, 1, 2][index])),
        } });
        ids.push(job.id);
    }
    const matching = { ...base, title: `Hidden ${suffix}` };
    await prisma.job.createMany({ data: [
        { ...matching, status: "DRAFT" }, { ...matching, status: "CLOSED" },
        { ...matching, location: "Rabat" }, { ...matching, workMode: "REMOTE" },
        { ...base, title: "Different keyword" },
    ] });

    const url = `${baseUrl}/api/company-jobs/jobs?search=${suffix}&location=CASA&workMode=HYBRID&limit=2`;
    for (const [query, expected] of [
        ["", [0, 1, 2, 3, 4]],
        ["&sort=createdAt&order=desc", [2, 0, 4, 1, 3]],
        ["&sort=createdAt&order=asc", [1, 3, 4, 0, 2]],
        ["&sort=title&order=asc", [1, 3, 2, 4, 0]],
        ["&sort=title&order=desc", [0, 4, 2, 1, 3]],
    ] as const) {
        for (let page = 1; page <= 3; page++) {
            const response = await fetch(`${url}${query}&page=${page}`);
            assert.equal(response.status, 200);
            const list = await response.json();
            assert.equal(list.total, 5);
            assert.equal(list.totalPages, 3);
            assert.deepEqual(list.jobs.map((job: { id: number }) => job.id),
                expected.slice((page - 1) * 2, page * 2).map(index => ids[index]), query);
        }
    }
    for (const query of ["&sort=invalid", "&sort=title&order=invalid", "&sort=title&sort=createdAt"]) {
        assert.equal((await fetch(url + query)).status, 400);
    }
});
