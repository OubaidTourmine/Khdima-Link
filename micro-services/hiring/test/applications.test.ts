import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import { once } from "node:events";
import { after, test } from "node:test";
import type { TestContext } from "node:test";
import { Prisma } from "../src/generated/prisma/client.js";
import { ApplicationStatus } from "../src/generated/prisma/enums.js";

const testDatabaseUrl = process.env.HIRING_TEST_DATABASE_URL;
assert(testDatabaseUrl, "Set HIRING_TEST_DATABASE_URL to a disposable, migrated Hiring database");
assert(decodeURIComponent(new URL(testDatabaseUrl).pathname).toLowerCase().includes("test"), "Refusing to run Hiring tests: database name must contain 'test'");
process.env.DATABASE_URL = testDatabaseUrl;
process.env.JOBS_SERVICE_URL = "http://company-jobs.test";
process.env.NODE_ENV = "development";
const internalToken = randomUUID();
const recruiterToken = randomUUID();
const jobsToken = randomUUID();
process.env.HIRING_INTERNAL_TOKEN = internalToken;
process.env.HIRING_DEV_RECRUITER_TOKEN = recruiterToken;
process.env.COMPANY_JOBS_INTERNAL_TOKEN = jobsToken;

const candidateUserId = randomUUID();
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
process.env.JWT_PUBLIC_KEY_B64 = publicKey.export({ format: "der", type: "spki" }).toString("base64");
const candidateBearer = "Bearer " + await new SignJWT({ role: "CANDIDATE" })
    .setProtectedHeader({ alg: "EdDSA", typ: "JWT" }).setIssuer("hireflow-identity")
    .setSubject(candidateUserId).setJti(randomUUID()).setIssuedAt().setExpirationTime("15m")
    .sign(privateKey);

const { prisma } = await import("../src/lib/prisma.js");
const repository = await import("../src/modules/applications/application-repository.js");
const { default: app } = await import("../src/app.js");

after(() => prisma.$disconnect());

async function startTestServer(t: TestContext) {
    const server = app.listen(0, "127.0.0.1");
    t.after(() => new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
    }));
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    return `http://127.0.0.1:${address.port}`;
}

function requestChatContext(baseUrl: string, id: number | string, authorization = `Bearer ${internalToken}`, query = "") {
    const headers = authorization ? { Authorization: authorization } : {};
    return fetch(`${baseUrl}/internal/applications/${id}/chat-context${query}`, { headers });
}

async function createTestCv(t: TestContext, owner: number | string) {
    const cv = await prisma.cV.create({
        data: {
            ...(typeof owner === "number" ? { candidateId: owner } : { candidateUserId: owner }),
            filename: "test-cv.pdf",
            storageKey: `test-cv-${randomUUID()}`,
            sizeBytes: 123,
        },
    });

    t.after(async () => {
        await prisma.$transaction([
            prisma.application.deleteMany({ where: { cvId: cv.id } }),
            prisma.cV.delete({ where: { id: cv.id } }),
        ]);
    });
    return cv.id;
}

test("counts every application status for the requested jobs without modifying rows", async t => {
    const firstCvId = await createTestCv(t, 31);
    const secondCvId = await createTestCv(t, 32);
    await prisma.application.createMany({
        data: [
            { candidateId: 31, cvId: firstCvId, jobId: 101, status: "UNDER_REVIEW" },
            { candidateId: 32, cvId: secondCvId, jobId: 101, status: "REJECTED" },
            { candidateId: 31, cvId: firstCvId, jobId: 102, status: "SHORTLISTED" },
            { candidateId: 31, cvId: firstCvId, jobId: 104, status: "ACCEPTED" },
        ],
    });

    const fixtureRows = {
        where: { cvId: { in: [firstCvId, secondCvId] } },
        orderBy: { id: "asc" as const },
    };
    const before = await prisma.application.findMany(fixtureRows);
    const counts = await repository.countApplicationsByJobIds([101, 102, 103]);

    assert.deepEqual(counts.sort((a, b) => a.jobId - b.jobId), [
        { jobId: 101, _count: { _all: 2 } },
        { jobId: 102, _count: { _all: 1 } },
    ]);
    assert.deepEqual(await prisma.application.findMany(fixtureRows), before);
});

test("returns no groups for an empty job list", async () => {
    assert.deepEqual(await repository.countApplicationsByJobIds([]), []);
});

