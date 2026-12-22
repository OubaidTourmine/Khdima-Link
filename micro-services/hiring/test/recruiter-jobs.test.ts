import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import { once } from "node:events";
import { link, mkdir, mkdtemp, readFile, rename, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import type { TestContext } from "node:test";
import type { ApplicationStatus } from "../src/generated/prisma/enums.js";

const databaseUrl = process.env.HIRING_TEST_DATABASE_URL;
assert(databaseUrl, "Set HIRING_TEST_DATABASE_URL to a disposable, migrated Hiring database");
assert(decodeURIComponent(new URL(databaseUrl).pathname).toLowerCase().includes("test"), "Refusing to run Hiring tests: database name must contain 'test'");
process.env.DATABASE_URL = databaseUrl;

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const recruiterUserId = randomUUID();
const otherRecruiterUserId = randomUUID();
const membershipIds = new Map([[recruiterUserId, randomUUID()], [otherRecruiterUserId, randomUUID()]]);

function signIdentityToken(userId: string, role: "CANDIDATE" | "RECRUITER") {
    return new SignJWT({ role })
        .setProtectedHeader({ alg: "EdDSA", typ: "JWT" })
        .setIssuer("hireflow-identity")
        .setSubject(userId)
        .setJti(randomUUID())
        .setIssuedAt()
        .setExpirationTime("15m")
        .sign(privateKey);
}

const recruiterToken = await signIdentityToken(recruiterUserId, "RECRUITER");
const candidateUserId = randomUUID();
const candidateToken = await signIdentityToken(candidateUserId, "CANDIDATE");
const candidateHeaders = { Authorization: `Bearer ${candidateToken}` };
const legacyRecruiterToken = randomUUID();
const serviceToken = randomUUID();
const companyId = 4;
const otherCompanyId = 5;
const recruiterId = 17;
let nextStatusCandidateId = 300;
process.env.NODE_ENV = "development";
process.env.JWT_PUBLIC_KEY_B64 = publicKey.export({ format: "der", type: "spki" }).toString("base64");
process.env.HIRING_DEV_RECRUITER_AUTH_ENABLED = "true";
process.env.HIRING_DEV_RECRUITER_TOKEN = legacyRecruiterToken;
process.env.HIRING_DEV_RECRUITER_ID = String(recruiterId);
process.env.HIRING_DEV_RECRUITER_COMPANY_ID = String(companyId);
process.env.COMPANY_JOBS_INTERNAL_TOKEN = serviceToken;

const { prisma } = await import("../src/lib/prisma.js");
const cvIds: number[] = [];
const originalDirectory = process.cwd();
const storageDirectory = join("uploads", "cvs");
const pdfBytes = Buffer.from("%PDF-1.4\n% Hiring CV test fixture\n%%EOF\n");
let testDirectory: string | undefined;
const draft = { id: 2101, companyId, title: "Draft Engineer", location: "Rabat", workMode: "REMOTE", status: "DRAFT" };
const published = { id: 2102, companyId, title: "Backend Developer", location: "Casablanca", workMode: "HYBRID", status: "PUBLISHED" };
const closed = { id: 2103, companyId, title: "Frontend Developer", location: "Rabat", workMode: "ONSITE", status: "CLOSED" };
const otherJob = { ...published, id: 2201, companyId: otherCompanyId };
const defaultPage = {
    jobs: [draft, published, closed],
    counts: { all: 3, active: 1, closed: 1 },
    pagination: { page: 1, limit: 10, total: 3 },
};

let hiring: Server | undefined;
let upstream: Server | undefined;
let hiringUrl: string;
let upstreamReply: (req: IncomingMessage, res: ServerResponse) => void;
let discoveredCompanyId: number | null;
let canRecruit: boolean;
const upstreamRequests: Array<{ path: string | undefined; authorization: string | undefined }> = [];
const authorizationRequests: Array<{ path: string; authorization: string | undefined }> = [];

async function listen(server: Server) {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    return `http://127.0.0.1:${address.port}`;
}

function close(server: Server | undefined) {
    if (!server?.listening) return;
    return new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
    });
}

function respond(status: number, body: unknown) {
    upstreamReply = (_req, res) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(body));
    };
}

function listJobs(query = "", authorization = `Bearer ${recruiterToken}`) {
    const headers = authorization ? { Authorization: authorization } : {};
    return fetch(`${hiringUrl}/api/recruiter/jobs${query}`, { headers });
}

function listApplicants(jobId: number | string = published.id, query = "", authorization = `Bearer ${recruiterToken}`) {
    const headers = authorization ? { Authorization: authorization } : {};
    return fetch(`${hiringUrl}/api/recruiter/jobs/${jobId}/applications${query}`, { headers });
}

function viewApplication(id: number | string, authorization = `Bearer ${recruiterToken}`) {
    const headers = authorization ? { Authorization: authorization } : {};
    return fetch(`${hiringUrl}/api/recruiter/applications/${id}`, { headers });
}

function requestCv(id: number | string, download = false, authorization = `Bearer ${recruiterToken}`) {
    const suffix = download ? "/cv/download" : "/cv";
    const headers = authorization ? { Authorization: authorization } : {};
    return fetch(`${hiringUrl}/api/recruiter/applications/${id}${suffix}`, { headers });
}

