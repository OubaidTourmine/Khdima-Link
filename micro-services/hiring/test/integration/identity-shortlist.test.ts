import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

const identityUrl = process.env.IDENTITY_TEST_DATABASE_URL;
const companyUrl = process.env.COMPANY_JOBS_TEST_DATABASE_URL;
const hiringUrl = process.env.HIRING_TEST_DATABASE_URL;
assert(identityUrl && companyUrl && hiringUrl, "Set IDENTITY_TEST_DATABASE_URL, COMPANY_JOBS_TEST_DATABASE_URL and HIRING_TEST_DATABASE_URL to three disposable, migrated databases");
assert.equal(new Set([identityUrl, companyUrl, hiringUrl]).size, 3, "Use separate test databases");

const require = createRequire(import.meta.url);
const keys = generateKeyPairSync("ed25519");
const serviceToken = randomBytes(32).toString("base64url");
const chatToken = randomBytes(32).toString("base64url");
const legacyToken = randomBytes(32).toString("base64url");
const originalDirectory = process.cwd();
let storage: string | undefined;
const listeners: Server[] = [];
const identityIds: string[] = [];
const companyIds: number[] = [];
const cvIds: number[] = [];
type User = { id: string; token: string };
type Job = { id: number; companyId: number };
let identity: typeof import("../../../identity/src/db/prisma.js").prisma;
let jobs: typeof import("../../../company-jobs/src/lib/prisma.js").prisma;
let hiring: typeof import("../../src/lib/prisma.js").prisma;
let identityBase: string;
let jobsBase: string;
let hiringBase: string;
let owner: User;
let peer: User;
let guest: User;
let candidate: User;
let owned: Job;
let second: Job;
let foreign: Job;
const pdf = "%PDF-1.4\n% recruiter integration\n%%EOF\n";

async function listen(app: { listen: (port: number, host: string) => Server }) {
    const server = app.listen(0, "127.0.0.1");
    listeners.push(server);
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    return `http://127.0.0.1:${address.port}`;
}