test("pages one job's applications newest first and preserves its full status counts", async t => {
    const jobId = 106;
    const otherJobId = 107;
    const newerDate = new Date("2026-12-11T12:00:00Z");
    const olderDate = new Date("2026-12-10T12:00:00Z");
    const statuses = Object.values(ApplicationStatus).filter(status => status !== "SUBMITTED");
    const newerIds: number[] = [];

    for (const [index, status] of statuses.entries()) {
        const candidateId = 200 + index;
        const cvId = await createTestCv(t, candidateId);
        const application = await prisma.application.create({
            data: { jobId, candidateId, cvId, status, createdAt: newerDate },
        });
        newerIds.push(application.id);
    }

    const candidateId = 220;
    const cvId = await createTestCv(t, candidateId);
    const older = await prisma.application.create({
        data: { jobId, candidateId, cvId, recruiterId: 31, createdAt: olderDate },
    });
    await prisma.application.create({ data: { jobId: otherJobId, candidateId, cvId } });

    const readRows = () => prisma.application.findMany({
        where: { jobId: { in: [jobId, otherJobId] } },
        orderBy: { id: "asc" },
    });
    const before = await readRows();
    const orderedIds = [...newerIds.toReversed(), older.id];
    const firstPage = await repository.findJobApplications(jobId, 1, 3);
    const secondPage = await repository.findJobApplications(jobId, 2, 3);
    assert.deepEqual(firstPage.applications.map(row => row.id), orderedIds.slice(0, 3));
    assert.deepEqual(secondPage.applications.map(row => row.id), orderedIds.slice(3));
    assert.equal(firstPage.total, 6);
    assert.equal(secondPage.total, 6);
    const expectedCounts = {
        UNDER_REVIEW: 2, SHORTLISTED: 1, INTERVIEW: 1, ACCEPTED: 1, REJECTED: 1,
    };
    for (const page of [firstPage, secondPage]) {
        assert.deepEqual(Object.fromEntries(page.statusCounts.map(group => [group.status, group._count._all])), expectedCounts);
    }

    for (const status of statuses) {
        const filtered = await repository.findJobApplications(jobId, 1, 10, status);
        assert.equal(filtered.total, status === ApplicationStatus.UNDER_REVIEW ? 2 : 1);
        assert.equal(filtered.applications.length, filtered.total);
        assert(filtered.applications.every(row => row.status === status && row.jobId === jobId));
        assert.deepEqual(Object.fromEntries(filtered.statusCounts.map(group => [group.status, group._count._all])), expectedCounts);
    }

    assert.deepEqual(secondPage.applications.at(-1), {
        id: older.id, candidateId, jobId, status: ApplicationStatus.UNDER_REVIEW,
        recruiterId: 31, recruiterUserId: null, cvId, createdAt: olderDate,
    });
    const distantPage = await repository.findJobApplications(jobId, Number.MAX_SAFE_INTEGER, 100);
    assert.deepEqual(distantPage.applications, []);
    assert.equal(distantPage.total, 6);
    assert.deepEqual(await readRows(), before);
});

test("returns an empty list and zero matching applications for a job with no applications", async () => {
    assert.deepEqual(await repository.findJobApplications(108, 1, 10), {
        applications: [], total: 0, statusCounts: [],
    });
});

test("candidate submission still saves an UNDER_REVIEW application without a recruiter", async t => {
    const jobId = 105;
    const cvId = await createTestCv(t, candidateUserId);
    const applicationNote = "a".repeat(2000);

    const request = globalThis.fetch;
    t.mock.method(globalThis, "fetch", async (url: string) => {
        assert.equal(url, `http://company-jobs.test/api/company-jobs/jobs/${jobId}`);
        return Response.json({ id: jobId });
    });

    const baseUrl = await startTestServer(t);

    const response = await request(`${baseUrl}/api/applications`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: candidateBearer },
        body: JSON.stringify({ jobId, cvId, applicationNote }),
    });
    const application = await response.json();
    assert.equal(response.status, 201, JSON.stringify(application));
    assert.equal(application.status, "UNDER_REVIEW");

    const stored = await prisma.application.findUniqueOrThrow({ where: { id: application.id } });
    assert.equal(stored.candidateId, null);
    assert.equal(stored.candidateUserId, candidateUserId);
    assert.equal(stored.jobId, jobId);
    assert.equal(stored.cvId, cvId);
    assert.equal(stored.applicationNote, applicationNote);
    assert.equal(stored.status, "UNDER_REVIEW");
    assert.equal(stored.recruiterId, null);
});

test("candidate routes reject identity headers without a JWT even in development", async t => {
    const baseUrl = await startTestServer(t);
    const headers = { "x-user-id": candidateUserId, "x-user-role": "CANDIDATE" };
    const responses = await Promise.all([
        fetch(`${baseUrl}/api/applications`, { method: "POST", headers }),
        fetch(`${baseUrl}/api/applications/me`, { headers }),
        fetch(`${baseUrl}/api/cvs`, { method: "POST", headers }),
        fetch(`${baseUrl}/api/cvs`, { headers }),
    ]);
    for (const response of responses) {
        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), { error: "Unauthorized" });
    }
});

