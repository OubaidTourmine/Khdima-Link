import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join as pathJoin } from "node:path";
import { once } from "node:events";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { createRequire } from "node:module";
import { test } from "node:test";
import { io as connectSocket } from "socket.io-client";
import type { Socket } from "socket.io-client";
import type { ChatClientEvents, ChatServerEvents } from "../../src/chat-socket.js";
import { createTestDatabase } from "../helpers/test-database.js";

type ChatClient = Socket<ChatServerEvents, ChatClientEvents>;
const require = createRequire(import.meta.url);

async function listen(server: Server) {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address !== "string");
    return `http://127.0.0.1:${address.port}`;
}

function request(base: string, path: string, bearer?: string, method = "GET", body?: object) {
    const headers = new Headers();
    if (bearer) headers.set("Authorization", `Bearer ${bearer}`);
    if (body) headers.set("Content-Type", "application/json");
    return fetch(base + path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
}

test("real candidate upload and application lead to tracking, shortlist and persisted chat", { timeout: 40_000 }, async t => {
    const identityUrl = process.env.CHAT_INTEGRATION_IDENTITY_DATABASE_URL;
    const jobsUrl = process.env.CHAT_INTEGRATION_JOBS_DATABASE_URL;
    const hiringUrl = process.env.CHAT_INTEGRATION_HIRING_DATABASE_URL;
    const communicationUrl = process.env.DATABASE_URL;
    assert(identityUrl && jobsUrl && hiringUrl && communicationUrl, "Set the four disposable PostgreSQL URLs for the chat integration");
    const urls = [identityUrl, jobsUrl, hiringUrl, communicationUrl].map(value => new URL(value));
    for (const url of urls) assert(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
    assert.equal(new Set(urls.map(url => url.pathname)).size, 4, "Use four different disposable databases");

    const keys = generateKeyPairSync("ed25519");
    const jobsToken = randomBytes(32).toString("base64url");
    const hiringToken = randomBytes(32).toString("base64url");
    const membershipEventsToken = randomBytes(32).toString("base64url");
    const displayNamesToken = randomBytes(32).toString("base64url");
    Object.assign(process.env, {
        NODE_ENV: "test",
        MOCK_AUTH_ENABLED: "false",
        ACCESS_TOKEN_TTL: "15m",
        JWT_PRIVATE_KEY_B64: keys.privateKey.export({ type: "pkcs8", format: "der" }).toString("base64"),
        JWT_PUBLIC_KEY_B64: keys.publicKey.export({ type: "spki", format: "der" }).toString("base64"),
        COMPANY_JOBS_INTERNAL_TOKEN: jobsToken,
        HIRING_INTERNAL_TOKEN: hiringToken,
        HIRING_MEMBERSHIP_EVENTS_TOKEN: membershipEventsToken,
        IDENTITY_DISPLAY_NAMES_TOKEN: displayNamesToken,
    });

    const servers: Server[] = [];
    t.after(async () => {
        await Promise.all(servers.filter(server => server.listening).map(server => new Promise<void>((resolve, reject) => {
            server.close(error => error ? reject(error) : resolve());
        })));
    });

    process.env.DATABASE_URL = identityUrl;
    const { prisma: identityPrisma } = require("../../../identity/src/db/prisma.ts") as typeof import("../../../identity/src/db/prisma.js");
    await identityPrisma.$connect();
    const identityIds: string[] = [];
    t.after(async () => {
        await identityPrisma.user.deleteMany({ where: { id: { in: identityIds } } });
        await identityPrisma.$disconnect();
    });
    const identityServer = createServer(require("../../../identity/src/app.ts").app);
    servers.push(identityServer);
    const identityEndpoint = await listen(identityServer);
    process.env.IDENTITY_SERVICE_URL = identityEndpoint;

    async function register(role: "CANDIDATE" | "RECRUITER") {
        const email = `${randomUUID()}@example.test`;
        const password = randomBytes(24).toString("base64url");
        const firstName = role === "CANDIDATE" ? "Candidate" : "Recruiter";
        const lastName = "Chat";
        const registration = await request(identityEndpoint, "/auth/register", undefined, "POST", {
            email, password, role, firstName, lastName,
        });
        assert.equal(registration.status, 201);
        const { user } = await registration.json();
        identityIds.push(user.id);
        const login = await request(identityEndpoint, "/auth/login", undefined, "POST", { email, password });
        assert.equal(login.status, 200);
        const { accessToken } = await login.json();
        assert.equal(typeof accessToken, "string");
        return { id: user.id as string, token: accessToken as string, firstName, lastName };
    }

    const [candidate, secondCandidate, recruiter, unrelated] = await Promise.all([
        register("CANDIDATE"), register("CANDIDATE"), register("RECRUITER"), register("RECRUITER"),
    ]);

    process.env.DATABASE_URL = jobsUrl;
    const { prisma: jobsPrisma } = await import("../../../company-jobs/src/lib/prisma.js");
    await jobsPrisma.$connect();
    const company = await jobsPrisma.company.create({ data: { name: "Shortlist integration" } });
    t.after(async () => {
        const departures = await jobsPrisma.membershipDeparture.findMany({ where: { companyId: company.id } });
        await jobsPrisma.membershipOutbox.deleteMany({ where: { membershipId: { in: departures.map(row => row.membershipId) } } });
        await jobsPrisma.membershipDeparture.deleteMany({ where: { companyId: company.id } });
        await jobsPrisma.job.deleteMany({ where: { companyId: company.id } });
        await jobsPrisma.company.delete({ where: { id: company.id } });
        await jobsPrisma.$disconnect();
    });
    const job = await jobsPrisma.job.create({ data: {
        companyId: company.id, title: "Integration engineer", description: "Test job", location: "Remote", workMode: "REMOTE",
    } });
    await jobsPrisma.companyMember.createMany({ data: [
        { companyId: company.id, identityUserId: recruiter.id, role: "OWNER" },
        { companyId: company.id, identityUserId: unrelated.id, role: "OWNER" },
    ] });
    const jobsServer = createServer((await import("../../../company-jobs/src/app.js")).default);
    servers.push(jobsServer);
    process.env.JOBS_SERVICE_URL = await listen(jobsServer);

    process.env.DATABASE_URL = hiringUrl;
    const { prisma: hiringPrisma } = await import("../../../hiring/src/lib/prisma.js");
    await hiringPrisma.$connect();
    const originalDirectory = process.cwd();
    const storage = await mkdtemp(pathJoin(tmpdir(), "phase4-uploads-"));
    process.chdir(storage);
    t.after(async () => {
        try {
            await hiringPrisma.application.deleteMany({ where: { candidateUserId: { in: [candidate.id, secondCandidate.id] } } });
            await hiringPrisma.cV.deleteMany({ where: { candidateUserId: { in: [candidate.id, secondCandidate.id] } } });
        } finally {
            await hiringPrisma.$disconnect();
            process.chdir(originalDirectory);
            await rm(storage, { recursive: true, force: true });
        }
    });
    const hiringServer = createServer((await import("../../../hiring/src/app.js")).default);
    servers.push(hiringServer);
    const hiringEndpoint = await listen(hiringServer);
    process.env.HIRING_SERVICE_URL = hiringEndpoint;
    const pdfParts = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] >>",
    ];
    let pdf = "%PDF-1.4\n";
    const offsets = pdfParts.map((content, index) => {
        const offset = pdf.length;
        pdf += `${index + 1} 0 obj\n${content}\nendobj\n`;
        return offset;
    });
    const xref = pdf.length;
    pdf += "xref\n0 4\n0000000000 65535 f \n";
    for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
    pdf += `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const form = new FormData();
    form.set("file", new Blob([pdf], { type: "application/pdf" }), "candidate.pdf");
    form.set("candidateUserId", secondCandidate.id);
    const upload = await fetch(hiringEndpoint + "/api/cvs", {
        method: "POST", headers: { Authorization: `Bearer ${candidate.token}` }, body: form,
    });
    assert.equal(upload.status, 201);
    const { id: cvId } = await upload.json();
    const cv = await hiringPrisma.cV.findUniqueOrThrow({ where: { id: cvId } });
    assert.equal(cv.candidateUserId, candidate.id);
    assert.equal(cv.candidateId, null);
    const otherCvs = await request(hiringEndpoint, "/api/cvs", secondCandidate.token);
    assert.equal(otherCvs.status, 200);
    assert.deepEqual(await otherCvs.json(), []);

    const submit = (token: string, jobId = job.id, extra: object = {}) =>
        request(hiringEndpoint, "/api/applications", token, "POST", { jobId, cvId, ...extra });
    const foreignCv = await submit(secondCandidate.token, job.id, { candidateUserId: candidate.id });
    assert.equal(foreignCv.status, 404);
    await foreignCv.body?.cancel();
    const unpublished = await jobsPrisma.job.create({ data: {
        companyId: company.id, title: "Draft job", description: "Test", location: "Remote", workMode: "REMOTE", status: "DRAFT",
    } });
    const draft = await submit(candidate.token, unpublished.id);
    assert.equal(draft.status, 404);
    await draft.body?.cancel();
    const submitted = await submit(candidate.token, job.id, { candidateUserId: secondCandidate.id });
    assert.equal(submitted.status, 201);
    const { id: applicationId, status } = await submitted.json();
    assert.equal(status, "UNDER_REVIEW");
    const application = await hiringPrisma.application.findUniqueOrThrow({ where: { id: applicationId } });
    assert.equal(application.candidateUserId, candidate.id);
    assert.equal(application.candidateId, null);
    const duplicate = await submit(candidate.token);
    assert.equal(duplicate.status, 409);
    await duplicate.body?.cancel();

    const contextPath = `/internal/applications/${applicationId}/chat-context`;
    const shortlistPath = `/api/recruiter/applications/${applicationId}`;
    const before = await request(hiringEndpoint, contextPath, hiringToken);
    assert.equal(before.status, 200);
    assert.deepEqual(await before.json(), { applicationId, candidateUserId: candidate.id, recruiterUserId: null, status: "UNDER_REVIEW",
        effectiveRecruiterUserId: null, assignmentState: "UNASSIGNED", assignmentVersion: 0, chatHandoffPending: false });
    const internalWithJwt = await request(hiringEndpoint, contextPath, candidate.token);
    assert.equal(internalWithJwt.status, 401);
    await internalWithJwt.body?.cancel();

    process.env.DATABASE_URL = communicationUrl;
    const database = createTestDatabase();
    const communicationPrisma = await database.connect();
    const server = createServer((await import("../../src/app.js")).default);
    const io = (await import("../../src/chat-socket.js")).attachChatSocket(server);
    const sockets: ChatClient[] = [];
    t.after(async () => {
        for (const socket of sockets) socket.disconnect();
        await io.close();
        await database.close();
    });
    const endpoint = await listen(server);

    async function connect(token: string): Promise<ChatClient> {
        const socket: ChatClient = connectSocket(endpoint, { auth: { token }, reconnection: false, forceNew: true, timeout: 5_000 });
        sockets.push(socket);
        await once(socket, "connect");
        return socket;
    }
    const send = (socket: ChatClient, text: string, targetApplicationId = applicationId) =>
        socket.timeout(5_000).emitWithAck("chat:send", { applicationId: targetApplicationId, text, senderId: unrelated.id });
    const join = (socket: ChatClient, targetApplicationId = applicationId) =>
        socket.timeout(5_000).emitWithAck("conversation:join", { applicationId: targetApplicationId });

    const [header, payload, signature] = candidate.token.split(".");
    assert(header && payload && signature);
    const pastPayload = { ...JSON.parse(Buffer.from(payload, "base64url").toString("utf8")), exp: Math.floor(Date.now() / 1000) - 1 };
    const expired = `${header}.${Buffer.from(JSON.stringify(pastPayload)).toString("base64url")}`;
    const expiredToken = `${expired}.${sign(null, Buffer.from(expired), keys.privateKey).toString("base64url")}`;
    const badSignature = `${header}.${payload}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
    for (const token of [hiringToken, expiredToken, badSignature]) {
        const denied = await request(endpoint, "/api/conversations", token);
        assert.equal(denied.status, 401);
        await denied.body?.cancel();
        const probe: ChatClient = connectSocket(endpoint, { auth: { token }, reconnection: false, forceNew: true, timeout: 5_000 });
        sockets.push(probe);
        const [error] = await once(probe, "connect_error");
        assert.equal(error.message, "Authentication failed");
    }

    const [candidateSocket, recruiterSocket, unrelatedSocket] = await Promise.all([
        connect(candidate.token), connect(recruiter.token), connect(unrelated.token),
    ]);
    const locked = { ok: false, error: "Chat access denied" };
    assert.deepEqual(await join(candidateSocket), locked);
    assert.deepEqual(await join(recruiterSocket), locked);
    assert.deepEqual(await send(candidateSocket, "Review pending"), locked);
    assert.equal(await communicationPrisma.conversation.count(), 0);

    const changeStatus = (status: "SHORTLISTED" | "INTERVIEW" | "REJECTED") =>
        request(hiringEndpoint, shortlistPath + "/status", recruiter.token, "PATCH", { status });
    const shortlisted = await changeStatus("SHORTLISTED");
    assert.equal(shortlisted.status, 200, await shortlisted.clone().text());
    assert.equal((await shortlisted.json()).application.recruiterUserId, recruiter.id);
    const tracking = await request(hiringEndpoint, "/api/applications/me", candidate.token);
    assert.equal(tracking.status, 200);
    const tracked = await tracking.json();
    assert.deepEqual(tracked.applications.map(({ id, status }: { id: number; status: string }) => [id, status]),
        [[applicationId, "SHORTLISTED"]]);
    const otherTracking = await request(hiringEndpoint, "/api/applications/me", secondCandidate.token);
    assert.equal(otherTracking.status, 200);
    assert.deepEqual(await otherTracking.json(), { applications: [] });
    assert.deepEqual(await Promise.all([join(candidateSocket), join(recruiterSocket)]), [{ ok: true }, { ok: true }]);
    assert.equal(await communicationPrisma.conversation.count(), 1);
    const conversation = await communicationPrisma.conversation.findUniqueOrThrow({ where: { applicationId } });
    assert.equal(conversation.candidateUserId, candidate.id);
    assert.equal(conversation.recruiterUserId, recruiter.id);

    // The unrelated recruiter has the company permission needed to read the Hiring application.
    const visibleApplication = await request(hiringEndpoint, shortlistPath, unrelated.token);
    assert.equal(visibleApplication.status, 200);
    await visibleApplication.body?.cancel();
    assert.deepEqual(await join(unrelatedSocket), locked);
    assert.deepEqual(await send(unrelatedSocket, "Not assigned"), locked);
    const historyPath = `/api/conversations/${conversation.id}/messages`;
    const unrelatedHistory = await request(endpoint, historyPath, unrelated.token);
    assert.equal(unrelatedHistory.status, 404);
    await unrelatedHistory.body?.cancel();
    const readPath = `/api/conversations/${conversation.id}/read`;
    const unreadPath = "/api/conversations/unread-count";
    assert.equal((await request(endpoint, readPath, unrelated.token, "PATCH", { lastReadMessageId: 1 })).status, 404);
    assert.deepEqual(await (await request(endpoint, unreadPath, unrelated.token)).json(), { unreadConversations: 0 });
    assert.deepEqual(await (await request(endpoint, unreadPath, candidate.token)).json(), { unreadConversations: 0 });

    for (const [url, path, body] of [
        [identityEndpoint, "/internal/users/display-names", { userIds: [candidate.id] }],
        [process.env.JOBS_SERVICE_URL!, "/internal/jobs/summaries", { jobIds: [job.id] }],
        [hiringEndpoint, "/internal/applications/chat-contexts", { applicationIds: [applicationId] }],
    ] as const) {
        const response = await request(url, path, candidate.token, "POST", body);
        assert.equal(response.status, 401);
        await response.body?.cancel();
    }

    let latestId = 0;
    for (const [sender, receiver, senderId, text] of [
        [candidateSocket, recruiterSocket, candidate.id, "Hello from the candidate"],
        [recruiterSocket, candidateSocket, recruiter.id, "Hello from the recruiter"],
    ] as const) {
        const delivered = once(receiver, "chat:message");
        const ack = await send(sender, text);
        assert(ack.ok);
        const [message] = await delivered;
        assert.deepEqual(message, { applicationId, id: ack.id, senderId, text, createdAt: ack.createdAt });
        const saved = await communicationPrisma.message.findUniqueOrThrow({ where: { id: ack.id } });
        latestId = ack.id;
        assert.equal(saved.conversationId, conversation.id);
        assert.equal(saved.senderUserId, senderId);
        assert.equal(saved.senderId, null);
        assert.equal(saved.text, text);
    }

    const interview = await changeStatus("INTERVIEW");
    assert.equal(interview.status, 200);
    await interview.body?.cancel();
    const rejected = await changeStatus("REJECTED");
    assert.equal(rejected.status, 200);
    await rejected.body?.cancel();
    await jobsPrisma.job.update({ where: { id: job.id }, data: { status: "CLOSED" } });

    for (const [user, socket] of [[candidate, candidateSocket], [recruiter, recruiterSocket]] as const) {
        assert.deepEqual(await send(socket, "Sending after rejection"), {
            ok: false, error: "Conversation is read-only", readOnly: true,
        });
        assert.deepEqual(await join(socket), { ok: true });
        const history = await request(endpoint, historyPath, user.token);
        assert.equal(history.status, 200);
        assert.deepEqual((await history.json()).messages.map(({ senderId, text }: { senderId: string; text: string }) => [senderId, text]), [
            [candidate.id, "Hello from the candidate"], [recruiter.id, "Hello from the recruiter"],
        ]);
        const list = await request(endpoint, "/api/conversations", user.token);
        assert.equal(list.status, 200);
        const other = user === candidate ? recruiter : candidate;
        const { conversations } = await list.json();
        assert.equal(conversations.length, 1);
        assert.deepEqual(conversations[0], {
            canSend: false,
            id: conversation.id, applicationId, candidateId: candidate.id, recruiterId: recruiter.id,
            otherParticipant: { firstName: other.firstName, lastName: other.lastName },
            company: { id: company.id, name: company.name },
            job: { id: job.id, title: job.title },
            latestMessage: {
                id: latestId, senderId: recruiter.id, text: "Hello from the recruiter",
                createdAt: conversations[0].latestMessage.createdAt,
            },
            unreadCount: 1,
        });
    }
    const mark = await request(endpoint, readPath, candidate.token, "PATCH", { lastReadMessageId: latestId });
    assert.equal(mark.status, 200);
    assert.deepEqual(await mark.json(), { lastReadMessageId: latestId });
    assert.deepEqual(await (await request(endpoint, unreadPath, candidate.token)).json(), { unreadConversations: 0 });
    assert.deepEqual(await (await request(endpoint, unreadPath, recruiter.token)).json(), { unreadConversations: 1 });
    assert.deepEqual(await join(unrelatedSocket), locked);
    assert.equal(await communicationPrisma.message.count({ where: { conversationId: conversation.id } }), 2);

    const activeJob = await jobsPrisma.job.create({ data: {
        companyId: company.id, title: "Active integration job", description: "Test job", location: "Remote", workMode: "REMOTE",
    } });
    const active = await hiringPrisma.application.create({ data: {
        candidateUserId: candidate.id, jobId: activeJob.id, cvId: application.cvId,
    } });
    const activeShortlist = await request(hiringEndpoint, `/api/recruiter/applications/${active.id}/status`,
        recruiter.token, "PATCH", { status: "SHORTLISTED" });
    assert.equal(activeShortlist.status, 200);
    await activeShortlist.body?.cancel();
    assert.deepEqual(await join(candidateSocket, active.id), { ok: true });
    assert.deepEqual(await join(recruiterSocket, active.id), { ok: true });
    const activeChat = await communicationPrisma.conversation.findUniqueOrThrow({ where: { applicationId: active.id } });
    const activeRead = `/api/conversations/${activeChat.id}/read`;
    const activeHistory = `/api/conversations/${activeChat.id}/messages`;
    const fromCandidate = await send(candidateSocket, "Candidate history", active.id);
    const fromRecruiter = await send(recruiterSocket, "Recruiter history", active.id);
    assert(fromCandidate.ok && fromRecruiter.ok);
    for (const [token, lastReadMessageId] of [[candidate.token, fromRecruiter.id], [recruiter.token, fromCandidate.id]] as const) {
        const cursor = await request(endpoint, activeRead, token, "PATCH", { lastReadMessageId });
        assert.equal(cursor.status, 200);
        await cursor.body?.cancel();
    }
    const savedChat = await communicationPrisma.conversation.findUniqueOrThrow({ where: { id: activeChat.id } });
    const messages = await communicationPrisma.message.findMany({ where: { conversationId: activeChat.id }, orderBy: { id: "asc" } });

    delete process.env.COMPANY_JOBS_INTERNAL_TOKEN;
    try {
        assert.deepEqual(await send(candidateSocket, "Paused during lookup outage", active.id), locked);
        assert.deepEqual(await send(recruiterSocket, "Recruiter lookup unavailable", active.id), locked);
        const denied = await request(endpoint, activeRead, recruiter.token, "PATCH", { lastReadMessageId: fromRecruiter.id });
        assert.equal(denied.status, 404);
        await denied.body?.cancel();
        assert.equal((await request(endpoint, activeHistory, candidate.token)).status, 200);
    } finally {
        process.env.COMPANY_JOBS_INTERNAL_TOKEN = jobsToken;
    }
    assert.deepEqual(await join(recruiterSocket, active.id), { ok: true });

    const removed = await request(process.env.JOBS_SERVICE_URL!, `/api/company-jobs/companies/${company.id}/members/${recruiter.id}`,
        unrelated.token, "DELETE");
    assert.equal(removed.status, 204);
    assert(recruiterSocket.connected);
    const leaked: unknown[] = [];
    recruiterSocket.on("chat:message", message => leaked.push(message));
    assert.deepEqual(await send(candidateSocket, "Paused after departure", active.id), locked);
    assert.deepEqual(await send(recruiterSocket, "No access after departure", active.id), locked);
    assert.deepEqual(await join(recruiterSocket, active.id), locked);
    assert.deepEqual(await (await request(endpoint, "/api/conversations", recruiter.token)).json(), { conversations: [] });
    assert.deepEqual(await (await request(endpoint, unreadPath, recruiter.token)).json(), { unreadConversations: 0 });
    const { conversations } = await (await request(endpoint, "/api/conversations", candidate.token)).json();
    assert.equal(conversations.find((row: { id: number }) => row.id === activeChat.id)?.recruiterId, null);
    const readDenied = await request(endpoint, activeRead, recruiter.token, "PATCH", { lastReadMessageId: fromRecruiter.id });
    assert.equal(readDenied.status, 404);
    await readDenied.body?.cancel();
    assert.equal((await request(endpoint, activeHistory, recruiter.token)).status, 404);
    const history = await request(endpoint, activeHistory, candidate.token);
    assert.equal(history.status, 200);
    assert.deepEqual((await history.json()).messages.map(({ senderId }: { senderId: string }) => senderId), [candidate.id, recruiter.id]);
    assert.deepEqual(await communicationPrisma.message.findMany({ where: { conversationId: activeChat.id }, orderBy: { id: "asc" } }), messages);
    assert.deepEqual(await communicationPrisma.conversation.findUnique({ where: { id: activeChat.id } }), savedChat);
    assert.deepEqual(leaked, []);

    const departure = await jobsPrisma.membershipDeparture.findFirstOrThrow({ where: { companyId: company.id, identityUserId: recruiter.id } });
    const event = await jobsPrisma.membershipOutbox.findUniqueOrThrow({ where: { membershipId: departure.membershipId } });
    try {
        const processed = await request(hiringEndpoint, "/internal/membership-events", membershipEventsToken, "POST", {
            id: event.id, type: event.eventType, payload: event.payload,
        });
        assert.equal(processed.status, 204);
        const reassigned = await request(hiringEndpoint, `/api/recruiter/applications/${active.id}/assignment`,
            unrelated.token, "PATCH", { recruiterUserId: unrelated.id, expectedVersion: 2 });
        assert.equal(reassigned.status, 200, await reassigned.clone().text());
        await reassigned.body?.cancel();
        assert.deepEqual(await join(unrelatedSocket, active.id), locked);
        assert.deepEqual(await send(unrelatedSocket, "Waiting for handoff", active.id), locked);
        assert.deepEqual(await send(candidateSocket, "Still paused after reassignment", active.id), locked);
        assert.deepEqual(await (await request(endpoint, "/api/conversations", unrelated.token)).json(), { conversations: [] });
        assert.equal((await request(endpoint, activeHistory, unrelated.token)).status, 404);
        assert.equal((await request(endpoint, activeRead, unrelated.token, "PATCH", { lastReadMessageId: fromRecruiter.id })).status, 404);
        const preserved = await request(endpoint, activeHistory, candidate.token);
        assert.equal(preserved.status, 200);
        assert.equal((await preserved.json()).messages.length, 2);
        assert.deepEqual(await communicationPrisma.conversation.findUnique({ where: { id: activeChat.id } }), savedChat);
    } finally {
        await hiringPrisma.endedMembership.deleteMany({ where: { membershipId: departure.membershipId } });
    }

    await t.test("company deletion revokes live Hiring and chat access before the outbox is delivered", async () => {
        const [chatJob, openJob] = await jobsPrisma.job.createManyAndReturn({ data: [
            { companyId: company.id, title: "Deletion chat", description: "Job", location: "Remote", workMode: "REMOTE" },
            { companyId: company.id, title: "Deletion applications", description: "Job", location: "Remote", workMode: "REMOTE" },
        ] });
        const submitted = await submit(candidate.token, chatJob.id);
        assert.equal(submitted.status, 201);
        const { id } = await submitted.json();
        const applicationPath = `/api/recruiter/applications/${id}`;
        const shortlisted = await request(hiringEndpoint, applicationPath + "/status",
            unrelated.token, "PATCH", { status: "SHORTLISTED" });
        assert.equal(shortlisted.status, 200);
        await shortlisted.body?.cancel();
        const beforeCv = await request(hiringEndpoint, applicationPath + "/cv", unrelated.token);
        assert.equal(beforeCv.status, 200);
        assert.equal(await beforeCv.text(), pdf);
        const historyRecords = () => hiringPrisma.applicationStatusHistory.findMany({ where: { applicationId: id }, orderBy: { id: "asc" } });
        const statusHistory = await historyRecords();
        assert.equal(statusHistory.length, 1);
        assert.deepEqual(await join(candidateSocket, id), { ok: true });
        assert.deepEqual(await join(unrelatedSocket, id), { ok: true });
        const saved = await send(unrelatedSocket, "Keep this history after deletion", id);
        assert(saved.ok);
        const archived = await communicationPrisma.conversation.findUniqueOrThrow({ where: { applicationId: id } });
        const messagePath = `/api/conversations/${archived.id}/messages`;
        const oldCompanyMembership = await jobsPrisma.companyMember.findUniqueOrThrow({ where: { identityUserId: unrelated.id } });
        const jobsEndpoint = process.env.JOBS_SERVICE_URL!;
        const companyPath = "/api/company-jobs/companies/me";
        const profile = await request(jobsEndpoint, companyPath, unrelated.token);
        assert.equal(profile.status, 200);
        const tag = profile.headers.get("Membership-ETag");
        assert(tag);
        await profile.body?.cancel();
        const deletion = await fetch(jobsEndpoint + companyPath, {
            method: "DELETE", headers: { Authorization: `Bearer ${unrelated.token}`, "If-Match": tag },
        });
        assert.equal(deletion.status, 204);
        const queued = await jobsPrisma.membershipOutbox.findUniqueOrThrow({ where: { membershipId: oldCompanyMembership.membershipId } });
        assert.equal(queued.deliveredAt, null);
        assert.equal(await hiringPrisma.endedMembership.count({ where: { membershipId: queued.membershipId } }), 0);
        assert(unrelatedSocket.connected);

        for (const path of ["/api/recruiter/company", "/api/recruiter/jobs",
            `/api/recruiter/jobs/${chatJob.id}/applications`, applicationPath, applicationPath + "/cv", applicationPath + "/cv/download"]) {
            const denied = await request(hiringEndpoint, path, unrelated.token);
            assert.equal(denied.status, 404, path);
            await denied.body?.cancel();
        }
        const newApplication = await submit(candidate.token, openJob.id);
        assert.equal(newApplication.status, 404);
        assert.deepEqual(await newApplication.json(), { error: "Job not found or not available" });
        assert.equal(await hiringPrisma.application.count({ where: { jobId: openJob.id } }), 0);

        const delivered: unknown[] = [];
        const observe = (message: { applicationId: number }) => { if (message.applicationId === id) delivered.push(message); };
        candidateSocket.on("chat:message", observe);
        unrelatedSocket.on("chat:message", observe);
        assert.deepEqual(await send(candidateSocket, "Candidate after company deletion", id), locked);
        assert.deepEqual(await send(unrelatedSocket, "Recruiter after company deletion", id), locked);
        assert.deepEqual(await join(unrelatedSocket, id), locked);
        assert.deepEqual(delivered, []);
        assert.equal(await communicationPrisma.message.count({ where: { conversationId: archived.id } }), 1);
        const recruiterHistory = await request(endpoint, messagePath, unrelated.token);
        assert.equal(recruiterHistory.status, 404);
        await recruiterHistory.body?.cancel();
        const candidateHistory = await request(endpoint, messagePath, candidate.token);
        assert.equal(candidateHistory.status, 200);
        assert.equal((await candidateHistory.json()).messages[0].id, saved.id);
        const archivedList = await request(endpoint, "/api/conversations", candidate.token);
        const { conversations: rows } = await archivedList.json();
        assert.deepEqual(rows.find((row: { id: number }) => row.id === archived.id).company, { id: company.id, name: company.name });
        const trackingAfter = await request(hiringEndpoint, "/api/applications/me", candidate.token);
        assert.equal(trackingAfter.status, 200);
        const { applications } = await trackingAfter.json();
        assert(applications.some((row: { id: number; status: string }) => row.id === id && row.status === "SHORTLISTED"));
        assert.deepEqual(await hiringPrisma.cV.findUnique({ where: { id: cvId } }), cv);
        assert.deepEqual(await historyRecords(), statusHistory);

        try {
            const processed = await request(hiringEndpoint, "/internal/membership-events", membershipEventsToken, "POST", {
                id: queued.id, type: queued.eventType, payload: queued.payload,
            });
            assert.equal(processed.status, 204);
            const historical = await hiringPrisma.application.findUniqueOrThrow({ where: { id } });
            assert.equal(historical.status, "SHORTLISTED");
            assert.equal(historical.recruiterUserId, null);
            assert.deepEqual(await historyRecords(), statusHistory);
        } finally {
            await hiringPrisma.endedMembership.deleteMany({ where: { membershipId: queued.membershipId } });
        }
    });
});