function patchStatus(id: number | string, body: unknown, authorization = `Bearer ${recruiterToken}`) {
    const headers = new Headers({ "Content-Type": "application/json" });
    if (authorization) headers.set("Authorization", authorization);
    return fetch(`${hiringUrl}/api/recruiter/applications/${id}/status`, {
        method: "PATCH", headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
}

async function createStatusFixture(status: ApplicationStatus, assignedRecruiter: string | null, jobId = published.id) {
    const candidateId = nextStatusCandidateId++;
    const cv = await prisma.cV.create({
        data: { candidateId, filename: "status-fixture.pdf", storageKey: `${randomUUID()}.pdf`, sizeBytes: 120 },
    });
    cvIds.push(cv.id);
    return prisma.application.create({
        data: {
            candidateId, jobId, cvId: cv.id, status,
            recruiterUserId: assignedRecruiter, applicationNote: "Status update fixture",
            recruiterMembershipId: assignedRecruiter ? membershipIds.get(assignedRecruiter) : null,
            recruiterCompanyId: assignedRecruiter ? companyId : null,
            assignmentState: assignedRecruiter ? "ASSIGNED" : "UNASSIGNED",
        },
    });
}

function findFixtureApplication(jobId: number, candidateId: number) {
    return prisma.application.findUniqueOrThrow({
        where: { candidateId_jobId: { candidateId, jobId } },
    });
}

async function storeFixtureCv(t: TestContext, cvId: number, bytes = pdfBytes) {
    const cv = await prisma.cV.findUniqueOrThrow({ where: { id: cvId } });
    const file = join(storageDirectory, cv.storageKey);
    await writeFile(file, bytes, { flag: "wx" });
    t.after(() => unlink(file));
    return cv;
}

function allowJob(jobId: number) {
    respond(200, { id: jobId, companyId });
}

function readFixtureCvs() {
    return prisma.cV.findMany({
        where: { id: { in: cvIds } },
        orderBy: { id: "asc" },
        include: { applications: { orderBy: { id: "asc" } } },
    });
}

function trackApplicationReads(t: TestContext) {
    const original = prisma.$transaction;
    const transaction = t.mock.fn(original);
    prisma.$transaction = transaction;
    t.after(() => { prisma.$transaction = original; });
    return transaction;
}

before(async () => {
    testDirectory = await mkdtemp(join(tmpdir(), "hiring-cv-test-"));
    process.chdir(testDirectory);
    await mkdir(storageDirectory, { recursive: true });
    for (const candidateId of [231, 232]) {
        const cv = await prisma.cV.create({
            data: { candidateId, filename: `candidate-${candidateId}.pdf`, storageKey: `${randomUUID()}.pdf`, sizeBytes: 120 },
        });
        cvIds.push(cv.id);
        await prisma.application.createMany({
            data: [
                {
                    candidateId, cvId: cv.id, jobId: published.id,
                    status: candidateId === 231 ? "UNDER_REVIEW" : "SHORTLISTED",
                    recruiterId: candidateId === 231 ? null : recruiterId,
                    applicationNote: candidateId === 231 ? "I would like to apply." : null,
                    createdAt: new Date(candidateId === 231 ? "2026-12-10T12:00:00Z" : "2026-12-11T12:00:00Z"),
                },
                {
                    candidateId, cvId: cv.id, jobId: candidateId === 231 ? closed.id : otherJob.id,
                    status: candidateId === 231 ? "REJECTED" : "ACCEPTED",
                },
            ],
        });
    }

    upstream = createServer((req, res) => {
        const path = new URL(req.url ?? "/", "http://localhost").pathname;
        const discovery = /^\/internal\/recruiters\/([^/]+)\/company$/.exec(path);
        const membership = /^\/internal\/companies\/(\d+)\/recruiters\/([^/]+)$/.exec(path);
        if (discovery || membership) {
            authorizationRequests.push({ path, authorization: req.headers.authorization });
            const subject = discovery?.[1] ?? membership?.[2];
            if (req.headers.authorization !== `Bearer ${serviceToken}`) {
                res.writeHead(401).end();
            } else if (subject !== recruiterUserId && subject !== otherRecruiterUserId) {
                res.writeHead(404).end();
            } else if (discovery) {
                if (discoveredCompanyId === null) {
                    res.writeHead(404).end();
                } else {
                    res.writeHead(200).end(JSON.stringify({ companyId: discoveredCompanyId }));
                }
            } else if (Number(membership?.[1]) === companyId) {
                res.writeHead(200).end(JSON.stringify({
                    companyId, identityUserId: subject, role: "RECRUITER", canRecruit,
                    membershipId: membershipIds.get(subject), eligibleForAssignmentBackfill: false,
                }));
            } else {
                res.writeHead(404).end();
            }
            return;
        }
        upstreamRequests.push({ path: req.url, authorization: req.headers.authorization });
        upstreamReply(req, res);
    });
    process.env.JOBS_SERVICE_URL = await listen(upstream);
    const { default: app } = await import("../src/app.js");
    hiring = createServer(app);
    hiringUrl = await listen(hiring);
});

beforeEach(() => {
    upstreamRequests.length = 0;
    authorizationRequests.length = 0;
    discoveredCompanyId = companyId;
    canRecruit = true;
    respond(200, defaultPage);
});

after(async () => {
    try {
        await Promise.all([close(hiring), close(upstream)]);
        if (cvIds.length > 0) {
            await prisma.$transaction([
                prisma.application.deleteMany({ where: { cvId: { in: cvIds } } }),
                prisma.cV.deleteMany({ where: { id: { in: cvIds } } }),
            ]);
        }
    } finally {
        process.chdir(originalDirectory);
        await Promise.all([
            prisma.$disconnect(),
            testDirectory ? rm(testDirectory, { recursive: true, force: true }) : undefined,
        ]);
    }
});

test("returns all three job statuses with application counts and leaves Hiring records unchanged", async () => {
    const before = await readFixtureCvs();
    const response = await listJobs();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        jobs: [
            { ...draft, applicationCount: 0 },
            { ...published, applicationCount: 2 },
            { ...closed, applicationCount: 1 },
        ],
        counts: defaultPage.counts,
        pagination: defaultPage.pagination,
    });
    assert.equal(upstreamRequests.length, 1);
    const request = upstreamRequests[0];
    assert.equal(request?.authorization === `Bearer ${serviceToken}`, true);
    assert.equal(request?.path?.split("?")[0], "/internal/companies/4/jobs");
    assert.deepEqual(await readFixtureCvs(), before);
});

test("rejects caller-supplied company and recruiter IDs before resolving membership", async () => {
    assert.equal((await listJobs(`?companyId=${otherCompanyId}`)).status, 400);
    assert.equal((await listJobs("?recruiterId=99")).status, 400);
    assert.equal(authorizationRequests.length, 0);
    assert.equal(upstreamRequests.length, 0);
});

test("rejects an upstream response containing a job from another company", async () => {
    respond(200, { ...defaultPage, jobs: [draft, published, otherJob] });
    const response = await listJobs();
    assert.equal(response.status, 502);
    assert.equal(Object.hasOwn(await response.json(), "jobs"), false);
});

test("valid candidate credentials cannot access recruiter jobs", async () => {
    const candidate = await fetch(`${hiringUrl}/api/cvs`, { headers: candidateHeaders });
    assert.equal(candidate.status, 200);
    assert.equal((await listJobs("", `Bearer ${candidateToken}`)).status, 403);
    const wrongRole = await fetch(`${hiringUrl}/api/cvs`, { headers: { Authorization: `Bearer ${recruiterToken}` } });
    assert.equal(wrongRole.status, 403);
    assert.equal(upstreamRequests.length, 0);
});

test("returns 401 for missing or invalid recruiter credentials", async () => {
    assert.equal((await listJobs("", "")).status, 401);
    assert.equal((await listJobs("", "Bearer wrong")).status, 401);
    assert.equal((await listJobs("", `Bearer ${serviceToken}`)).status, 401);
    assert.equal(upstreamRequests.length, 0);
});

test("denies access when Company & Jobs reports no recruiting permission", async () => {
    canRecruit = false;
    assert.equal((await listJobs()).status, 404);
    assert.equal(upstreamRequests.length, 0);
});