function request(base: string, path: string, token?: string, method = "GET", body?: object) {
    const headers = new Headers();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    if (body) headers.set("Content-Type", "application/json");
    return fetch(base + path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
}

async function expectStatus(expected: number, ...args: Parameters<typeof request>) {
    const response = await request(...args);
    await response.body?.cancel();
    assert.equal(response.status, expected, `${args[3] ?? "GET"} ${args[1]}`);
}

async function register(role: "RECRUITER" | "CANDIDATE"): Promise<User> {
    const email = `${randomUUID()}@example.test`;
    const password = randomBytes(24).toString("base64url");
    const registration = await request(identityBase, "/auth/register", undefined, "POST", { email, password, role, firstName: "Test", lastName: "Shortlist" });
    assert.equal(registration.status, 201);
    const { user } = await registration.json();
    identityIds.push(user.id);
    const login = await request(identityBase, "/auth/login", undefined, "POST", { email, password });
    assert.equal(login.status, 200);
    const { accessToken } = await login.json();
    assert.equal(typeof accessToken, "string");
    return { id: user.id, token: accessToken };
}

async function companyJob(companyId?: number) {
    if (companyId === undefined) {
        const company = await jobs.company.create({ data: { name: "Phase 2 test " + randomUUID() } });
        companyId = company.id;
        companyIds.push(companyId);
    }
    return jobs.job.create({ data: {
        companyId, title: "Engineer", description: "Test position", location: "Remote", workMode: "REMOTE",
    } });
}

async function applicationFor(job: Job, legacy = false) {
    const candidateOwner = legacy ? { candidateId: 96 } : { candidateUserId: randomUUID() };
    const cv = await hiring.cV.create({ data: {
        ...candidateOwner, filename: "test.pdf", storageKey: randomUUID() + ".pdf", sizeBytes: Buffer.byteLength(pdf),
    } });
    cvIds.push(cv.id);
    await writeFile(join("uploads", "cvs", cv.storageKey), pdf);
    return hiring.application.create({ data: { ...candidateOwner, cvId: cv.id, jobId: job.id } });
}

function changedClaims(token: string, changes: object) {
    const [header, body] = token.split(".");
    assert(header && body);
    const claims = { ...JSON.parse(Buffer.from(body, "base64url").toString("utf8")), ...changes };
    const message = `${header}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}`;
    return `${message}.${sign(null, Buffer.from(message), keys.privateKey).toString("base64url")}`;
}

const jobsPath = "/api/recruiter/jobs";
const applicationPath = (id: number) => `/api/recruiter/applications/${id}`;
const chatPath = (id: number) => `/internal/applications/${id}/chat-context`;
const patch = (id: number, token: string, status: string) => request(hiringBase, applicationPath(id) + "/status", token, "PATCH", { status });

before(async () => {
    Object.assign(process.env, {
        NODE_ENV: "development",
        DATABASE_URL: identityUrl,
        JWT_PUBLIC_KEY_B64: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64"),
        JWT_PRIVATE_KEY_B64: keys.privateKey.export({ format: "der", type: "pkcs8" }).toString("base64"),
        ACCESS_TOKEN_TTL: "15m",
        COMPANY_JOBS_INTERNAL_TOKEN: serviceToken,
        HIRING_INTERNAL_TOKEN: chatToken,
        HIRING_DEV_RECRUITER_TOKEN: legacyToken,
        HIRING_DEV_RECRUITER_AUTH_ENABLED: "true",
        HIRING_DEV_RECRUITER_ID: "20",
        HIRING_DEV_RECRUITER_COMPANY_ID: "1",
    });
    identity = require("../../../identity/src/db/prisma.ts").prisma;
    await identity.$connect();
    identityBase = await listen(require("../../../identity/src/app.ts").app);
    [owner, peer, guest, candidate] = await Promise.all([
        register("RECRUITER"), register("RECRUITER"), register("RECRUITER"), register("CANDIDATE"),
    ]);

    process.env.DATABASE_URL = companyUrl;
    ({ prisma: jobs } = await import("../../../company-jobs/src/lib/prisma.js"));
    await jobs.$connect();
    jobsBase = await listen((await import("../../../company-jobs/src/app.js")).default);
    [owned, foreign] = await Promise.all([companyJob(), companyJob()]);
    second = await companyJob(owned.companyId);
    await jobs.companyMember.createMany({ data: [
        { companyId: owned.companyId, identityUserId: owner.id, role: "OWNER" },
        { companyId: owned.companyId, identityUserId: peer.id, role: "RECRUITER" },
    ] });

    process.env.DATABASE_URL = hiringUrl;
    process.env.JOBS_SERVICE_URL = jobsBase;
    ({ prisma: hiring } = await import("../../src/lib/prisma.js"));
    await hiring.$connect();
    storage = await mkdtemp(join(tmpdir(), "identity-shortlist-cvs-"));
    process.chdir(storage);
    await mkdir("uploads/cvs", { recursive: true });
    hiringBase = await listen((await import("../../src/app.js")).default);
});

after(async () => {
    try {
        for (const server of listeners.reverse()) {
            await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        }
        if (cvIds.length) await hiring.$transaction([
            hiring.application.deleteMany({ where: { cvId: { in: cvIds } } }),
            hiring.cV.deleteMany({ where: { id: { in: cvIds } } }),
        ]);
        if (companyIds.length) await jobs.$transaction([
            jobs.job.deleteMany({ where: { companyId: { in: companyIds } } }),
            jobs.company.deleteMany({ where: { id: { in: companyIds } } }),
        ]);
        if (identityIds.length) await identity.user.deleteMany({ where: { id: { in: identityIds } } });
    } finally {
        process.chdir(originalDirectory);
        await Promise.all([
            identity?.$disconnect(), jobs?.$disconnect(), hiring?.$disconnect(),
            storage ? rm(storage, { recursive: true, force: true }) : undefined,
        ]);
    }
});

test("resolves the company and its jobs for either membership role using the verified Identity UUID", async () => {
    for (const account of [owner, peer]) {
        const response = await request(hiringBase, "/api/recruiter/company", account.token);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { companyId: owned.companyId });
        const list = await request(hiringBase, jobsPath, account.token);
        assert.equal(list.status, 200);
        assert.deepEqual((await list.json()).jobs.map((row: Job) => row.id).sort((a: number, b: number) => a - b), [owned.id, second.id]);
    }
    await expectStatus(400, hiringBase, jobsPath + `?companyId=${foreign.companyId}`, owner.token);
    await expectStatus(404, hiringBase, "/api/recruiter/companies", owner.token);
    await expectStatus(401, jobsBase, `/internal/recruiters/${owner.id}/company`, owner.token);
});

