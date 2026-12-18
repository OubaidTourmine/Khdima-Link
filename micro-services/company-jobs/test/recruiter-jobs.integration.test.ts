import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { CompanyRole, JobStatus, JobType, WorkMode } from "../src/generated/prisma/enums.js";

const databaseUrl = process.env.COMPANY_JOBS_TEST_DATABASE_URL;
assert(databaseUrl, "Set COMPANY_JOBS_TEST_DATABASE_URL to a disposable, migrated Company & Jobs database");
process.env.DATABASE_URL = databaseUrl;
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
process.env.JWT_PUBLIC_KEY_B64 = (publicKey.export({ type: "spki", format: "der" }) as Buffer).toString("base64");

function makeToken(identityUserId: string, role = "RECRUITER") {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const unsigned = `${encode({ alg: "EdDSA", typ: "JWT" })}.${encode({
        sub: identityUserId, role, jti: randomUUID(), iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600, iss: "hireflow-identity",
    })}`;
    return `${unsigned}.${sign(null, Buffer.from(unsigned), privateKey).toString("base64url")}`;
}

const { prisma } = await import("../src/lib/prisma.js");
const { default: app } = await import("../src/app.js");

const API = "/api/company-jobs/recruiter/jobs";
let server: Server | undefined;
let baseUrl = "";
let companyIds: number[] = [];

function makeBody(overrides: Record<string, unknown> = {}) {
    return {
        title: "Integration Backend Engineer",
        location: "Rabat",
        workMode: WorkMode.REMOTE,
        jobType: JobType.FULL_TIME,
        description: "Integration test job description.",
        responsibilities: ["Build APIs"],
        requirements: ["TypeScript"],
        ...overrides,
    };
}

function authHeaders(userId: string, companyId?: number | string, role = "RECRUITER") {
    const headers: Record<string, string> = { authorization: `Bearer ${makeToken(userId, role)}` };
    if (companyId !== undefined) headers["x-company-id"] = String(companyId);
    return headers;
}

async function callApi(
    method: string,
    path: string,
    headers: Record<string, string>,
    body?: unknown,
): Promise<Response> {
    const requestHeaders = { ...headers };
    const init: RequestInit = { method, headers: requestHeaders };
    if (body !== undefined) {
        requestHeaders["content-type"] = "application/json";
        init.body = JSON.stringify(body);
    }
    return fetch(`${baseUrl}${path}`, init);
}

async function createCompany(): Promise<number> {
    const company = await prisma.company.create({
        data: { name: `Recruiter integration ${randomUUID()}` },
    });
    companyIds.push(company.id);
    return company.id;
}

async function addMembership(companyId: number, userId: string, role = CompanyRole.OWNER): Promise<void> {
    await prisma.companyMember.create({ data: { companyId, identityUserId: userId, role } });
}

async function createJob(
    companyId: number,
    overrides: {
        title?: string;
        status?: JobStatus;
        jobType?: JobType;
        createdAt?: Date;
        responsibilities?: string[];
        requirements?: string[];
    } = {},
) {
    return prisma.job.create({
        data: {
            companyId,
            title: overrides.title ?? `Integration Job ${randomUUID()}`,
            location: "Rabat",
            workMode: WorkMode.REMOTE,
            jobType: overrides.jobType ?? JobType.FULL_TIME,
            status: overrides.status ?? JobStatus.DRAFT,
            description: "Integration test job description.",
            responsibilities: overrides.responsibilities ?? ["Build APIs"],
            requirements: overrides.requirements ?? ["TypeScript"],
            ...(overrides.createdAt ? { createdAt: overrides.createdAt } : {}),
        },
    });
}

async function expectJson(response: Response, status: number): Promise<any> {
    assert.equal(response.status, status);
    return response.json();
}

async function waitPast(timestamp: string): Promise<void> {
    const previous = Date.parse(timestamp);
    while (Date.now() <= previous) {
        await new Promise((resolve) => setTimeout(resolve, 2));
    }
}

before(async () => {
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    baseUrl = `http://127.0.0.1:${address.port}`;
});

beforeEach(() => {
    companyIds = [];
});

