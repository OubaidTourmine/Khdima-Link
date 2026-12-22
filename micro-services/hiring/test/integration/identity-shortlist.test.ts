import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { promisify } from "node:util";

const identityUrl = process.env.IDENTITY_TEST_DATABASE_URL;
const companyUrl = process.env.COMPANY_JOBS_TEST_DATABASE_URL;
const hiringUrl = process.env.HIRING_TEST_DATABASE_URL;
assert(identityUrl && companyUrl && hiringUrl, "Set IDENTITY_TEST_DATABASE_URL, COMPANY_JOBS_TEST_DATABASE_URL and HIRING_TEST_DATABASE_URL to three disposable, migrated databases");
for (const [name, value] of [["IDENTITY_TEST_DATABASE_URL", identityUrl], ["COMPANY_JOBS_TEST_DATABASE_URL", companyUrl], ["HIRING_TEST_DATABASE_URL", hiringUrl]] as const) {
    assert(decodeURIComponent(new URL(value).pathname).toLowerCase().includes("test"), `Refusing to run integration tests: ${name} database name must contain 'test'`);
}
assert.equal(new Set([identityUrl, companyUrl, hiringUrl]).size, 3, "Use separate test databases");

const require = createRequire(import.meta.url);
const keys = generateKeyPairSync("ed25519");
const serviceToken = randomBytes(32).toString("base64url");
const chatToken = randomBytes(32).toString("base64url");
const eventToken = randomBytes(32).toString("base64url");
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
let beforeJobsResponse: ((path: string) => Promise<void>) | undefined;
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
        HIRING_MEMBERSHIP_EVENTS_TOKEN: eventToken,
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
    process.env.JOBS_SERVICE_URL = await listen(createServer(async (req, res) => {
        try {
            const path = req.url ?? "/";
            const headers = new Headers();
            if (req.headers.authorization) headers.set("Authorization", req.headers.authorization);
            const chunks: Buffer[] = [];
            for await (const chunk of req) chunks.push(chunk);
            if (req.headers["content-type"]) headers.set("Content-Type", req.headers["content-type"]);
            const upstream = await fetch(jobsBase + path, {
                method: req.method, headers, ...(chunks.length ? { body: new Uint8Array(Buffer.concat(chunks)) } : {}),
            });
            const content = await upstream.text();
            await beforeJobsResponse?.(path);
            res.writeHead(upstream.status, { "Content-Type": "application/json" }).end(content);
        } catch {
            res.writeHead(503).end();
        }
    }));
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
        if (companyIds.length) {
            const departures = await jobs.membershipDeparture.findMany({ where: { companyId: { in: companyIds } } });
            await hiring.endedMembership.deleteMany({ where: { membershipId: { in: departures.map(row => row.membershipId) } } });
            await jobs.$transaction([
                jobs.membershipOutbox.deleteMany({ where: { membershipId: { in: departures.map(row => row.membershipId) } } }),
                jobs.membershipDeparture.deleteMany({ where: { companyId: { in: companyIds } } }),
                jobs.job.deleteMany({ where: { companyId: { in: companyIds } } }),
                jobs.company.deleteMany({ where: { id: { in: companyIds } } }),
            ]);
        }
        if (identityIds.length) await identity.user.deleteMany({ where: { id: { in: identityIds } } });
    } finally {
        process.chdir(originalDirectory);
        await Promise.all([
            identity?.$disconnect(), jobs?.$disconnect(), hiring?.$disconnect(),
            storage ? rm(storage, { recursive: true, force: true }) : undefined,
        ]);
    }
});

const queuePath = "/api/recruiter/applications/unassigned";
const eventsPath = "/internal/membership-events";
const assign = (id: number, actor: User, target: User, expectedVersion: number) =>
    request(hiringBase, applicationPath(id) + "/assignment", actor.token, "PATCH", { recruiterUserId: target.id, expectedVersion });

async function companyWithAssignee() {
    const job = await companyJob();
    const [lead, otherOwner, member] = await Promise.all([register("RECRUITER"), register("RECRUITER"), register("RECRUITER")]);
    await jobs.companyMember.createMany({ data: [
        { companyId: job.companyId, identityUserId: lead.id, role: "OWNER" },
        { companyId: job.companyId, identityUserId: otherOwner.id, role: "OWNER" },
        { companyId: job.companyId, identityUserId: member.id, role: "RECRUITER" },
    ] });
    return { job, lead, otherOwner, member };
}