test("a real candidate cannot use a legacy CV or a CV owned by another UUID", async t => {
    const baseUrl = await startTestServer(t);
    for (const owner of [10, randomUUID()]) {
        const cvId = await createTestCv(t, owner);
        const cvBefore = await prisma.cV.findUniqueOrThrow({ where: { id: cvId } });
        const response = await fetch(`${baseUrl}/api/applications`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: candidateBearer },
            body: JSON.stringify({ jobId: 105, cvId }),
        });
        assert.equal(response.status, 404);
        assert.equal(await prisma.application.count({ where: { cvId } }), 0);
        assert.deepEqual(await prisma.cV.findUnique({ where: { id: cvId } }), cvBefore);
    }
});

test("chat context returns only the four requested fields from PostgreSQL for every application status", async t => {
    const baseUrl = await startTestServer(t);
    const candidateId = 51;
    const cvId = await createTestCv(t, candidateId);
    const applications = await prisma.application.createManyAndReturn({
        data: Object.values(ApplicationStatus).map((status, index) => ({
            candidateId, cvId, jobId: 701 + index, status,
            recruiterId: status === ApplicationStatus.UNDER_REVIEW ? null : 52,
            applicationNote: "Private application note",
        })),
    });
    const fetch = globalThis.fetch;
    t.mock.method(globalThis, "fetch", async (url: string, options?: RequestInit) => {
        if (url !== "http://company-jobs.test/internal/jobs/summaries") return fetch(url, options);
        assert.equal(options?.method, "POST");
        assert.equal(new Headers(options.headers).get("Authorization"), `Bearer ${jobsToken}`);
        const { jobIds, activeCompaniesOnly } = JSON.parse(String(options.body));
        assert.equal(activeCompaniesOnly, true);
        return Response.json({ jobs: jobIds.map((id: number) => ({ id })) });
    });

    for (const application of applications) {
        const response = await requestChatContext(baseUrl, application.id, undefined, "?candidateId=99&recruiterId=98");
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("Cache-Control"), "no-store");
        assert.deepEqual(await response.json(), {
            applicationId: application.id, candidateId, recruiterId: application.recruiterId,
            status: application.status,
        });
    }
    assert.deepEqual(await prisma.application.findMany({ where: { cvId }, orderBy: { id: "asc" } }),
        applications.sort((a, b) => a.id - b.id));

    const pending = applications.find(application => application.status === ApplicationStatus.UNDER_REVIEW);
    assert(pending);
    await prisma.application.update({ where: { id: pending.id }, data: { status: "SHORTLISTED", recruiterId: 52 } });
    const current = await requestChatContext(baseUrl, pending.id);
    assert.equal(current.status, 200);
    assert.deepEqual(await current.json(), {
        applicationId: pending.id, candidateId, recruiterId: 52, status: "SHORTLISTED",
    });
});

test("chat context requires a valid internal Bearer credential", async t => {
    const baseUrl = await startTestServer(t);
    const cvId = await createTestCv(t, 53);
    const application = await prisma.application.create({ data: { candidateId: 53, cvId, jobId: 701 } });
    for (const credential of ["", "Bearer incorrect", `Basic ${internalToken}`, `Bearer ${recruiterToken}`]) {
        const response = await requestChatContext(baseUrl, application.id, credential);
        assert.equal(response.status, 401);
        assert.equal(response.headers.get("WWW-Authenticate"), "Bearer");
        assert.deepEqual(await response.json(), { error: "Unauthorized" });
    }
});

test("chat context reports UUID participants and denies mixed identities", async t => {
    const baseUrl = await startTestServer(t);
    const candidateUserId = randomUUID();
    const cvId = await createTestCv(t, candidateUserId);
    const application = await prisma.application.create({ data: { candidateUserId, cvId, jobId: 701 } });

    const unauthorized = await requestChatContext(baseUrl, application.id, "");
    assert.equal(unauthorized.status, 401);
    const response = await requestChatContext(baseUrl, application.id, undefined, "?candidateId=10");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await response.json(), {
        applicationId: application.id, candidateUserId, recruiterUserId: null, status: "UNDER_REVIEW",
        effectiveRecruiterUserId: null, assignmentState: "UNASSIGNED", assignmentVersion: 0, chatHandoffPending: false,
    });
    assert.deepEqual(await prisma.application.findUnique({ where: { id: application.id } }), application);

    const mixed = await prisma.application.update({ where: { id: application.id }, data: { recruiterId: 20 } });
    const unsupported = await requestChatContext(baseUrl, application.id);
    assert.equal(unsupported.status, 501);
    assert.deepEqual(await unsupported.json(), { error: "Chat context for mixed participant identities is unsupported" });
    assert.deepEqual(await prisma.application.findUnique({ where: { id: application.id } }), mixed);
});