test("recruiters without a company can log in but cannot discover a company or list jobs", async () => {
    for (const path of ["/api/recruiter/company", jobsPath]) {
        const response = await request(hiringBase, path, guest.token);
        assert.equal(response.status, 404);
        assert.deepEqual(await response.json(), { error: "Company membership not found" });
    }
});

test("rejects expired, forged, foreign-issuer, malformed-subject and wrong-role tokens", async () => {
    const [header, body, signature] = owner.token.split(".");
    assert(header && body && signature);
    const forged = `${header}.${body}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
    for (const bearer of [
        undefined, legacyToken, serviceToken, forged,
        changedClaims(owner.token, { exp: Math.floor(Date.now() / 1000) - 1 }),
        changedClaims(owner.token, { iss: "wrong-issuer" }),
        changedClaims(owner.token, { sub: 20 }),
    ]) await expectStatus(401, hiringBase, jobsPath, bearer);
    await expectStatus(403, hiringBase, jobsPath, candidate.token);
});

test("job and CV access follows company membership without caller-supplied scope", async () => {
    const ownApplication = await applicationFor(second);
    const otherApplication = await applicationFor(foreign);
    const list = await request(hiringBase, jobsPath + `/${second.id}/applications`, owner.token);
    assert.equal(list.status, 200);
    assert.equal((await list.json()).applications[0]?.id, ownApplication.id);
    await expectStatus(200, hiringBase, applicationPath(ownApplication.id), owner.token);
    for (const suffix of ["/cv", "/cv/download"]) {
        const cv = await request(hiringBase, applicationPath(ownApplication.id) + suffix, owner.token);
        assert.equal(cv.status, 200);
        assert.equal(await cv.text(), pdf);
    }
    await expectStatus(404, hiringBase, jobsPath + `/${foreign.id}/applications`, owner.token);
    for (const suffix of ["", "/cv", "/cv/download"]) {
        await expectStatus(404, hiringBase, applicationPath(otherApplication.id) + suffix, owner.token);
        await expectStatus(404, hiringBase, applicationPath(ownApplication.id) + suffix, guest.token);
    }
    await expectStatus(404, hiringBase, applicationPath(otherApplication.id) + `?companyId=${owned.companyId}`, owner.token);
    const rejected = await patch(otherApplication.id, owner.token, "SHORTLISTED");
    assert.equal(rejected.status, 404);
    assert.equal((await hiring.application.findUniqueOrThrow({ where: { id: otherApplication.id } })).status, "UNDER_REVIEW");
});

test("shortlists as the verified recruiter UUID and preserves previous history", async () => {
    const application = await applicationFor(owned, true);
    const prior = await hiring.applicationStatusHistory.create({ data: {
        applicationId: application.id, fromStatus: null, toStatus: "UNDER_REVIEW", changedBy: "17",
    } });
    const path = applicationPath(application.id) + "/status";
    await expectStatus(400, hiringBase, path, owner.token, "PATCH", { status: "SHORTLISTED", recruiterUserId: peer.id });
    await expectStatus(409, hiringBase, path, owner.token, "PATCH", { status: "ACCEPTED" });
    const shortlisted = await patch(application.id, owner.token, "SHORTLISTED");
    assert.equal(shortlisted.status, 200);
    assert.equal((await shortlisted.json()).application.recruiterUserId, owner.id);
    const stored = await hiring.application.findUniqueOrThrow({ where: { id: application.id } });
    assert.equal(stored.recruiterId, null);
    assert.equal(stored.recruiterUserId, owner.id);
    await expectStatus(403, hiringBase, path, peer.token, "PATCH", { status: "INTERVIEW" });
    for (const target of ["INTERVIEW", "ACCEPTED"]) {
        await expectStatus(200, hiringBase, path, owner.token, "PATCH", { status: target });
    }
    const history = await hiring.applicationStatusHistory.findMany({ where: { applicationId: application.id }, orderBy: { id: "asc" } });
    assert.deepEqual(history[0], prior);
    assert.deepEqual(history.slice(1).map(row => [row.fromStatus, row.toStatus, row.changedBy]), [
        ["UNDER_REVIEW", "SHORTLISTED", owner.id], ["SHORTLISTED", "INTERVIEW", owner.id], ["INTERVIEW", "ACCEPTED", owner.id],
    ]);
    await expectStatus(501, hiringBase, chatPath(application.id), chatToken);
});

test("keeps legacy assignments and their chat context without mapping them to a UUID", async () => {
    const application = await applicationFor(second, true);
    await hiring.application.update({ where: { id: application.id }, data: { status: "SHORTLISTED", recruiterId: 20 } });
    await expectStatus(403, hiringBase, applicationPath(application.id) + "/status", owner.token, "PATCH", { status: "INTERVIEW" });
    const response = await request(hiringBase, chatPath(application.id), chatToken);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { applicationId: application.id, candidateId: 96, recruiterId: 20, status: "SHORTLISTED" });
    assert.equal(await hiring.applicationStatusHistory.count({ where: { applicationId: application.id } }), 0);
});

test("one of two concurrent real recruiters can shortlist and write history", async () => {
    const application = await applicationFor(owned);
    const responses = await Promise.all([owner, peer].map(user => patch(application.id, user.token, "SHORTLISTED")));
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
    for (const response of responses) await response.body?.cancel();
    const winner = responses[0]?.status === 200 ? owner.id : peer.id;
    const stored = await hiring.application.findUniqueOrThrow({ where: { id: application.id } });
    assert.equal(stored.recruiterUserId, winner);
    assert.equal(stored.recruiterId, null);
    const history = await hiring.applicationStatusHistory.findMany({ where: { applicationId: application.id } });
    assert.deepEqual(history.map(row => [row.toStatus, row.changedBy]), [["SHORTLISTED", winner]]);
});

test("membership removal denies Hiring access while preserving the existing assignment and chat context", async () => {
    const application = await applicationFor(owned);
    const path = applicationPath(application.id);
    await expectStatus(200, hiringBase, path + "/status", peer.token, "PATCH", { status: "SHORTLISTED" });
    try {
        await expectStatus(204, jobsBase, `/api/company-jobs/companies/${owned.companyId}/members/${peer.id}`, owner.token, "DELETE");
        await expectStatus(404, hiringBase, path, peer.token);
        await expectStatus(404, hiringBase, path + "/cv", peer.token);
        await expectStatus(404, hiringBase, jobsPath, peer.token);
        await expectStatus(404, hiringBase, "/api/recruiter/company", peer.token);
        await expectStatus(404, hiringBase, path + "/status", peer.token, "PATCH", { status: "INTERVIEW" });
        const context = await request(hiringBase, chatPath(application.id), chatToken);
        assert.equal(context.status, 200);
        assert.deepEqual(await context.json(), {
            applicationId: application.id, candidateUserId: application.candidateUserId,
            recruiterUserId: peer.id, status: "SHORTLISTED",
        });
    } finally {
        await jobs.companyMember.upsert({
            where: { companyId_identityUserId: { companyId: owned.companyId, identityUserId: peer.id } },
            create: { companyId: owned.companyId, identityUserId: peer.id, role: "RECRUITER" },
            update: {},
        });
    }
});