test("denies the jobs list when there is no company membership", async () => {
    discoveredCompanyId = null;
    assert.equal((await listJobs()).status, 404);
    assert.equal(upstreamRequests.length, 0);
});

test("the development recruiter credential cannot access the active recruiter routes", async () => {
    assert.equal((await listJobs("", `Bearer ${legacyRecruiterToken}`)).status, 401);
    assert.equal(upstreamRequests.length, 0);
});

test("forwards search, status and pagination and returns the upstream page in its original order", async () => {
    for (const status of ["active", "closed"] as const) {
        const active = status === "active";
        const page = active ? 2 : 1;
        const job = active ? published : closed;
        const counts = { all: 5, active: 3, closed: 1 };
        const pagination = { page, limit: 1, total: counts[status] };
        respond(200, { jobs: [job], counts, pagination });
        const response = await listJobs(`?search=%20Developer%20&status=${status}&page=${page}&limit=1`);
        assert.equal(response.status, 200);
        const request = upstreamRequests.at(-1);
        assert(request?.path);
        const query = new URL(request.path, "http://localhost").searchParams;
        assert.deepEqual(Object.fromEntries(query), { search: "Developer", status, page: String(page), limit: "1" });
        assert.deepEqual(await response.json(), {
            jobs: [{ ...job, applicationCount: active ? 2 : 1 }],
            counts,
            pagination,
        });
    }
});

test("preserves a legitimate empty upstream page and its full totals", async () => {
    const emptyPage = { ...defaultPage, jobs: [], pagination: { page: 9, limit: 10, total: 3 } };
    respond(200, emptyPage);
    const response = await listJobs("?page=9");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), emptyPage);
});

test("rejects invalid filter and pagination values before calling the upstream", async () => {
    for (const query of [
        "?search=x&search=y", "?search=%00", `?search=${"a".repeat(201)}`,
        "?status=PUBLISHED", "?status=all&status=closed", "?page=0", "?page=1e3",
        "?page=9007199254740992", "?limit=101", "?limit=1&limit=2",
    ]) {
        assert.equal((await listJobs(query)).status, 400, query);
    }
    assert.equal(upstreamRequests.length, 0);
});

test("returns 503 when the internal service credential is missing", async () => {
    delete process.env.COMPANY_JOBS_INTERNAL_TOKEN;
    try {
        assert.equal((await listJobs()).status, 503);
        assert.equal(upstreamRequests.length, 0);
    } finally {
        process.env.COMPANY_JOBS_INTERNAL_TOKEN = serviceToken;
    }
});

test("maps an upstream credential rejection to a gateway error", async () => {
    for (const status of [401, 403]) {
        respond(status, { error: "Upstream credentials rejected" });
        const response = await listJobs();
        assert.equal(response.status, 502);
        assert.deepEqual(await response.json(), { error: "Jobs service rejected the internal credential" });
    }
});

test("returns 404 for an upstream missing company", async () => {
    respond(404, { error: "Company not found" });
    const response = await listJobs();
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "Company not found" });
});

test("returns 503 for upstream downtime or a dropped connection", async () => {
    respond(503, { error: "Internal service unavailable" });
    assert.equal((await listJobs()).status, 503);
    upstreamReply = req => req.socket.destroy();
    assert.equal((await listJobs()).status, 503);
});

test("rejects an upstream redirect without sending the service credential to its destination", async () => {
    upstreamReply = (_req, res) => res.writeHead(302, { Location: "/unexpected" }).end();
    assert.equal((await listJobs()).status, 502);
    assert.equal(upstreamRequests.length, 1);
});

test("returns 504 when the upstream response body times out", { timeout: 8000 }, async () => {
    upstreamReply = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.write("{");
    };
    assert.equal((await listJobs()).status, 504);
});

test("returns 502 for invalid upstream JSON or invalid page data", async () => {
    upstreamReply = (_req, res) => res.end("not JSON");
    assert.equal((await listJobs()).status, 502);
    respond(200, { ...defaultPage, pagination: { page: 2, limit: 10, total: 3 } });
    assert.equal((await listJobs()).status, 502);
    respond(200, { ...defaultPage, counts: { all: 3, active: -1, closed: 1 } });
    assert.equal((await listJobs()).status, 502);
    respond(200, { ...defaultPage, jobs: [draft, published, published] });
    assert.equal((await listJobs()).status, 502);
    respond(200, { ...defaultPage, jobs: [closed], pagination: { page: 9, limit: 10, total: 3 } });
    assert.equal((await listJobs("?page=9")).status, 502);
});

test("lists only the owned job's applicants in newest-first order and leaves records unchanged", async t => {
    const transaction = trackApplicationReads(t);
    const before = await readFixtureCvs();
    const rows = before.flatMap(cv => cv.applications).filter(row => row.jobId === published.id);
    allowJob(published.id);

    const response = await listApplicants();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        jobId: published.id,
        applications: rows.toReversed().map(row => ({
            id: row.id, candidateId: row.candidateId, jobId: row.jobId, status: row.status,
            recruiterId: row.recruiterId, recruiterUserId: row.recruiterUserId, cvId: row.cvId, createdAt: row.createdAt.toISOString(),
        })),
        counts: { all: 2, underReview: 1, shortlisted: 1, interview: 0, accepted: 0, rejected: 0 },
        pagination: { page: 1, limit: 10, total: 2 },
    });
    assert.equal(upstreamRequests.length, 1);
    assert.equal(upstreamRequests[0]?.path, `/internal/companies/${companyId}/jobs/${published.id}`);
    assert.equal(upstreamRequests[0]?.authorization === `Bearer ${serviceToken}`, true);
    assert.equal(transaction.mock.callCount(), 1);
    assert.deepEqual(await readFixtureCvs(), before);
});

test("filters and paginates applicants while keeping counts for the whole job", async () => {
    allowJob(published.id);
    const counts = { all: 2, underReview: 1, shortlisted: 1, interview: 0, accepted: 0, rejected: 0 };
    for (const [query, page, total, candidates] of [
        ["?status=all&limit=1", 1, 2, [232]],
        ["?page=2&limit=1", 2, 2, [231]],
        ["?page=3&limit=1", 3, 2, []],
        ["?status=UNDER_REVIEW&limit=1", 1, 1, [231]],
        ["?status=SHORTLISTED&limit=1", 1, 1, [232]],
        ["?status=INTERVIEW&limit=1", 1, 0, []],
        ["?status=ACCEPTED&limit=1", 1, 0, []],
        ["?status=REJECTED&limit=1", 1, 0, []],
    ] as const) {
        const response = await listApplicants(published.id, query);
        assert.equal(response.status, 200);
        const result = await response.json();
        assert.deepEqual(result.applications.map((row: { candidateId: number }) => row.candidateId), candidates);
        assert.deepEqual(result.counts, counts);
        assert.deepEqual(result.pagination, { page, limit: 1, total });
    }
});