afterEach(async () => {
    if (companyIds.length === 0) return;
    const ids = [...companyIds];
    await prisma.$transaction([
        prisma.job.deleteMany({ where: { companyId: { in: ids } } }),
        prisma.companyMember.deleteMany({ where: { companyId: { in: ids } } }),
        prisma.company.deleteMany({ where: { id: { in: ids } } }),
    ]);
});

after(async () => {
    if (server?.listening) {
        await new Promise<void>((resolve, reject) => {
            server?.close((error) => error ? reject(error) : resolve());
        });
    }
    await prisma.$disconnect();
});

test("creates, gets, edits, and lists a recruiter job with jobType and ISO timestamps", async () => {
    const companyId = await createCompany();
    const userId = randomUUID();
    await addMembership(companyId, userId);
    const headers = authHeaders(userId, companyId);

    const created = await expectJson(await callApi("POST", API, headers, makeBody()), 201);
    assert.equal(created.companyId, companyId);
    assert.equal(created.status, JobStatus.DRAFT);
    assert.equal(created.jobType, JobType.FULL_TIME);
    assert.equal(new Date(created.createdAt).toISOString(), created.createdAt);
    assert.equal(new Date(created.updatedAt).toISOString(), created.updatedAt);

    const detail = await expectJson(await callApi("GET", `${API}/${created.id}`, headers), 200);
    assert.deepEqual(detail.responsibilities, ["Build APIs"]);
    assert.deepEqual(detail.requirements, ["TypeScript"]);
    assert.equal(detail.jobType, JobType.FULL_TIME);
    assert.equal(new Date(detail.createdAt).toISOString(), detail.createdAt);
    assert.equal(new Date(detail.updatedAt).toISOString(), detail.updatedAt);

    const edited = await expectJson(
        await callApi("PATCH", `${API}/${created.id}`, headers, { title: "Edited integration job", jobType: JobType.CONTRACT }),
        200,
    );
    assert.equal(edited.title, "Edited integration job");
    assert.equal(edited.jobType, JobType.CONTRACT);

    const listed = await expectJson(await callApi("GET", API, headers), 200);
    assert.deepEqual(listed.meta, { page: 1, limit: 10, total: 1, totalPages: 1 });
    assert.equal(listed.data[0].jobType, JobType.CONTRACT);
    assert.equal(listed.data[0].createdAt, created.createdAt);
    assert.equal(listed.data[0].updatedAt, edited.updatedAt);
});

test("updates updatedAt after edit, publish, close, and reopen", async () => {
    const companyId = await createCompany();
    const userId = randomUUID();
    await addMembership(companyId, userId);
    const headers = authHeaders(userId, companyId);
    const created = await expectJson(await callApi("POST", API, headers, makeBody()), 201);
    let previousUpdatedAt = created.updatedAt as string;

    await waitPast(previousUpdatedAt);
    const edited = await expectJson(await callApi("PATCH", `${API}/${created.id}`, headers, { title: "Timestamp edit" }), 200);
    assert(Date.parse(edited.updatedAt) > Date.parse(previousUpdatedAt), "edit must advance updatedAt");
    previousUpdatedAt = edited.updatedAt;

    for (const [action, expectedStatus] of [
        ["publish", JobStatus.PUBLISHED],
        ["close", JobStatus.CLOSED],
        ["reopen", JobStatus.PUBLISHED],
    ] as const) {
        await waitPast(previousUpdatedAt);
        const result = await expectJson(await callApi("POST", `${API}/${created.id}/${action}`, headers), 200);
        assert.equal(result.status, expectedStatus);
        assert(Date.parse(result.updatedAt) > Date.parse(previousUpdatedAt), `${action} must advance updatedAt`);
        previousUpdatedAt = result.updatedAt;
    }
});

