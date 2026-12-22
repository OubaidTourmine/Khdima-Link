import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { after, afterEach, before, beforeEach, test } from "node:test";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import { createHiringStub } from "./helpers/hiring-stub.js";
import { createTestDatabase } from "./helpers/test-database.js";

const database = createTestDatabase();
const hiring = createHiringStub();
const originalNodeEnv = process.env.NODE_ENV;
const originalMockAuthEnabled = process.env.MOCK_AUTH_ENABLED;
let prisma: PrismaClient;
let server: Server | undefined;
let endpoint: string;

before(async () => {
    await hiring.start();
    prisma = await database.connect();
    const { default: app } = await import("../src/app.js");
    server = createServer(app);
    const listening = once(server, "listening");
    server.listen(0, "127.0.0.1");
    await listening;

    const address = server.address();
    assert.ok(address && typeof address !== "string");
    endpoint = `http://127.0.0.1:${address.port}/api/conversations`;
});

beforeEach(() => {
    process.env.NODE_ENV = "development";
    process.env.MOCK_AUTH_ENABLED = "true";
});

afterEach(async () => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalMockAuthEnabled === undefined) delete process.env.MOCK_AUTH_ENABLED;
    else process.env.MOCK_AUTH_ENABLED = originalMockAuthEnabled;
    await prisma.message.deleteMany();
    await prisma.conversation.deleteMany();
});

after(async () => {
    try {
        if (server?.listening) {
            const closed = once(server, "close");
            server.close();
            await closed;
        }
    } finally {
        await Promise.all([database.close(), hiring.close()]);
    }
});

test("rejects missing, malformed, and unknown credentials with JSON", async () => {
    const headerCases: Record<string, string>[] = [
        { "x-user-id": "10" },
        { authorization: "Basic mock-candidate" },
        { authorization: "Bearer unknown" },
    ];
    for (const headers of headerCases) {
        const response = await fetch(`${endpoint}?candidateId=10`, { headers });
        assert.equal(response.status, 401);
        assert.equal(response.headers.get("www-authenticate"), "Bearer");
        assert.deepEqual(await response.json(), { error: "Authentication failed" });
    }
});

test("requires development mode and the mock authentication opt-in", async () => {
    const headers = { authorization: "Bearer mock-candidate" };
    process.env.MOCK_AUTH_ENABLED = "false";
    const disabled = await fetch(endpoint, { headers });
    assert.equal(disabled.status, 401);
    assert.deepEqual(await disabled.json(), { error: "Authentication failed" });

    process.env.MOCK_AUTH_ENABLED = "true";
    process.env.NODE_ENV = "production";
    const production = await fetch(endpoint, { headers });
    assert.equal(production.status, 401);
    assert.deepEqual(await production.json(), { error: "Authentication failed" });
});