test("an owned draft can return zero applicants and an owned closed job can return applicants", async () => {
    allowJob(draft.id);
    const empty = await listApplicants(draft.id);
    assert.equal(empty.status, 200);
    assert.deepEqual(await empty.json(), {
        jobId: draft.id,
        applications: [],
        counts: { all: 0, underReview: 0, shortlisted: 0, interview: 0, accepted: 0, rejected: 0 },
        pagination: { page: 1, limit: 10, total: 0 },
    });

    allowJob(closed.id);
    const response = await listApplicants(closed.id, "?status=REJECTED");
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.jobId, closed.id);
    assert.equal(result.applications.length, 1);
    assert.equal(result.applications[0].status, "REJECTED");
    assert.deepEqual(result.counts, { all: 1, underReview: 0, shortlisted: 0, interview: 0, accepted: 0, rejected: 1 });
});

test("requires a valid recruiter credential before looking up job ownership", async () => {
    for (const credential of ["", "Bearer wrong"]) {
        const response = await listApplicants(published.id, "", credential);
        assert.equal(response.status, 401);
    }
    assert.equal(upstreamRequests.length, 0);
});

test("rejects invalid job IDs, filters, pagination, and caller-supplied company or recruiter IDs", async () => {
    for (const id of ["0", "-1", "1.5", "job", "2147483648", "%"]) {
        assert.equal((await listApplicants(id)).status, 400, id);
    }
    for (const query of [
        "?status=SUBMITTED", "?status=all&status=INTERVIEW", "?page=0", "?page=1e3",
        "?limit=101", "?limit=1&limit=2", "?companyId=5", "?recruiterId=99",
    ]) {
        assert.equal((await listApplicants(published.id, query)).status, 400, query);
    }
    assert.equal(upstreamRequests.length, 0);
});

test("returns the same 404 for foreign and unknown jobs without querying applications", async t => {
    const transaction = trackApplicationReads(t);
    respond(404, { error: "Job not found" });
    for (const id of [otherJob.id, 2_147_483_647]) {
        const response = await listApplicants(id);
        assert.equal(response.status, 404);
        assert.deepEqual(await response.json(), { error: "Job not found" });
        assert.equal(upstreamRequests.at(-1)?.path, `/internal/companies/${companyId}/jobs/${id}`);
    }
    assert.equal(transaction.mock.callCount(), 0);
});

test("rejects a malformed ownership response or a mismatched job or company without querying applications", async t => {
    const transaction = trackApplicationReads(t);
    for (const job of [null, { id: published.id }, { id: draft.id, companyId }, { id: published.id, companyId: otherCompanyId }]) {
        respond(200, job);
        const response = await listApplicants();
        assert.equal(response.status, 502);
        assert.deepEqual(await response.json(), { error: "Jobs service returned invalid data" });
    }
    upstreamReply = (_req, res) => res.end("not JSON");
    assert.equal((await listApplicants()).status, 502);
    assert.equal(transaction.mock.callCount(), 0);
});

test("fails safely when Company & Jobs is unavailable or the service credential is missing", async t => {
    const transaction = trackApplicationReads(t);
    delete process.env.COMPANY_JOBS_INTERNAL_TOKEN;
    try {
        assert.equal((await listApplicants()).status, 503);
        assert.equal(upstreamRequests.length, 0);
    } finally {
        process.env.COMPANY_JOBS_INTERNAL_TOKEN = serviceToken;
    }

    respond(503, { error: "Internal service unavailable" });
    assert.equal((await listApplicants()).status, 503);
    upstreamReply = req => req.socket.destroy();
    assert.equal((await listApplicants()).status, 503);
    assert.equal(transaction.mock.callCount(), 0);
});

test("a rejected internal credential never exposes application data", async t => {
    const transaction = trackApplicationReads(t);
    const wrongToken = randomUUID();
    process.env.COMPANY_JOBS_INTERNAL_TOKEN = wrongToken;
    respond(401, { error: "Unauthorized" });
    try {
        const response = await listApplicants();
        assert.equal(response.status, 502);
        assert.deepEqual(await response.json(), { error: "Jobs service rejected the internal credential" });
        assert.equal(authorizationRequests[0]?.authorization === `Bearer ${wrongToken}`, true);
        assert.equal(upstreamRequests.length, 0);
        assert.equal(transaction.mock.callCount(), 0);
    } finally {
        process.env.COMPANY_JOBS_INTERNAL_TOKEN = serviceToken;
    }
});

test("times out waiting for job ownership before querying applications", { timeout: 8000 }, async t => {
    const transaction = trackApplicationReads(t);
    upstreamReply = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.write("{");
    };
    const response = await listApplicants();
    assert.equal(response.status, 504);
    assert.deepEqual(await response.json(), { error: "Jobs service request timed out" });
    assert.equal(transaction.mock.callCount(), 0);
});

test("returns an owned application with its note and safe CV metadata without modifying rows", async () => {
    const before = await readFixtureCvs();
    const application = await findFixtureApplication(published.id, 231);
    allowJob(published.id);

    const response = await viewApplication(application.id);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        application: {
            id: application.id, candidateId: 231, jobId: published.id, cvId: application.cvId,
            status: "UNDER_REVIEW", recruiterId: null, recruiterUserId: null, createdAt: "2026-12-10T12:00:00.000Z",
            applicationNote: "I would like to apply.",
        },
        cv: { id: application.cvId, filename: "candidate-231.pdf", sizeBytes: 120 },
    });
    assert.equal(upstreamRequests.length, 1);
    assert.equal(upstreamRequests[0]?.path, `/internal/companies/${companyId}/jobs/${published.id}`);
    assert.equal(upstreamRequests[0]?.authorization === `Bearer ${serviceToken}`, true);
    assert.deepEqual(await readFixtureCvs(), before);
});

test("returns the same 404 for a foreign-company application and an unknown application", async () => {
    const foreign = await findFixtureApplication(otherJob.id, 232);
    const unknown = await viewApplication(2_147_483_647);
    assert.equal(unknown.status, 404);
    assert.deepEqual(await unknown.json(), { error: "Application not found" });
    assert.equal(upstreamRequests.length, 0);

    respond(404, { error: "Job not found" });
    const response = await viewApplication(`${foreign.id}?companyId=${otherCompanyId}&candidateId=232`);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "Application not found" });
    assert.equal(upstreamRequests.length, 1);
    assert.equal(upstreamRequests[0]?.path, `/internal/companies/${companyId}/jobs/${otherJob.id}`);
});