test("rejects every invalid lifecycle transition and editing a CLOSED job", async () => {
    const companyId = await createCompany();
    const userId = randomUUID();
    await addMembership(companyId, userId);
    const headers = authHeaders(userId, companyId);
    const cases: Array<[JobStatus, "publish" | "close" | "reopen"]> = [
        [JobStatus.PUBLISHED, "publish"],
        [JobStatus.CLOSED, "publish"],
        [JobStatus.DRAFT, "close"],
        [JobStatus.CLOSED, "close"],
        [JobStatus.DRAFT, "reopen"],
        [JobStatus.PUBLISHED, "reopen"],
    ];

    for (const [status, action] of cases) {
        const job = await createJob(companyId, { status });
        await expectJson(await callApi("POST", `${API}/${job.id}/${action}`, headers), 409);
    }
    const closed = await createJob(companyId, { status: JobStatus.CLOSED });
    await expectJson(await callApi("PATCH", `${API}/${closed.id}`, headers, { title: "Must remain closed" }), 409);
});

test("deletes DRAFT jobs only and preserves PUBLISHED and CLOSED rows", async () => {
    const companyId = await createCompany();
    const userId = randomUUID();
    await addMembership(companyId, userId);
    const headers = authHeaders(userId, companyId);

    const draft = await createJob(companyId, { status: JobStatus.DRAFT });
    const draftResponse = await callApi("DELETE", `${API}/${draft.id}`, headers);
    assert.equal(draftResponse.status, 204);
    assert.equal(await draftResponse.text(), "");
    assert.equal(await prisma.job.findUnique({ where: { id: draft.id } }), null);

    for (const status of [JobStatus.PUBLISHED, JobStatus.CLOSED]) {
        const job = await createJob(companyId, { status });
        await expectJson(await callApi("DELETE", `${API}/${job.id}`, headers), 409);
        assert.equal((await prisma.job.findUnique({ where: { id: job.id } }))?.status, status);
    }
});

test("hides another company's job as 404 for GET, PATCH, lifecycle, and DELETE without changing it", async () => {
    const companyAId = await createCompany();
    const companyBId = await createCompany();
    const userA = randomUUID();
    await addMembership(companyAId, userA);
    const foreign = await createJob(companyBId, { title: "Tenant B protected job", status: JobStatus.DRAFT });
    const before = await prisma.job.findUnique({ where: { id: foreign.id } });
    assert(before);
    const headers = authHeaders(userA, companyAId);
    const requests: Array<[string, string, unknown?]> = [
        ["GET", `${API}/${foreign.id}`],
        ["PATCH", `${API}/${foreign.id}`, { title: "Unauthorized edit" }],
        ["POST", `${API}/${foreign.id}/publish`],
        ["POST", `${API}/${foreign.id}/close`],
        ["POST", `${API}/${foreign.id}/reopen`],
        ["DELETE", `${API}/${foreign.id}`],
    ];

    for (const [method, path, body] of requests) {
        await expectJson(await callApi(method, path, headers, body), 404);
    }
    const after = await prisma.job.findUnique({ where: { id: foreign.id } });
    assert.deepEqual(after, before);
});

test("enforces membership and recruiter identity on all eight recruiter routes", async () => {
    const companyAId = await createCompany();
    const companyBId = await createCompany();
    const memberA = randomUUID();
    await addMembership(companyAId, memberA);
    const job = await createJob(companyAId, { status: JobStatus.DRAFT });
    const routes: Array<[string, string, unknown?]> = [
        ["POST", API, makeBody()],
        ["GET", API],
        ["GET", `${API}/${job.id}`],
        ["PATCH", `${API}/${job.id}`, { title: "Updated" }],
        ["POST", `${API}/${job.id}/publish`],
        ["POST", `${API}/${job.id}/close`],
        ["POST", `${API}/${job.id}/reopen`],
        ["DELETE", `${API}/${job.id}`],
    ];
    const noMembershipUser = randomUUID();

    for (const [method, path, body] of routes) {
        await expectJson(await callApi(method, path, authHeaders(noMembershipUser), body), 403);
        await expectJson(await callApi(method, path, authHeaders(memberA, undefined, "CANDIDATE"), body), 403);
        await expectJson(await callApi(method, path, {}, body), 401);
    }

    // x-company-id is not an authorization source: a spoofed value cannot change the verified member's company.
    const scopedList = await expectJson(await callApi("GET", API, authHeaders(memberA, companyBId)), 200);
    assert.deepEqual(scopedList.data.map((item: { id: number }) => item.id), [job.id]);
});