async function endMembership(companyId: number, owner: User, target: User) {
    const { membershipId } = await jobs.companyMember.findUniqueOrThrow({ where: { identityUserId: target.id } });
    await expectStatus(204, jobsBase, `/api/company-jobs/companies/${companyId}/members/${target.id}`, owner.token, "DELETE");
    return jobs.membershipOutbox.findUniqueOrThrow({ where: { membershipId } });
}

function eventBody(event: Awaited<ReturnType<typeof endMembership>>) {
    return { id: event.id, type: event.eventType, payload: event.payload };
}

function deliverDirect(event: Awaited<ReturnType<typeof endMembership>>, token = eventToken) {
    return request(hiringBase, eventsPath, token, "POST", eventBody(event));
}

test("outbox leases coordinate workers and a lost acknowledgement redelivers without duplicating audit history", async () => {
    const { job, lead, member } = await companyWithAssignee();
    const application = await applicationFor(job);
    await expectStatus(200, hiringBase, applicationPath(application.id) + "/status", member.token, "PATCH", { status: "SHORTLISTED" });
    const event = await endMembership(job.companyId, lead, member);
    const { deliverNextMembershipEvent } = await import("../../../company-jobs/src/modules/memberships/outbox-worker.js");
    const earlier = await jobs.membershipDeparture.findMany({ where: { companyId: { in: companyIds } } });
    await jobs.membershipOutbox.updateMany({
        where: { id: { not: event.id }, membershipId: { in: earlier.map(row => row.membershipId) }, deliveredAt: null },
        data: { nextAttemptAt: new Date(Date.now() + 600_000) },
    });

    let mode: "outage" | "lost" | "healthy" = "outage";
    let signalAccepted!: () => void;
    let dropConnection!: () => void;
    const accepted = new Promise<void>(resolve => { signalAccepted = resolve; });
    const drop = new Promise<void>(resolve => { dropConnection = resolve; });
    const proxy = await listen(createServer(async (req, res) => {
        if (mode === "outage") {
            res.writeHead(503).end();
            return;
        }
        let body = "";
        for await (const chunk of req) body += chunk;
        const response = await fetch(hiringBase + eventsPath, {
            method: "POST", headers: { Authorization: req.headers.authorization ?? "", "Content-Type": "application/json" }, body,
        });
        if (mode === "lost") {
            signalAccepted();
            await drop;
            res.destroy();
        } else {
            res.writeHead(response.status).end();
        }
        await response.body?.cancel();
    }));
    const destination = { url: new URL(eventsPath, proxy), token: eventToken };
    const read = () => jobs.membershipOutbox.findUniqueOrThrow({ where: { id: event.id } });
    const due = () => jobs.membershipOutbox.update({ where: { id: event.id }, data: { nextAttemptAt: new Date(0) } });
    await jobs.$transaction(async db => {
        await db.$queryRaw`SELECT id FROM "MembershipOutbox" WHERE id = ${event.id}::uuid FOR UPDATE`;
        assert.equal(await deliverNextMembershipEvent(destination), false);
    });

    assert.equal(await deliverNextMembershipEvent(destination), true);
    const failed = await read();
    assert.equal(failed.attemptCount, 1);
    assert.equal(failed.lastError, "Hiring returned HTTP 503");
    assert.equal(failed.deliveredAt, null);
    assert.equal(await hiring.endedMembership.count({ where: { eventId: event.id } }), 0);
    await due();
    await jobs.membershipOutbox.update({ where: { id: event.id }, data: {
        claimToken: randomUUID(), leaseUntil: new Date(Date.now() + 30_000),
    } });
    assert.equal(await deliverNextMembershipEvent(destination), false);
    await jobs.membershipOutbox.update({ where: { id: event.id }, data: { leaseUntil: new Date(0) } });

    mode = "lost";
    const processing = deliverNextMembershipEvent(destination);
    try {
        await Promise.race([accepted, processing.then(() => assert.fail("Expected an accepted request with a lost acknowledgement"))]);
        assert.equal(await deliverNextMembershipEvent(destination), false);
        assert.equal(await hiring.endedMembership.count({ where: { eventId: event.id } }), 1);
    } finally {
        dropConnection();
        await processing;
    }
    assert.equal((await read()).deliveredAt, null);
    await due();
    mode = "healthy";
    await promisify(execFile)(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
        import { startMembershipOutbox } from "./src/modules/memberships/outbox-worker.ts";
        import { prisma } from "./src/lib/prisma.ts";
        import { setTimeout as delay } from "node:timers/promises";
        const stop = startMembershipOutbox();
        try {
            const deadline = Date.now() + 4000;
            while (Date.now() < deadline && !(await prisma.membershipOutbox.findUnique({
                where: { id: process.env.TEST_EVENT_ID },
            }))?.deliveredAt) await delay(25);
            if (!(await prisma.membershipOutbox.findUnique({ where: { id: process.env.TEST_EVENT_ID } }))?.deliveredAt) {
                throw new Error("Restarted worker did not deliver the event");
            }
        } finally {
            await stop();
            await prisma.$disconnect();
        }
    `], {
        cwd: join(originalDirectory, "../company-jobs"),
        env: {
            ...process.env, DATABASE_URL: companyUrl, MEMBERSHIP_OUTBOX_ENABLED: "true",
            HIRING_SERVICE_URL: proxy, HIRING_MEMBERSHIP_EVENTS_TOKEN: eventToken, TEST_EVENT_ID: event.id,
        },
    });
    const delivered = await read();
    assert(delivered.deliveredAt);
    assert.equal(delivered.attemptCount, 3);
    assert.equal(delivered.lastError, null);
    assert.equal(await hiring.applicationAssignmentHistory.count({
        where: { applicationId: application.id, action: "MEMBERSHIP_ENDED" },
    }), 1);

    const unauthorized = await deliverDirect(event, chatToken);
    assert.equal(unauthorized.status, 401);
    await unauthorized.body?.cancel();
    const payload = event.payload as Record<string, unknown>;
    await expectStatus(409, hiringBase, eventsPath, eventToken, "POST", {
        ...eventBody(event), payload: { ...payload, companyId: job.companyId + 1 },
    });
    await expectStatus(409, hiringBase, eventsPath, eventToken, "POST", { ...eventBody(event), id: randomUUID() });
});

test("owners can reassign a queued application once, including to themselves, without enabling replacement chat", async () => {
    const { job, lead, otherOwner, member } = await companyWithAssignee();
    const application = await applicationFor(job);
    const neverAssigned = await applicationFor(job);
    await expectStatus(200, hiringBase, applicationPath(application.id) + "/status", member.token, "PATCH", { status: "SHORTLISTED" });
    const history = await hiring.applicationStatusHistory.findMany({ where: { applicationId: application.id } });
    const original = await endMembership(job.companyId, lead, member);
    await expectStatus(204, hiringBase, eventsPath, eventToken, "POST", eventBody(original));
    await jobs.companyMember.create({ data: { companyId: job.companyId, identityUserId: member.id, role: "RECRUITER" } });

    const queue = await request(hiringBase, queuePath + `?jobId=${job.id}&status=SHORTLISTED&limit=1`, lead.token);
    assert.equal(queue.status, 200);
    const { applications, pagination } = await queue.json();
    assert.equal(pagination.total, 1);
    assert.deepEqual(applications.map((row: { id: number }) => row.id), [application.id]);
    const expectedVersion = applications[0].assignmentVersion;
    assert.equal(expectedVersion, 2);
    await expectStatus(403, hiringBase, queuePath, member.token);
    await expectStatus(403, hiringBase, applicationPath(application.id) + "/assignment", member.token, "PATCH", { recruiterUserId: member.id, expectedVersion });
    await expectStatus(404, hiringBase, applicationPath(application.id) + "/assignment", owner.token, "PATCH", { recruiterUserId: owner.id, expectedVersion });
    assert.equal((await assign(application.id, lead, owner, expectedVersion)).status, 409);
    assert.equal((await assign(neverAssigned.id, lead, lead, 0)).status, 409);
    await expectStatus(400, hiringBase, applicationPath(application.id) + "/assignment", lead.token, "PATCH", { recruiterUserId: lead.id, expectedVersion: "2" });
    const concurrent = await Promise.all([assign(application.id, lead, lead, expectedVersion), assign(application.id, otherOwner, lead, expectedVersion)]);
    assert.deepEqual(concurrent.map(response => response.status).sort(), [200, 409]);
    const assigned = (await concurrent.find(response => response.status === 200)!.json()).application;
    assert.deepEqual(assigned, { id: application.id, recruiterUserId: lead.id, status: "SHORTLISTED", assignmentState: "ASSIGNED", assignmentVersion: 3 });
    const context = await request(hiringBase, chatPath(application.id), chatToken);
    const body = await context.json();
    assert.equal(body.recruiterUserId, null);
    assert.equal(body.effectiveRecruiterUserId, lead.id);
    assert.equal(body.assignmentVersion, 3);
    assert.equal(body.chatHandoffPending, true);
    await expectStatus(204, hiringBase, eventsPath, eventToken, "POST", eventBody(original));
    assert.equal((await hiring.application.findUniqueOrThrow({ where: { id: application.id } })).recruiterUserId, lead.id);

    const replacementDeparture = await endMembership(job.companyId, otherOwner, lead);
    await expectStatus(204, hiringBase, eventsPath, eventToken, "POST", eventBody(replacementDeparture));
    const stored = await hiring.application.findUniqueOrThrow({ where: { id: application.id } });
    assert.equal(stored.assignmentState, "AWAITING_REASSIGNMENT");
    assert.equal(stored.assignmentVersion, 4);
    assert.equal(stored.recruiterCompanyId, job.companyId);
    assert.equal(stored.recruiterUserId, null);
    const audit = await hiring.applicationAssignmentHistory.findMany({ where: { applicationId: application.id }, orderBy: { version: "asc" } });
    assert.deepEqual(audit.map(change => [change.action, change.version, change.previousRecruiterId, change.newRecruiterId]), [
        ["SHORTLISTED", 1, null, member.id], ["MEMBERSHIP_ENDED", 2, member.id, null],
        ["REASSIGNED", 3, null, lead.id], ["MEMBERSHIP_ENDED", 4, lead.id, null],
    ]);
    assert.deepEqual(await hiring.applicationStatusHistory.findMany({ where: { applicationId: application.id } }), history);
});

test("an ended-instance receipt wins against an assignment using an older live response", async () => {
    const { job, lead, otherOwner, member } = await companyWithAssignee();
    const application = await applicationFor(job);
    await expectStatus(200, hiringBase, applicationPath(application.id) + "/status", member.token, "PATCH", { status: "SHORTLISTED" });
    const event = await endMembership(job.companyId, lead, member);
    await expectStatus(204, hiringBase, eventsPath, eventToken, "POST", eventBody(event));
    let raced = false;
    beforeJobsResponse = async path => {
        if (path !== `/internal/companies/${job.companyId}/recruiters/${otherOwner.id}`) return;
        beforeJobsResponse = undefined;
        const departure = await endMembership(job.companyId, lead, otherOwner);
        await expectStatus(204, hiringBase, eventsPath, eventToken, "POST", eventBody(departure));
        assert.equal(await hiring.endedMembership.count({ where: { membershipId: departure.membershipId } }), 1);
        raced = true;
    };
    try {
        const rejected = await assign(application.id, lead, otherOwner, 2);
        assert.equal(rejected.status, 409);
        assert.deepEqual(await rejected.json(), { error: "A membership has ended" });
        assert.equal(raced, true);
        assert.equal(await hiring.applicationAssignmentHistory.count({ where: { applicationId: application.id } }), 2);
    } finally {
        beforeJobsResponse = undefined;
    }
});

test("reassignment rechecks the owner after a concurrent demotion during the replacement lookup", async () => {
    const { job, lead, otherOwner, member } = await companyWithAssignee();
    const application = await applicationFor(job);
    await expectStatus(200, hiringBase, applicationPath(application.id) + "/status", member.token, "PATCH", { status: "SHORTLISTED" });
    const event = await endMembership(job.companyId, lead, member);
    await expectStatus(204, hiringBase, eventsPath, eventToken, "POST", eventBody(event));
    beforeJobsResponse = async path => {
        if (path !== `/internal/companies/${job.companyId}/recruiters/${otherOwner.id}`) return;
        beforeJobsResponse = undefined;
        await expectStatus(200, jobsBase, `/api/company-jobs/companies/${job.companyId}/members/${lead.id}`,
            otherOwner.token, "PATCH", { role: "RECRUITER" });
    };
    try {
        await expectStatus(403, hiringBase, applicationPath(application.id) + "/assignment", lead.token,
            "PATCH", { recruiterUserId: otherOwner.id, expectedVersion: 2 });
        assert.equal((await hiring.application.findUniqueOrThrow({ where: { id: application.id } })).assignmentVersion, 2);
    } finally {
        beforeJobsResponse = undefined;
    }
});

test("terminal applications retain eligible chat and event processing rolls back on an audit failure", async () => {
    const { job, lead, member } = await companyWithAssignee();
    const accepted = await applicationFor(job);
    const rejected = await applicationFor(job);
    for (const [application, statuses] of [[accepted, ["SHORTLISTED", "INTERVIEW", "ACCEPTED"]], [rejected, ["SHORTLISTED", "REJECTED"]]] as const) {
        for (const status of statuses) {
            await expectStatus(200, hiringBase, applicationPath(application.id) + "/status", member.token, "PATCH", { status });
        }
        const context = await request(hiringBase, chatPath(application.id), chatToken);
        const body = await context.json();
        assert.equal(body.assignmentState, "CLOSED");
        assert.equal(body.recruiterUserId, member.id);
        assert.equal(body.chatHandoffPending, false);
    }
    const event = await endMembership(job.companyId, lead, member);
    await hiring.$executeRaw`
        ALTER TABLE "ApplicationAssignmentHistory" ADD CONSTRAINT test_reject_ended_audit CHECK (action <> 'MEMBERSHIP_ENDED') NOT VALID
    `;
    try {
        await expectStatus(500, hiringBase, eventsPath, eventToken, "POST", eventBody(event));
        assert.equal(await hiring.endedMembership.count({ where: { eventId: event.id } }), 0);
        assert.equal(await hiring.application.count({ where: { recruiterMembershipId: event.membershipId } }), 2);
    } finally {
        await hiring.$executeRaw`ALTER TABLE "ApplicationAssignmentHistory" DROP CONSTRAINT test_reject_ended_audit`;
    }
    await expectStatus(204, hiringBase, eventsPath, eventToken, "POST", eventBody(event));
    for (const [id, status] of [[accepted.id, "ACCEPTED"], [rejected.id, "REJECTED"]] as const) {
        const application = await hiring.application.findUniqueOrThrow({ where: { id } });
        assert.equal(application.status, status);
        assert.equal(application.assignmentState, "CLOSED");
        assert.equal(application.recruiterMembershipId, null);
        assert.equal((await assign(id, lead, lead, application.assignmentVersion)).status, 409);
    }
    const queue = await request(hiringBase, queuePath, lead.token);
    assert.deepEqual((await queue.json()).applications, []);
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

test("a recruiter can resolve the company immediately after creating it in Company & Jobs", async () => {
    const creator = await register("RECRUITER");
    const created = await request(jobsBase, "/api/company-jobs/companies", creator.token, "POST", {
        name: "New hiring company",
        description: "Company creation integration",
        industry: "Information Technology",
        companySize: "11-50",
        country: "Morocco",
        city: "Rabat",
    });
    assert.equal(created.status, 201);
    const { company, membership } = await created.json();
    companyIds.push(company.id);
    assert.deepEqual(membership, { companyId: company.id, identityUserId: creator.id, role: "OWNER" });

    const resolved = await request(hiringBase, "/api/recruiter/company", creator.token);
    assert.equal(resolved.status, 200);
    assert.deepEqual(await resolved.json(), { companyId: company.id });
    await expectStatus(200, hiringBase, jobsPath, creator.token);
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

test("legacy chat contexts retain candidate history while suppressing the recruiter of a deleted company", async () => {
    const job = await companyJob();
    const application = await applicationFor(job, true);
    await hiring.application.update({ where: { id: application.id }, data: { status: "SHORTLISTED", recruiterId: 20 } });
    await jobs.company.update({ where: { id: job.companyId }, data: { deletedAt: new Date() } });
    const expected = { applicationId: application.id, candidateId: 96, recruiterId: null, status: "SHORTLISTED" };
    const context = await request(hiringBase, chatPath(application.id), chatToken);
    assert.equal(context.status, 200);
    assert.deepEqual(await context.json(), expected);
    const batch = await request(hiringBase, "/internal/applications/chat-contexts", chatToken, "POST", {
        applicationIds: [application.id],
    });
    assert.equal(batch.status, 200);
    assert.deepEqual(await batch.json(), { contexts: [{ ...expected, jobId: job.id }] });
    assert.equal((await hiring.application.findUniqueOrThrow({ where: { id: application.id } })).recruiterId, 20);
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

test("removal revokes Hiring and chat access and rejoining leaves the old assignment inactive", async () => {
    const application = await applicationFor(owned);
    const path = applicationPath(application.id);
    await expectStatus(200, hiringBase, path + "/status", peer.token, "PATCH", { status: "SHORTLISTED" });
    const assigned = await hiring.application.findUniqueOrThrow({ where: { id: application.id } });
    const history = await hiring.applicationStatusHistory.findMany({ where: { applicationId: application.id } });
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
            recruiterUserId: null, status: "SHORTLISTED",
            effectiveRecruiterUserId: null, assignmentState: "ASSIGNED", assignmentVersion: 1, chatHandoffPending: false,
        });
    } finally {
        await jobs.companyMember.upsert({
            where: { companyId_identityUserId: { companyId: owned.companyId, identityUserId: peer.id } },
            create: { companyId: owned.companyId, identityUserId: peer.id, role: "RECRUITER" },
            update: {},
        });
    }
    const current = await jobs.companyMember.findUniqueOrThrow({ where: { identityUserId: peer.id } });
    assert.notEqual(current.membershipId, assigned.recruiterMembershipId);
    await expectStatus(409, hiringBase, path + "/status", peer.token, "PATCH", { status: "INTERVIEW" });
    const context = await request(hiringBase, chatPath(application.id), chatToken);
    assert.equal((await context.json()).recruiterUserId, null);
    assert.deepEqual(await hiring.application.findUnique({ where: { id: application.id } }), assigned);
    assert.deepEqual(await hiring.applicationStatusHistory.findMany({ where: { applicationId: application.id } }), history);
});

test("cutover binds baseline instances once and cannot bind a replacement during a departure race", async () => {
    const oldGuest = await jobs.companyMember.create({ data: {
        companyId: owned.companyId, identityUserId: guest.id, role: "RECRUITER", joinedAt: null,
    } });
    const baseline = await jobs.companyMember.update({
        where: { identityUserId: peer.id }, data: { joinedAt: null },
    });
    const fixtures = await Promise.all([applicationFor(owned), applicationFor(owned), applicationFor(foreign)]);
    for (const [index, application] of fixtures.entries()) {
        await hiring.application.update({ where: { id: application.id }, data: {
            status: "SHORTLISTED", recruiterUserId: index === 1 ? guest.id : peer.id,
        } });
    }
    let raced = false;
    const proxy = await listen(createServer(async (req, res) => {
        try {
            const upstream = await fetch(jobsBase + req.url, { headers: { Authorization: `Bearer ${serviceToken}` } });
            const body = await upstream.text();
            if (!raced && req.url === `/internal/companies/${owned.companyId}/recruiters/${guest.id}`) {
                raced = true;
                assert.equal(JSON.parse(body).membershipId, oldGuest.membershipId);
                await expectStatus(204, jobsBase, `/api/company-jobs/companies/${owned.companyId}/members/${guest.id}`, owner.token, "DELETE");
                await jobs.companyMember.create({ data: { companyId: owned.companyId, identityUserId: guest.id, role: "RECRUITER" } });
            }
            res.writeHead(upstream.status, { "Content-Type": "application/json" }).end(body);
        } catch {
            res.writeHead(500).end();
        }
    }));
    const run = () => promisify(execFile)(process.execPath, ["--import", "tsx", "scripts/backfill-assignment-memberships.ts"], {
        cwd: originalDirectory, env: { ...process.env, JOBS_SERVICE_URL: proxy, DATABASE_URL: hiringUrl },
    });
    try {
        const first = await run();
        assert.match(first.stdout, /Bound 2, unresolved 1/);
        assert.equal(raced, true);
        const stored = await Promise.all(fixtures.map(({ id }) => hiring.application.findUniqueOrThrow({ where: { id } })));
        assert.deepEqual(stored.map(row => row.recruiterMembershipId), [baseline.membershipId, oldGuest.membershipId, null]);
        for (const [index, row] of stored.entries()) {
            const context = await request(hiringBase, chatPath(row.id), chatToken);
            assert.equal((await context.json()).recruiterUserId, index === 0 ? peer.id : null);
            assert.equal(row.status, "SHORTLISTED");
        }
        assert.match((await run()).stdout, /already completed/);
    } finally {
        await hiring.assignmentBindingCutover.deleteMany({ where: { id: 1 } });
    }
});