test("rejects invalid application IDs with 400 before asking about job ownership", async () => {
    for (const id of ["0", "-1", "1.5", "application", "2147483648", "%"]) {
        const response = await viewApplication(id);
        assert.equal(response.status, 400, id);
        assert.deepEqual(await response.json(), { error: "Invalid applicationId parameter" });
    }
    assert.equal(upstreamRequests.length, 0);
});

test("requires valid recruiter authentication to view application details", async () => {
    const application = await findFixtureApplication(published.id, 231);
    for (const credential of ["", "Bearer wrong"]) {
        const response = await viewApplication(application.id, credential);
        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), { error: "Unauthorized" });
    }
    assert.equal(upstreamRequests.length, 0);
});

test("returns details for an application to an owned closed job", async () => {
    const application = await findFixtureApplication(closed.id, 231);
    allowJob(closed.id);

    const response = await viewApplication(application.id);
    assert.equal(response.status, 200);
    const details = await response.json();
    assert.equal(details.application.id, application.id);
    assert.equal(details.application.jobId, closed.id);
    assert.equal(details.application.applicationNote, null);
    assert.equal(details.cv.id, application.cvId);
    assert.equal(upstreamRequests[0]?.path, `/internal/companies/${companyId}/jobs/${closed.id}`);
});

test("returns null metadata when no CV matches the application's candidate", async t => {
    const existing = await findFixtureApplication(published.id, 231);
    // The foreign key requires a CV row, but does not enforce its candidate ID.
    const application = await prisma.application.create({
        data: { jobId: published.id, candidateId: 233, cvId: existing.cvId },
    });
    t.after(async () => { await prisma.application.delete({ where: { id: application.id } }); });
    allowJob(published.id);

    const response = await viewApplication(application.id);
    assert.equal(response.status, 200);
    const details = await response.json();
    assert.equal(details.application.id, application.id);
    assert.equal(details.cv, null);
});

test("ownership service downtime and invalid ownership responses expose no application details", async () => {
    const application = await findFixtureApplication(published.id, 231);
    upstreamReply = req => req.socket.destroy();
    const unavailable = await viewApplication(application.id);
    assert.equal(unavailable.status, 503);
    assert.deepEqual(await unavailable.json(), { error: "Jobs service is temporarily unavailable" });

    respond(200, { id: published.id, companyId: otherCompanyId });
    const invalid = await viewApplication(application.id);
    assert.equal(invalid.status, 502);
    assert.deepEqual(await invalid.json(), { error: "Jobs service returned invalid data" });
});

test("streams an owned PDF inline or as an attachment with safe headers and no record changes", async t => {
    const application = await findFixtureApplication(published.id, 231);
    const cv = await storeFixtureCv(t, application.cvId);
    const before = await readFixtureCvs();
    allowJob(published.id);

    for (const download of [false, true]) {
        const response = await requestCv(application.id, download);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("Content-Type"), "application/pdf");
        assert.equal(response.headers.get("Content-Length"), String(pdfBytes.length));
        assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
        assert.match(response.headers.get("Cache-Control") ?? "", /no-store/);
        assert.equal(response.headers.get("Content-Disposition"), `${download ? "attachment" : "inline"}; filename="${cv.filename}"`);
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), pdfBytes);
    }
    assert.deepEqual(upstreamRequests.map(request => request.path), [
        `/internal/companies/${companyId}/jobs/${published.id}`,
        `/internal/companies/${companyId}/jobs/${published.id}`,
    ]);
    assert(upstreamRequests.every(request => request.authorization === `Bearer ${serviceToken}`));
    assert.deepEqual(await readFixtureCvs(), before);
});

test("sanitizes stored filenames in the attachment header", async t => {
    const application = await findFixtureApplication(published.id, 231);
    const cv = await storeFixtureCv(t, application.cvId);
    await prisma.cV.update({ where: { id: cv.id }, data: { filename: 'private/folder/re\rsume\n".doc' } });
    t.after(async () => { await prisma.cV.update({ where: { id: cv.id }, data: { filename: cv.filename } }); });
    allowJob(published.id);

    const response = await requestCv(application.id, true);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Disposition"), 'attachment; filename="re_sume__.doc.pdf"');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), pdfBytes);
});

test("CV routes reject invalid IDs and missing or invalid recruiter credentials", async () => {
    const application = await findFixtureApplication(published.id, 231);
    for (const download of [false, true]) {
        for (const id of ["0", "-1", "1.5", "bad", "2147483648", "%"]) {
            const response = await requestCv(id, download);
            assert.equal(response.status, 400);
            assert.deepEqual(await response.json(), { error: "Invalid applicationId parameter" });
        }
        for (const credential of ["", "Bearer wrong"]) {
            assert.equal((await requestCv(application.id, download, credential)).status, 401);
        }
    }
    assert.equal(upstreamRequests.length, 0);
});

test("CV routes return the same 404 for unknown and foreign-company applications", async t => {
    const foreign = await findFixtureApplication(otherJob.id, 232);
    await storeFixtureCv(t, foreign.cvId);
    respond(404, { error: "Job not found" });
    for (const id of [2_147_483_647, foreign.id]) {
        const response = await requestCv(id, true);
        assert.equal(response.status, 404);
        assert.deepEqual(await response.json(), { error: "Application not found" });
    }
    assert.equal(upstreamRequests.length, 1);
    assert.equal(upstreamRequests[0]?.path, `/internal/companies/${companyId}/jobs/${otherJob.id}`);
});

test("a missing application CV record match cannot serve another candidate's file", async t => {
    const existing = await findFixtureApplication(published.id, 231);
    await storeFixtureCv(t, existing.cvId);
    const application = await prisma.application.create({
        data: { jobId: published.id, candidateId: 234, cvId: existing.cvId },
    });
    t.after(async () => { await prisma.application.delete({ where: { id: application.id } }); });
    allowJob(published.id);

    const response = await requestCv(application.id);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "CV not found" });
});