test("uses the single CompanyMember for company scope and ignores client company headers", async () => {
    const companyAId = await createCompany();
    const companyBId = await createCompany();
    const userId = randomUUID();
    await addMembership(companyAId, userId, CompanyRole.OWNER);
    const jobA = await createJob(companyAId, { title: "Company A only" });
    await createJob(companyBId, { title: "Company B only" });

    const list = await expectJson(await callApi("GET", API, authHeaders(userId)), 200);
    assert.deepEqual(list.data.map((item: { id: number }) => item.id), [jobA.id]);
    const spoofedList = await expectJson(await callApi("GET", API, authHeaders(userId, companyBId)), 200);
    assert.deepEqual(spoofedList.data.map((item: { id: number }) => item.id), [jobA.id]);
    const created = await expectJson(await callApi("POST", API, authHeaders(userId, companyBId), makeBody()), 201);
    assert.equal(created.companyId, companyAId);
});

test("searches case-insensitively and paginates, filters, and sorts recruiter jobs", async () => {
    const companyId = await createCompany();
    const userId = randomUUID();
    await addMembership(companyId, userId);
    const headers = authHeaders(userId, companyId);
    const oldest = await createJob(companyId, {
        title: "alpha Backend",
        status: JobStatus.DRAFT,
        createdAt: new Date("2025-01-01T00:00:00.000Z"),
    });
    const middle = await createJob(companyId, {
        title: "Bravo backend",
        status: JobStatus.PUBLISHED,
        createdAt: new Date("2025-06-01T00:00:00.000Z"),
    });
    const newest = await createJob(companyId, {
        title: "Charlie BACKEND",
        status: JobStatus.DRAFT,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
    });

    const page1 = await expectJson(await callApi("GET", `${API}?q=bAcKeNd&limit=2&page=1`, headers), 200);
    assert.equal(page1.data.length, 2);
    assert.deepEqual(page1.meta, { page: 1, limit: 2, total: 3, totalPages: 2 });
    const page2 = await expectJson(await callApi("GET", `${API}?q=bAcKeNd&limit=2&page=2`, headers), 200);
    assert.equal(page2.data.length, 1);
    assert.deepEqual(page2.meta, { page: 2, limit: 2, total: 3, totalPages: 2 });

    const draftPage = await expectJson(await callApi("GET", `${API}?status=DRAFT`, headers), 200);
    assert.deepEqual(draftPage.data.map((item: { id: number }) => item.id).sort(), [oldest.id, newest.id].sort());

    const titleSorted = await expectJson(await callApi("GET", `${API}?sort=title&order=asc`, headers), 200);
    assert.deepEqual(titleSorted.data.map((item: { title: string }) => item.title), ["alpha Backend", "Bravo backend", "Charlie BACKEND"]);
    const createdSorted = await expectJson(await callApi("GET", `${API}?sort=createdAt&order=desc`, headers), 200);
    assert.deepEqual(createdSorted.data.map((item: { id: number }) => item.id), [newest.id, middle.id, oldest.id]);
    assert.equal((await callApi("GET", `${API}?limit=51`, headers)).status, 400);
});

test("allows exactly one concurrent publish and one concurrent draft deletion", async () => {
    const companyId = await createCompany();
    const userId = randomUUID();
    await addMembership(companyId, userId);
    const headers = authHeaders(userId, companyId);

    const publishJob = await createJob(companyId, { status: JobStatus.DRAFT });
    const publishResults = await Promise.all([
        callApi("POST", `${API}/${publishJob.id}/publish`, headers),
        callApi("POST", `${API}/${publishJob.id}/publish`, headers),
    ]);
    assert.deepEqual(publishResults.map((response) => response.status).sort(), [200, 409]);

    const deleteJob = await createJob(companyId, { status: JobStatus.DRAFT });
    const deleteResults = await Promise.all([
        callApi("DELETE", `${API}/${deleteJob.id}`, headers),
        callApi("DELETE", `${API}/${deleteJob.id}`, headers),
    ]);
    assert.deepEqual(deleteResults.map((response) => response.status).sort(), [204, 404]);
    assert.equal(await prisma.job.findUnique({ where: { id: deleteJob.id } }), null);
});