test("returns an empty list without creating conversations", async () => {
    const response = await fetch(endpoint, { headers: { authorization: "Bearer mock-candidate" } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { conversations: [] });
    assert.equal(await prisma.conversation.count(), 0);
});

async function seedConversations() {
    const participants = { candidateId: 10, recruiterId: 20 };
    const shortlisted = await prisma.conversation.create({ data: { applicationId: 2, ...participants } });
    const rejected = await prisma.conversation.create({ data: { applicationId: 5, ...participants } });
    await prisma.conversation.createMany({ data: [
        { applicationId: 1, ...participants },
        { applicationId: 3, candidateId: 80, recruiterId: 90 },
        { applicationId: 4, candidateId: 10, recruiterId: 90 },
        { applicationId: 99, ...participants },
    ] });

    const conversationId = shortlisted.id;
    const createdAt = new Date("2026-12-06T13:15:00.000Z");
    await prisma.message.create({ data: { conversationId, senderId: 10, text: "Same time, lower ID", createdAt } });
    const latest = await prisma.message.create({ data: { conversationId, senderId: 20, text: "Thanks for applying", createdAt } });
    await prisma.message.create({ data: {
        conversationId, senderId: 10, text: "Higher ID, earlier time", createdAt: new Date("2026-12-06T13:00:00.000Z"),
    } });
    return { participants, shortlisted, rejected, latest, createdAt };
}

test("lists only authorized conversations and one latest message for either participant", async () => {
    const { participants, shortlisted, rejected, latest, createdAt } = await seedConversations();
    for (const credential of ["mock-candidate", "mock-recruiter"]) {
        hiring.batchRequests.length = 0;
        const response = await fetch(`${endpoint}?userId=90`, { headers: { authorization: `Bearer ${credential}` } });
        assert.equal(response.status, 200);
        const unavailableMetadata = { otherParticipant: { firstName: null, lastName: null }, company: null };
        assert.deepEqual(await response.json(), { conversations: [
            { id: shortlisted.id, applicationId: 2, ...participants, ...unavailableMetadata, job: { id: 2, title: null },
                canSend: true,
                unreadCount: credential === "mock-candidate" ? 1 : 2, latestMessage: {
                id: latest.id, senderId: 20, text: "Thanks for applying", createdAt: createdAt.toISOString(),
            } },
            { id: rejected.id, applicationId: 5, ...participants, ...unavailableMetadata, job: { id: 5, title: null },
                canSend: false,
                unreadCount: 0, latestMessage: null },
        ] });
        assert.equal(hiring.batchRequests.length, 1);
    }
    assert.equal(await prisma.conversation.count(), 6);
});

test("tracks two read cursors, skips own messages and checks targets and access", async () => {
    const { shortlisted, rejected } = await seedConversations();
    const { createMessage } = await import("../src/modules/messages/message-repository.js");
    const incoming = await createMessage({ conversationId: rejected.id, senderId: 20, text: "Historical message" });
    const history = await prisma.message.findMany({
        where: { conversationId: shortlisted.id },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const oldest = history[0]!;
    const newest = history[2]!;
    assert.ok(oldest.id > newest.id, "fixture has an out-of-order historical ID");

    async function unread(credential: string) {
        const response = await fetch(`${endpoint}/unread-count`, { headers: { authorization: `Bearer ${credential}` } });
        assert.equal(response.status, 200);
        return (await response.json()).unreadConversations;
    }
    async function mark(id: number, messageId: number, credential = "mock-candidate") {
        return fetch(`${endpoint}/${id}/read`, {
            method: "PATCH",
            headers: { authorization: `Bearer ${credential}`, "content-type": "application/json" },
            body: JSON.stringify({ lastReadMessageId: messageId }),
        });
    }

    assert.equal(await unread("mock-candidate"), 2);
    assert.equal(await unread("mock-recruiter"), 1);
    const updates = await Promise.all([mark(shortlisted.id, newest.id), mark(shortlisted.id, oldest.id)]);
    for (const result of updates) assert.equal(result.status, 200);
    for (const target of [newest.id, oldest.id]) {
        const result = await mark(shortlisted.id, target);
        assert.equal(result.status, 200);
        assert.deepEqual(await result.json(), { lastReadMessageId: newest.id });
    }
    assert.equal(await unread("mock-candidate"), 1);
    assert.equal(await unread("mock-recruiter"), 1);
    const wrongTarget = await mark(shortlisted.id, incoming.id);
    assert.equal(wrongTarget.status, 404);
    assert.deepEqual(await wrongTarget.json(), { error: "Message not found" });

    const hidden = await prisma.conversation.findUniqueOrThrow({ where: { applicationId: 3 } });
    const denied = await mark(hidden.id, incoming.id);
    assert.equal(denied.status, 404);
    assert.deepEqual(await denied.json(), { error: "Conversation not found" });
    assert.equal((await mark(rejected.id, incoming.id)).status, 200);
    assert.equal(await unread("mock-candidate"), 0);
    assert.equal((await mark(shortlisted.id, newest.id, "mock-recruiter")).status, 200);
    assert.equal(await unread("mock-recruiter"), 0);
    assert.equal((await mark(shortlisted.id, 0)).status, 400);
});

test("keeps concurrently arriving messages unread and ordered after the explicit cursor", async () => {
    const { shortlisted: conversation } = await seedConversations();
    const { createMessage, lockConversation } = await import("../src/modules/messages/message-repository.js");
    const observed = await prisma.message.create({ data: {
        conversationId: conversation.id, senderId: 20, text: "Latest observed",
        createdAt: new Date(Date.now() + 60_000),
    } });
    let sending!: Promise<Awaited<ReturnType<typeof createMessage>>[]>;
    let reading!: Promise<Response>;
    await prisma.$transaction(async tx => {
        await lockConversation(tx, conversation.id);
        sending = Promise.all(["New message A", "New message B"].map(text =>
            createMessage({ conversationId: conversation.id, senderId: 20, text })));
        reading = fetch(`${endpoint}/${conversation.id}/read`, {
            method: "PATCH",
            headers: { authorization: "Bearer mock-candidate", "content-type": "application/json" },
            body: JSON.stringify({ lastReadMessageId: observed.id }),
        });
        // Wait for both writers to contend for the lock before releasing it.
        for (let attempt = 0; attempt < 100; attempt++) {
            await tx.$executeRaw`SELECT pg_stat_clear_snapshot()`;
            const [row] = await tx.$queryRaw<{ waiting: number }[]>`
                SELECT COUNT(*)::integer AS waiting FROM pg_stat_activity
                WHERE datname = current_database() AND wait_event_type = 'Lock'
                  AND query LIKE 'SELECT id FROM "Conversation"%FOR NO KEY UPDATE'
            `;
            if (row!.waiting >= 2) return;
            await new Promise(resolve => setTimeout(resolve, 20));
        }
        assert.fail("concurrent writers did not reach the conversation lock");
    });
    const [arrived, update] = await Promise.all([sending, reading]);
    assert.equal(update.status, 200);
    assert.deepEqual(await update.json(), { lastReadMessageId: observed.id });
    const headers = { authorization: "Bearer mock-candidate" };
    const response = await fetch(endpoint, { headers });
    const { conversations } = await response.json();
    assert.equal(conversations[0].unreadCount, 2);
    const history = await fetch(`${endpoint}/${conversation.id}/messages`, { headers });
    const { messages } = await history.json();
    assert.deepEqual(messages.slice(-3).map((message: { id: number }) => message.id),
        [observed.id, ...arrived.map(message => message.id).sort((a, b) => a - b)]);
});

test("fails closed when Hiring authorization is unavailable", async () => {
    const { shortlisted: conversation } = await seedConversations();
    hiring.setBatchStatus(500);
    hiring.overrides.set(2, () => ({ status: 500, body: {} }));
    const headers = { authorization: "Bearer mock-candidate", "content-type": "application/json" };
    try {
        for (const response of await Promise.all([
            fetch(endpoint, { headers }),
            fetch(`${endpoint}/unread-count`, { headers }),
            fetch(`${endpoint}/${conversation.id}/read`, {
                method: "PATCH", headers, body: JSON.stringify({ lastReadMessageId: 1 }),
            }),
        ])) {
            assert.equal(response.status, 503);
            assert.deepEqual(await response.json(), { error: "Chat authorization unavailable" });
        }
    } finally {
        hiring.setBatchStatus(200);
        hiring.overrides.delete(2);
    }
});

test("returns a generic JSON error if the conversation query fails", async (context) => {
    context.mock.method(console, "error", () => {});
    await prisma.$executeRaw`ALTER TABLE "Conversation" RENAME TO "UnavailableConversation"`;
    try {
        const response = await fetch(endpoint, { headers: { authorization: "Bearer mock-candidate" } });
        assert.equal(response.status, 500);
        assert.deepEqual(await response.json(), { error: "Internal server error" });
    } finally {
        await prisma.$executeRaw`ALTER TABLE "UnavailableConversation" RENAME TO "Conversation"`;
    }
});