test("recruiter CV access requires the linked CV to match the application UUID owner", async t => {
    const candidateUserId = randomUUID();
    const cv = await prisma.cV.create({
        data: { candidateUserId, filename: "uuid-owner.pdf", storageKey: `${randomUUID()}.pdf`, sizeBytes: pdfBytes.length },
    });
    cvIds.push(cv.id);
    await storeFixtureCv(t, cv.id);
    const legacy = await findFixtureApplication(published.id, 231);
    await storeFixtureCv(t, legacy.cvId);

    const applications = await prisma.application.createManyAndReturn({
        data: [
            { jobId: published.id, cvId: cv.id, candidateUserId },
            { jobId: published.id, cvId: cv.id, candidateUserId: randomUUID() },
            { jobId: published.id, cvId: cv.id, candidateId: 235 },
            { jobId: published.id, cvId: legacy.cvId, candidateUserId: randomUUID() },
        ],
    });
    t.after(async () => {
        await prisma.application.deleteMany({ where: { id: { in: applications.map(application => application.id) } } });
    });
    const matching = applications.find(application => application.candidateUserId === candidateUserId);
    assert(matching);
    allowJob(published.id);
    const detail = await viewApplication(matching.id);
    assert.equal(detail.status, 200);
    const payload = await detail.json();
    assert.equal(payload.application.candidateId, null);
    assert(!Object.hasOwn(payload.application, "candidateUserId"));
    assert.deepEqual(payload.cv, { id: cv.id, filename: cv.filename, sizeBytes: cv.sizeBytes });
    const file = await requestCv(matching.id, true);
    assert.equal(file.status, 200);
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), pdfBytes);

    for (const application of applications.filter(row => row.id !== matching.id)) {
        const mismatch = await viewApplication(application.id);
        assert.equal(mismatch.status, 200);
        assert.equal((await mismatch.json()).cv, null);
        const response = await requestCv(application.id);
        assert.equal(response.status, 404);
        assert.deepEqual(await response.json(), { error: "CV not found" });
    }
});

test("missing and non-PDF files return a safe 404", async t => {
    const application = await findFixtureApplication(published.id, 231);
    allowJob(published.id);

    const missing = await requestCv(application.id);
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { error: "CV not found" });

    await storeFixtureCv(t, application.cvId, Buffer.from("not a PDF"));
    const invalid = await requestCv(application.id);
    assert.equal(invalid.status, 404);
    assert.deepEqual(await invalid.json(), { error: "CV not found" });
});

test("rejects stored keys containing traversal or absolute paths", async t => {
    const application = await findFixtureApplication(published.id, 231);
    const cv = await prisma.cV.findUniqueOrThrow({ where: { id: application.cvId } });
    const outside = join(process.cwd(), "outside.pdf");
    await writeFile(outside, pdfBytes);
    t.after(() => unlink(outside));
    t.after(async () => { await prisma.cV.update({ where: { id: cv.id }, data: { storageKey: cv.storageKey } }); });
    allowJob(published.id);

    for (const storageKey of ["../../outside.pdf", outside]) {
        await prisma.cV.update({ where: { id: cv.id }, data: { storageKey } });
        const response = await requestCv(application.id);
        assert.equal(response.status, 404);
        assert.deepEqual(await response.json(), { error: "CV not found" });
    }
});

test("rejects CV files linked outside of storage", async t => {
    const application = await findFixtureApplication(published.id, 231);
    const cv = await prisma.cV.findUniqueOrThrow({ where: { id: application.cvId } });
    const outside = join(process.cwd(), "outside.pdf");
    const file = join(storageDirectory, cv.storageKey);
    await writeFile(outside, pdfBytes);
    t.after(() => unlink(outside));
    allowJob(published.id);

    for (const createLink of [symlink, link]) {
        await createLink(outside, file);
        try {
            const response = await requestCv(application.id);
            assert.equal(response.status, 404);
            assert.deepEqual(await response.json(), { error: "CV not found" });
        } finally {
            await unlink(file);
        }
    }
});

test("rejects symlinks replacing either storage directory", async t => {
    const application = await findFixtureApplication(published.id, 231);
    const cv = await prisma.cV.findUniqueOrThrow({ where: { id: application.cvId } });
    const outside = await mkdtemp(join(process.cwd(), "outside-"));
    t.after(() => rm(outside, { recursive: true }));
    allowJob(published.id);

    await mkdir(join(outside, "cvs"));
    await writeFile(join(outside, "cvs", cv.storageKey), pdfBytes);
    await writeFile(join(outside, cv.storageKey), pdfBytes);
    for (const directory of ["uploads", storageDirectory]) {
        const saved = `${directory}.saved`;
        await rename(directory, saved);
        try {
            await symlink(outside, directory);
            const response = await requestCv(application.id);
            assert.equal(response.status, 404);
            assert.deepEqual(await response.json(), { error: "CV not found" });
        } finally {
            await unlink(directory);
            await rename(saved, directory);
        }
    }
});

test("an owned closed job can serve its applicant's CV", async t => {
    const application = await findFixtureApplication(closed.id, 231);
    await storeFixtureCv(t, application.cvId);
    allowJob(closed.id);
    const response = await requestCv(application.id);
    assert.equal(response.status, 200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), pdfBytes);
    assert.equal(upstreamRequests[0]?.path, `/internal/companies/${companyId}/jobs/${closed.id}`);
});

test("a failed ownership check prevents serving an existing CV", async t => {
    const application = await findFixtureApplication(published.id, 231);
    await storeFixtureCv(t, application.cvId);
    upstreamReply = req => req.socket.destroy();
    const response = await requestCv(application.id);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "Jobs service is temporarily unavailable" });
});

test("candidate CV upload still stores a PDF under a generated key", async () => {
    const form = new FormData();
    form.set("file", new Blob([Uint8Array.from(pdfBytes)], { type: "application/pdf" }), "uploaded-cv.pdf");
    const response = await fetch(`${hiringUrl}/api/cvs`, { method: "POST", headers: candidateHeaders, body: form });
    assert.equal(response.status, 201);
    const uploaded = await response.json();
    cvIds.push(uploaded.id);
    assert.equal(uploaded.filename, "uploaded-cv.pdf");
    assert.equal(uploaded.sizeBytes, pdfBytes.length);
    assert.equal(Object.hasOwn(uploaded, "storageKey"), false);

    const cv = await prisma.cV.findUniqueOrThrow({ where: { id: uploaded.id } });
    assert.equal(cv.candidateId, null);
    assert.equal(cv.candidateUserId, candidateUserId);
    assert.match(cv.storageKey, /^[0-9a-f-]{36}\.pdf$/);
    assert.deepEqual(await readFile(join(storageDirectory, cv.storageKey)), pdfBytes);
});

async function readStatusHistory(applicationId: number) {
    return prisma.applicationStatusHistory.findMany({
        where: { applicationId },
        orderBy: { id: "asc" },
        select: { applicationId: true, fromStatus: true, toStatus: true, changedBy: true },
    });
}

test("shortlists an under-review application and stores the authenticated recruiter", async () => {
    allowJob(published.id);
    for (const assignment of [null, recruiterUserId]) {
        const before = await createStatusFixture("UNDER_REVIEW", assignment);
        const response = await patchStatus(before.id, { status: "SHORTLISTED" });
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {
            application: {
                id: before.id, candidateId: before.candidateId, jobId: published.id,
                status: "SHORTLISTED", recruiterId: null, recruiterUserId,
            },
        });
        const after = await prisma.application.findUniqueOrThrow({ where: { id: before.id } });
        assert.deepEqual(after, { ...before, status: "SHORTLISTED", recruiterUserId,
            recruiterMembershipId: membershipIds.get(recruiterUserId), recruiterCompanyId: companyId, updatedAt: after.updatedAt,
            assignmentState: "ASSIGNED", assignmentVersion: before.assignmentVersion + (assignment ? 0 : 1) });
        assert.deepEqual(await readStatusHistory(before.id), [{
            applicationId: before.id, fromStatus: "UNDER_REVIEW", toStatus: "SHORTLISTED", changedBy: String(recruiterUserId),
        }]);
    }
});