test("candidate owner constraints reject invalid owners and duplicate applications", async t => {
    const jobId = 702;
    const candidateId = 55;
    const candidateUserId = randomUUID();
    const otherCandidateUserId = randomUUID();
    const cvIds = await Promise.all([
        createTestCv(t, candidateId), createTestCv(t, candidateUserId), createTestCv(t, otherCandidateUserId),
    ]);
    const [legacyCvId, uuidCvId, otherUuidCvId] = cvIds;
    assert(legacyCvId && uuidCvId && otherUuidCvId);
    const legacy = { candidateId, cvId: legacyCvId, jobId };
    const uuid = { candidateUserId, cvId: uuidCvId, jobId };
    const anotherUuid = { candidateUserId: otherCandidateUserId, cvId: otherUuidCvId, jobId };
    const legacyApplication = await prisma.application.create({ data: legacy });
    const uuidApplication = await prisma.application.create({ data: uuid });
    const otherUuidApplication = await prisma.application.create({ data: anotherUuid });
    assert.equal(uuidApplication.candidateId, null);
    assert.equal(uuidApplication.candidateUserId, candidateUserId);
    assert.equal(otherUuidApplication.candidateUserId, otherCandidateUserId);
    const cvBefore = await prisma.cV.findUniqueOrThrow({ where: { id: uuidCvId } });
    assert.equal(cvBefore.candidateId, null);
    assert.equal(cvBefore.candidateUserId, candidateUserId);

    await assert.rejects(prisma.application.create({ data: legacy }), { code: "P2002" });
    await assert.rejects(prisma.application.create({ data: uuid }), { code: "P2002" });

    const ownerCheck = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2010" && error.meta?.code === "23514";
    await assert.rejects(prisma.$executeRaw`
        UPDATE "Application" SET "candidateId" = ${candidateId} WHERE "id" = ${uuidApplication.id}
    `, ownerCheck);
    await assert.rejects(prisma.$executeRaw`
        UPDATE "Application" SET "candidateUserId" = NULL WHERE "id" = ${uuidApplication.id}
    `, ownerCheck);
    await assert.rejects(prisma.$executeRaw`
        UPDATE "CV" SET "candidateId" = ${candidateId} WHERE "id" = ${uuidCvId}
    `, ownerCheck);
    await assert.rejects(prisma.$executeRaw`
        UPDATE "CV" SET "candidateUserId" = NULL WHERE "id" = ${uuidCvId}
    `, ownerCheck);

    assert.deepEqual(await prisma.application.findMany({
        where: { cvId: { in: cvIds } }, orderBy: { id: "asc" },
    }), [legacyApplication, uuidApplication, otherUuidApplication]);
    assert.deepEqual(await prisma.cV.findUnique({ where: { id: uuidCvId } }), cvBefore);
});

test("chat context fails closed with a missing or blank server token", async t => {
    const baseUrl = await startTestServer(t);
    try {
        delete process.env.HIRING_INTERNAL_TOKEN;
        const missing = await requestChatContext(baseUrl, 1);
        assert.equal(missing.status, 503);
        assert.deepEqual(await missing.json(), { error: "Internal service unavailable" });

        process.env.HIRING_INTERNAL_TOKEN = "  ";
        assert.equal((await requestChatContext(baseUrl, 1)).status, 503);
    } finally {
        process.env.HIRING_INTERNAL_TOKEN = internalToken;
    }
});

test("chat context rejects the recruiter token even if it was reused in server configuration", async t => {
    const baseUrl = await startTestServer(t);
    process.env.HIRING_INTERNAL_TOKEN = recruiterToken;
    try {
        assert.equal((await requestChatContext(baseUrl, 1, `Bearer ${recruiterToken}`)).status, 401);
    } finally {
        process.env.HIRING_INTERNAL_TOKEN = internalToken;
    }
});

test("chat context rejects invalid application IDs and returns 404 for unknown applications", async t => {
    const baseUrl = await startTestServer(t);
    for (const id of ["0", "-1", "1.5", "application", "2147483648", "%"]) {
        const response = await requestChatContext(baseUrl, id);
        assert.equal(response.status, 400, id);
        assert.deepEqual(await response.json(), { error: "Invalid applicationId parameter" });
    }
    const response = await requestChatContext(baseUrl, 2_147_483_647);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "Application not found" });
});