test("rejects under-review, shortlisted, and interview applications while preserving assignment", async () => {
    allowJob(published.id);
    for (const [from, assignment] of [
        ["UNDER_REVIEW", null], ["UNDER_REVIEW", recruiterUserId],
        ["SHORTLISTED", recruiterUserId], ["INTERVIEW", recruiterUserId],
    ] as const) {
        const before = await createStatusFixture(from, assignment);
        const response = await patchStatus(before.id, { status: "REJECTED" });
        assert.equal(response.status, 200, from);
        assert.deepEqual(await response.json(), {
            application: {
                id: before.id, candidateId: before.candidateId, jobId: published.id,
                status: "REJECTED", recruiterId: null, recruiterUserId: assignment,
            },
        });
        const after = await prisma.application.findUniqueOrThrow({ where: { id: before.id } });
        assert.deepEqual(after, { ...before, status: "REJECTED", updatedAt: after.updatedAt,
            assignmentState: "CLOSED", assignmentVersion: before.assignmentVersion + 1 });
        assert.deepEqual(await readStatusHistory(before.id), [{
            applicationId: before.id, fromStatus: from, toStatus: "REJECTED", changedBy: String(recruiterUserId),
        }]);
    }
});

test("status actions require recruiter credentials even when candidate authentication is available", async () => {
    const before = await findFixtureApplication(published.id, 231);
    assert.equal((await fetch(`${hiringUrl}/api/cvs`, { headers: candidateHeaders })).status, 200);
    for (const status of ["SHORTLISTED", "INTERVIEW", "ACCEPTED", "REJECTED"]) {
        for (const credential of ["", "Bearer invalid"]) {
            const response = await patchStatus(before.id, { status }, credential);
            assert.equal(response.status, 401);
        }
    }
    assert.equal(upstreamRequests.length, 0);
    assert.deepEqual(await findFixtureApplication(published.id, 231), before);
});

test("rejects malformed status requests before any ownership lookup or write", async () => {
    const before = await findFixtureApplication(published.id, 231);
    for (const id of ["0", "-1", "1.5", "bad", "2147483648", "%"]) {
        assert.equal((await patchStatus(id, { status: "SHORTLISTED" })).status, 400, id);
    }
    for (const body of [
        undefined, null, [], {}, { status: ["REJECTED"] }, { status: "shortlisted" },
        { status: "UNDER_REVIEW" }, { status: "interview" }, { status: "HIRED" },
        { status: "SHORTLISTED", recruiterUserId: otherRecruiterUserId },
        { status: "SHORTLISTED", recruiterId: 99 }, { status: "SHORTLISTED", companyId: otherCompanyId },
        { status: "REJECTED", candidateId: 232 }, { status: "REJECTED", currentStatus: "UNDER_REVIEW" },
    ]) {
        assert.equal((await patchStatus(before.id, body)).status, 400, JSON.stringify(body));
    }
    const malformed = await fetch(`${hiringUrl}/api/recruiter/applications/${before.id}/status`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${recruiterToken}`, "Content-Type": "application/json" },
        body: '{"status":',
    });
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), { error: "Invalid JSON body" });
    assert.equal(upstreamRequests.length, 0);
    assert.deepEqual(await findFixtureApplication(published.id, 231), before);
});

test("status actions return the same 404 for missing and foreign applications", async () => {
    const foreign = await createStatusFixture("SHORTLISTED", recruiterUserId, otherJob.id);
    const unknown = await patchStatus(2_147_483_647, { status: "SHORTLISTED" });
    assert.equal(unknown.status, 404);
    assert.deepEqual(await unknown.json(), { error: "Application not found" });
    assert.equal(upstreamRequests.length, 0);

    respond(404, { error: "Job not found" });
    for (const status of ["REJECTED", "INTERVIEW"]) {
        const response = await patchStatus(foreign.id, { status });
        assert.equal(response.status, 404);
        assert.deepEqual(await response.json(), { error: "Application not found" });
        assert.equal(upstreamRequests.at(-1)?.path, `/internal/companies/${companyId}/jobs/${otherJob.id}`);
    }
    assert.deepEqual(await prisma.application.findUnique({ where: { id: foreign.id } }), foreign);
});

test("another recruiter cannot change an assigned application in the same company", async () => {
    allowJob(published.id);
    for (const from of ["UNDER_REVIEW", "SHORTLISTED", "INTERVIEW"] as const) {
        const before = await createStatusFixture(from, otherRecruiterUserId);
        for (const status of ["SHORTLISTED", "REJECTED"]) {
            const response = await patchStatus(before.id, { status });
            assert.equal(response.status, 409);
            assert.deepEqual(await response.json(), { error: "Application is assigned to another recruiter" });
        }
        assert.deepEqual(await prisma.application.findUnique({ where: { id: before.id } }), before);
    }
});

test("terminal decisions and unsupported transitions remain unchanged", async () => {
    allowJob(published.id);
    for (const [from, assignment, targets] of [
        ["REJECTED", null, ["SHORTLISTED", "INTERVIEW", "ACCEPTED", "REJECTED"]],
        ["ACCEPTED", recruiterUserId, ["SHORTLISTED", "INTERVIEW", "REJECTED"]],
        ["UNDER_REVIEW", recruiterUserId, ["INTERVIEW", "ACCEPTED"]],
        ["SHORTLISTED", recruiterUserId, ["SHORTLISTED", "ACCEPTED"]],
        ["INTERVIEW", recruiterUserId, ["SHORTLISTED"]],
        ["SHORTLISTED", null, ["REJECTED"]],
        ["INTERVIEW", null, ["REJECTED"]],
    ] as const) {
        const before = await createStatusFixture(from, assignment);
        for (const status of targets) {
            const response = await patchStatus(before.id, { status });
            assert.equal(response.status, 409);
            assert.deepEqual(await response.json(), { error: "Application status transition is not allowed" });
        }
        assert.deepEqual(await prisma.application.findUnique({ where: { id: before.id } }), before);
        assert.deepEqual(await readStatusHistory(before.id), []);
    }
});

test("only one recruiter can win two concurrent shortlist requests", { timeout: 8000 }, async () => {
    const before = await createStatusFixture("UNDER_REVIEW", null);
    const otherRecruiter = otherRecruiterUserId;
    const otherToken = await signIdentityToken(otherRecruiter, "RECRUITER");
    let onFirstLookup!: () => void;
    const firstLookup = new Promise<void>(resolve => { onFirstLookup = resolve; });
    const waiting: ServerResponse[] = [];
    upstreamReply = (_req, res) => {
        waiting.push(res);
        if (waiting.length === 1) {
            onFirstLookup();
            return;
        }
        for (const response of waiting) {
            response.writeHead(200, { "Content-Type": "application/json" });
            response.end(JSON.stringify({ id: published.id, companyId }));
        }
    };

    const first = patchStatus(before.id, { status: "SHORTLISTED" });
    // Both requests must read the unassigned row before either can write it.
    await Promise.race([firstLookup, first.then(() => assert.fail("First ownership lookup did not arrive"))]);
    const second = patchStatus(before.id, { status: "SHORTLISTED" }, `Bearer ${otherToken}`);
    const responses = await Promise.all([first, second]);
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
    assert.equal(upstreamRequests.length, 2);
    const winner = responses[0].status === 200 ? recruiterUserId : otherRecruiter;
    for (const response of responses) {
        const body = await response.json();
        if (response.status === 200) assert.equal(body.application.recruiterUserId, winner);
        else assert.deepEqual(body, { error: "Application changed before it could be updated" });
    }
    const after = await prisma.application.findUniqueOrThrow({ where: { id: before.id } });
    assert.deepEqual(after, { ...before, status: "SHORTLISTED", recruiterUserId: winner,
        recruiterMembershipId: membershipIds.get(winner), recruiterCompanyId: companyId, updatedAt: after.updatedAt,
        assignmentState: "ASSIGNED", assignmentVersion: before.assignmentVersion + 1 });
    assert.deepEqual(await readStatusHistory(before.id), [{
        applicationId: before.id, fromStatus: "UNDER_REVIEW", toStatus: "SHORTLISTED", changedBy: String(winner),
    }]);
});

test("a history insertion failure rolls back the shortlist and recruiter assignment", async () => {
    const before = await createStatusFixture("UNDER_REVIEW", null);
    allowJob(published.id);
    // Reject history for this fixture only. The ID comes from the integer database key.
    await prisma.$executeRawUnsafe(`
        ALTER TABLE "ApplicationStatusHistory" ADD CONSTRAINT "test_reject_history"
        CHECK ("applicationId" <> ${before.id})
    `);
    try {
        const response = await patchStatus(before.id, { status: "SHORTLISTED" });
        assert.equal(response.status, 500);
        assert.deepEqual(await prisma.application.findUnique({ where: { id: before.id } }), before);
        assert.deepEqual(await readStatusHistory(before.id), []);
    } finally {
        await prisma.$executeRaw`ALTER TABLE "ApplicationStatusHistory" DROP CONSTRAINT "test_reject_history"`;
    }
});

test("ownership check failures leave the application unchanged", async () => {
    const before = await findFixtureApplication(published.id, 231);
    respond(200, { id: published.id, companyId: otherCompanyId });
    assert.equal((await patchStatus(before.id, { status: "SHORTLISTED" })).status, 502);
    upstreamReply = req => req.socket.destroy();
    assert.equal((await patchStatus(before.id, { status: "REJECTED" })).status, 503);
    assert.deepEqual(await findFixtureApplication(published.id, 231), before);
});

test("the assigned recruiter can advance through interview and acceptance exactly once per status", async () => {
    const before = await createStatusFixture("SHORTLISTED", recruiterUserId);
    allowJob(published.id);

    for (const status of ["INTERVIEW", "ACCEPTED"]) {
        const response = await patchStatus(before.id, { status });
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {
            application: {
                id: before.id, candidateId: before.candidateId, jobId: before.jobId,
                status, recruiterId: null, recruiterUserId,
            },
        });
        const after = await prisma.application.findUniqueOrThrow({ where: { id: before.id } });
        assert.deepEqual(after, { ...before, status, updatedAt: after.updatedAt,
            assignmentState: status === "ACCEPTED" ? "CLOSED" : "ASSIGNED",
            assignmentVersion: before.assignmentVersion + (status === "ACCEPTED" ? 1 : 0) });

        const repeat = await patchStatus(before.id, { status });
        assert.equal(repeat.status, 409);
        assert.deepEqual(await prisma.application.findUnique({ where: { id: before.id } }), after);
    }

    assert.deepEqual(await readStatusHistory(before.id), [
        { applicationId: before.id, fromStatus: "SHORTLISTED", toStatus: "INTERVIEW", changedBy: String(recruiterUserId) },
        { applicationId: before.id, fromStatus: "INTERVIEW", toStatus: "ACCEPTED", changedBy: String(recruiterUserId) },
    ]);
});

test("advancing an application requires the assigned recruiter", async () => {
    allowJob(published.id);
    for (const [from, status] of [["SHORTLISTED", "INTERVIEW"], ["INTERVIEW", "ACCEPTED"]] as const) {
        const assigned = await createStatusFixture(from, otherRecruiterUserId);
        assert.equal((await patchStatus(assigned.id, { status })).status, 403);
        assert.deepEqual(await prisma.application.findUnique({ where: { id: assigned.id } }), assigned);

        const unassigned = await createStatusFixture(from, null);
        assert.equal((await patchStatus(unassigned.id, { status })).status, 409);
        assert.deepEqual(await prisma.application.findUnique({ where: { id: unassigned.id } }), unassigned);
    }
});

test("acceptance and rejection cannot both win concurrent decisions", { timeout: 8000 }, async () => {
    const before = await createStatusFixture("INTERVIEW", recruiterUserId);
    const waiting: ServerResponse[] = [];
    upstreamReply = (_req, res) => {
        waiting.push(res);
        // Both requests read INTERVIEW before either gets permission to write.
        if (waiting.length === 2) {
            for (const response of waiting) {
                response.writeHead(200, { "Content-Type": "application/json" });
                response.end(JSON.stringify({ id: published.id, companyId }));
            }
        }
    };

    const [accept, reject] = await Promise.all([
        patchStatus(before.id, { status: "ACCEPTED" }),
        patchStatus(before.id, { status: "REJECTED" }),
    ]);
    assert.deepEqual([accept.status, reject.status].sort(), [200, 409]);
    const winner = accept.status === 200 ? accept : reject;
    const loser = accept.status === 409 ? accept : reject;
    const status = accept.status === 200 ? "ACCEPTED" : "REJECTED";
    assert.equal((await winner.json()).application.status, status);
    assert.deepEqual(await loser.json(), { error: "Application changed before it could be updated" });
    const after = await prisma.application.findUniqueOrThrow({ where: { id: before.id } });
    assert.deepEqual(after, { ...before, status, updatedAt: after.updatedAt,
        assignmentState: "CLOSED", assignmentVersion: before.assignmentVersion + 1 });
});
