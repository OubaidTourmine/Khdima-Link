import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import process from "node:process";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { io as connectSocket } from "socket.io-client";
import type { Socket } from "socket.io-client";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { ChatClientEvents, ChatServerEvents } from "../src/chat-socket.js";
import { createHiringStub } from "./helpers/hiring-stub.js";
import { createTestDatabase } from "./helpers/test-database.js";

type ChatClient = Socket<ChatServerEvents, ChatClientEvents>;

const clients = new Set<ChatClient>();
const database = createTestDatabase();
const hiring = createHiringStub();
const originalNodeEnv = process.env.NODE_ENV;
const originalMockAuthEnabled = process.env.MOCK_AUTH_ENABLED;
let prisma: PrismaClient;
let io: ReturnType<typeof import("../src/chat-socket.js").attachChatSocket> | undefined;
let serverUrl: string;
let messageSentDispatchCount = 0;

async function startServer() {
    const { attachChatSocket } = await import("../src/chat-socket.js");
    const httpServer = createServer();
    io = attachChatSocket(httpServer, () => { messageSentDispatchCount += 1; });
    const listening = once(httpServer, "listening");
    httpServer.listen(0, "127.0.0.1");
    await listening;

    const address = httpServer.address();
    assert.ok(address && typeof address !== "string");
    serverUrl = `http://127.0.0.1:${address.port}`;
}

before(async () => {
    await hiring.start();
    prisma = await database.connect();
    await startServer();
});

beforeEach(() => {
    process.env.NODE_ENV = "development";
    process.env.MOCK_AUTH_ENABLED = "true";
});

afterEach(() => {
    for (const client of clients) {
        client.disconnect();
    }
    clients.clear();
    hiring.overrides.clear();
    messageSentDispatchCount = 0;
});

after(async () => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalMockAuthEnabled === undefined) delete process.env.MOCK_AUTH_ENABLED;
    else process.env.MOCK_AUTH_ENABLED = originalMockAuthEnabled;
    try {
        await io?.close();
    } finally {
        await Promise.all([database.close(), hiring.close()]);
    }
});

function openClient(auth: Record<string, unknown>): ChatClient {
    const socket: ChatClient = connectSocket(serverUrl, {
        auth,
        autoConnect: false,
        reconnection: false,
        timeout: 2_000,
    });
    clients.add(socket);
    return socket;
}

function handshake(socket: ChatClient): Promise<void> {
    return new Promise((resolve, reject) => {
        socket.once("connect", resolve);
        socket.once("connect_error", reject);
        socket.connect();
    });
}

async function connectActor(credential = "mock-candidate", claims = {}): Promise<ChatClient> {
    const socket = openClient({ ...claims, credential });
    await handshake(socket);
    return socket;
}

function join(socket: ChatClient, payload: unknown) {
    return socket.timeout(2_000).emitWithAck("conversation:join", payload);
}

function send(socket: ChatClient, payload: unknown) {
    return socket.timeout(2_000).emitWithAck("chat:send", payload);
}

test("both participants receive room messages with server-owned sender IDs", { timeout: 7_000 }, async () => {
    const candidate = await connectActor("mock-candidate", { userId: 20, role: "RECRUITER" });
    const recruiter = await connectActor("mock-recruiter");
    const otherRoom = await connectActor();
    const otherRoomMessages: unknown[] = [];
    otherRoom.on("chat:message", (message) => otherRoomMessages.push(message));

    assert.deepEqual(await Promise.all([
        join(candidate, { applicationId: 2, candidateId: 90, recruiterId: 91 }),
        join(recruiter, { applicationId: 2 }),
    ]), [{ ok: true }, { ok: true }]);
    const conversation = await prisma.conversation.findUniqueOrThrow({ where: { applicationId: 2 } });
    assert.equal(conversation.candidateId, 10);
    assert.equal(conversation.recruiterId, 20);
    assert.deepEqual(await join(candidate, { applicationId: 2 }), { ok: true });
    assert.equal(await prisma.conversation.count({ where: { applicationId: 2 } }), 1);
    assert.deepEqual(await join(otherRoom, { applicationId: 3 }), { ok: true });

    const exchanges = [
        { socket: candidate, senderId: 10, text: "Hello recruiter", spoofedId: 20 },
        { socket: recruiter, senderId: 20, text: "Hello candidate", spoofedId: 10 },
    ];
    for (const { socket, senderId, text, spoofedId } of exchanges) {
        const beforeDispatch = messageSentDispatchCount;
        const received = [candidate, recruiter].map((client) =>
            new Promise((resolve) => client.once("chat:message", resolve)),
        );
        const ack = await send(socket, { applicationId: 2, senderId: spoofedId, text });
        assert.equal(ack.ok, true);
        const saved = await prisma.message.findUniqueOrThrow({ where: { id: ack.id } });
        assert.equal(saved.conversationId, conversation.id);
        assert.equal(saved.senderId, senderId);
        assert.equal(saved.text, text);
        assert.equal(ack.createdAt, saved.createdAt.toISOString());
        const expected = { applicationId: 2, id: saved.id, senderId, text, createdAt: ack.createdAt };
        assert.deepEqual(await Promise.all(received), [expected, expected]);
        assert.equal(messageSentDispatchCount, beforeDispatch + 1);
    }

    // A later acknowledgment on this socket follows any earlier broadcast to it.
    assert.deepEqual(await join(otherRoom, { applicationId: 3 }), { ok: true });
    assert.deepEqual(otherRoomMessages, []);
});

test("rejects missing and unknown credentials even with forged actor claims", async () => {
    await assert.rejects(handshake(openClient({ userId: 10, role: "CANDIDATE" })), /Authentication failed/);
    await assert.rejects(handshake(openClient({ credential: "unknown", userId: 20 })), /Authentication failed/);
});

test("rejects valid credentials without a development opt-in", async () => {
    delete process.env.MOCK_AUTH_ENABLED;
    await assert.rejects(handshake(openClient({ credential: "mock-candidate" })), /Authentication failed/);

    process.env.NODE_ENV = "production";
    process.env.MOCK_AUTH_ENABLED = "true";
    await assert.rejects(handshake(openClient({ credential: "mock-candidate" })), /Authentication failed/);
});

test("locks application 1 even when the client claims it was shortlisted", async () => {
    const socket = await connectActor();
    const payload = { applicationId: 1, status: "SHORTLISTED", text: "Hello" };

    assert.deepEqual(await join(socket, payload), { ok: false, error: "Chat access denied" });
    assert.deepEqual(await send(socket, payload), { ok: false, error: "Chat access denied" });
    assert.equal(await prisma.conversation.count({ where: { applicationId: 1 } }), 0);
});

test("an existing rejected conversation is read-only for both participants", async () => {
    const socket = await connectActor("mock-recruiter");

    assert.deepEqual(await join(socket, { applicationId: 5 }), { ok: false, error: "Conversation not found" });
    assert.equal(await prisma.conversation.count({ where: { applicationId: 5 } }), 0);
    const conversation = await prisma.conversation.create({
        data: { applicationId: 5, candidateId: 10, recruiterId: 20 },
    });
    const candidate = await connectActor();
    const beforeDispatch = messageSentDispatchCount;

    for (const participant of [candidate, socket]) {
        assert.deepEqual(
            await join(participant, { applicationId: 5 }),
            { ok: true },
        );

        assert.deepEqual(
            await send(participant, {
                applicationId: 5,
                text: "Hello",
            }),
            {
                ok: false,
                error: "Conversation is read-only",
                readOnly: true,
            },
        );
    }

    assert.equal(messageSentDispatchCount, beforeDispatch);

    assert.equal(
        await prisma.message.count({
            where: { conversationId: conversation.id },
        }),
        0,
    );
});

test("rejects invalid application IDs on joins and sends", async () => {
    const socket = await connectActor();
    const error = { ok: false, error: "Invalid application ID" };

    for (const payload of [null, {}, { applicationId: "2" }, { applicationId: 0 }, { applicationId: 2.5 }]) {
        assert.deepEqual(await join(socket, payload), error);
        assert.deepEqual(await send(socket, payload), error);
    }
});

test("rejects unknown applications on joins and sends", async () => {
    const socket = await connectActor();
    const error = { ok: false, error: "Chat access denied" };

    assert.deepEqual(await join(socket, { applicationId: 99 }), error);
    assert.deepEqual(await send(socket, { applicationId: 99, text: "Hello" }), error);
});

test("rejects invalid message text and accepts exactly 2,000 characters", async () => {
    const socket = await connectActor();
    assert.deepEqual(await join(socket, { applicationId: 2 }), { ok: true });

    for (const text of [undefined, 123, "", " \t\n", "a".repeat(2_001), "👋".repeat(2_001)]) {
        assert.deepEqual(await send(socket, { applicationId: 2, text }), { ok: false, error: "Invalid message" });
    }
    assert.equal(messageSentDispatchCount, 0);
    const ack = await send(socket, { applicationId: 2, text: "👋".repeat(2_000) });
    assert.equal(ack.ok, true);
    assert.ok(ack.id > 0);
    assert.equal(messageSentDispatchCount, 1);
});

test("requires membership in the exact target room even for an authorized actor", async () => {
    const socket = await connectActor();
    const error = { ok: false, error: "Join conversation first" };

    assert.deepEqual(await send(socket, { applicationId: 2, text: "Hello" }), error);
    assert.deepEqual(await join(socket, { applicationId: 2 }), { ok: true });
    assert.deepEqual(await send(socket, { applicationId: 3, text: "Hello" }), error);
    assert.deepEqual(await join(socket, { applicationId: 3 }), { ok: true });
    const ack = await send(socket, { applicationId: 3, text: "Hello" });
    assert.equal(ack.ok, true);
    assert.ok(ack.id > 0);
});

test("rejects a send without broadcasting when PostgreSQL rejects the insert", async () => {
    const socket = await connectActor();
    const broadcasts: unknown[] = [];
    socket.on("chat:message", (message) => broadcasts.push(message));
    assert.deepEqual(await join(socket, { applicationId: 2 }), { ok: true });

    await prisma.$executeRaw`
        ALTER TABLE "Message" ADD CONSTRAINT "test_reject_message"
        CHECK ("text" <> 'database rejection test')
    `;
    const beforeDispatch = messageSentDispatchCount;
    assert.deepEqual(await send(socket, { applicationId: 2, text: "database rejection test" }), {
        ok: false,
        error: "Could not save message",
    });
    assert.equal(messageSentDispatchCount, beforeDispatch);
    assert.deepEqual(broadcasts, []);
    assert.equal(await prisma.message.count({ where: { text: "database rejection test" } }), 0);
});

test("keeps a saved message after restarting the socket server and reconnecting to PostgreSQL", async () => {
    const candidate = await connectActor();
    assert.deepEqual(await join(candidate, { applicationId: 2 }), { ok: true });
    const ack = await send(candidate, { applicationId: 2, text: "Survives restart" });
    assert.equal(ack.ok, true);

    await io?.close();
    await prisma.$disconnect();
    await startServer();

    const recruiter = await connectActor("mock-recruiter");
    assert.deepEqual(await join(recruiter, { applicationId: 2 }), { ok: true });
    const conversation = await prisma.conversation.findUniqueOrThrow({ where: { applicationId: 2 } });
    const saved = await prisma.message.findUniqueOrThrow({ where: { id: ack.id } });
    assert.equal(saved.conversationId, conversation.id);
    assert.equal(saved.text, "Survives restart");
    assert.equal(saved.createdAt.toISOString(), ack.createdAt);
});

test("denies fixture users access to a conversation stored for different participants", async () => {
    await prisma.conversation.create({
        data: { applicationId: 4, candidateId: 100, recruiterId: 200 },
    });
    const socket = await connectActor();
    assert.deepEqual(await join(socket, { applicationId: 4 }), { ok: false, error: "Conversation not found" });
    assert.deepEqual(await send(socket, { applicationId: 4, text: "Hello" }), {
        ok: false,
        error: "Join conversation first",
    });
});

test("denies unmatched candidates, unmatched recruiters, and recruiters without an assignment", async () => {
    const candidate = await connectActor();
    const recruiter = await connectActor("mock-recruiter");
    for (const [socket, candidateId, recruiterId] of [
        [candidate, 101, 20],
        [recruiter, 10, 201],
        [recruiter, 10, null],
    ] as const) {
        hiring.overrides.set(50, () => ({ body: { applicationId: 50, candidateId, recruiterId, status: "SHORTLISTED" } }));
        assert.deepEqual(await join(socket, { applicationId: 50 }), { ok: false, error: "Chat access denied" });
        assert.deepEqual(await send(socket, { applicationId: 50, text: "Denied" }), { ok: false, error: "Chat access denied" });
    }
    assert.equal(await prisma.conversation.count({ where: { applicationId: 50 } }), 0);
});

test("accepted applications permit messages", async () => {
    const candidate = await connectActor();
    hiring.overrides.set(51, () => ({ body: { applicationId: 51, candidateId: 10, recruiterId: 20, status: "ACCEPTED" } }));
    assert.deepEqual(await join(candidate, { applicationId: 51 }), { ok: true });
    assert.equal((await send(candidate, { applicationId: 51, text: "Accepted" })).ok, true);
});

test("a joined recruiter loses send and receive access when Hiring removes the assignment", async () => {
    const candidate = await connectActor();
    const recruiter = await connectActor("mock-recruiter");
    const applicationId = 2;
    assert.deepEqual(await join(candidate, { applicationId }), { ok: true });
    assert.deepEqual(await join(recruiter, { applicationId }), { ok: true });

    const received: unknown[] = [];
    recruiter.on("chat:message", (message) => received.push(message));
    hiring.overrides.set(applicationId, () => ({
        body: { applicationId, candidateId: 10, recruiterId: null, status: "SHORTLISTED" },
    }));
    const deniedText = "Recruiter lost the assignment";
    assert.deepEqual(await send(recruiter, { applicationId, text: deniedText }), { ok: false, error: "Chat access denied" });
    assert.equal(await prisma.message.count({ where: { text: deniedText } }), 0);

    const pausedText = "Sending is paused until an eligible recruiter is assigned";
    assert.deepEqual(await send(candidate, { applicationId, text: pausedText }), { ok: false, error: "Chat access denied" });
    assert.equal(await prisma.message.count({ where: { text: pausedText } }), 0);
    assert.deepEqual(await join(candidate, { applicationId }), { ok: true });
    // A join response on the recruiter socket follows any earlier message sent to it.
    assert.deepEqual(await join(recruiter, { applicationId }), { ok: false, error: "Chat access denied" });
    assert.deepEqual(received, []);
});

for (const [change, recruiterId] of [["replaced", 21], ["removed", null]] as const) {
    test(`checks Hiring after the insert and suppresses delivery if the recruiter was ${change}`, async () => {
        const candidate = await connectActor();
        const recruiter = await connectActor("mock-recruiter");
        const applicationId = 2;
        assert.deepEqual(await join(candidate, { applicationId }), { ok: true });
        assert.deepEqual(await join(recruiter, { applicationId }), { ok: true });
        const received: unknown[] = [];
        recruiter.on("chat:message", (message) => received.push(message));

        const text = "Assignment changed between send and delivery";
        let reads = 0;
        hiring.overrides.set(applicationId, () => {
            reads += 1;
            return { body: { applicationId, candidateId: 10, recruiterId: reads === 1 ? 20 : recruiterId, status: "SHORTLISTED" } };
        });

        const ack = await send(candidate, { applicationId, text });
        assert.equal(ack.ok, true);
        assert.equal(reads, 2);
        assert.equal(await prisma.message.count({ where: { id: ack.id, text } }), 1);
        assert.deepEqual(await join(recruiter, { applicationId }), { ok: false, error: "Chat access denied" });
        assert.deepEqual(received, []);
    });
}

test("a stopped Hiring server denies room access and sends from an already joined socket", async () => {
    const candidate = await connectActor();
    assert.deepEqual(await join(candidate, { applicationId: 2 }), { ok: true });

    const unavailable = createHiringStub();
    await unavailable.start();
    await unavailable.stop();
    const text = "Hiring is down";
    try {
        const denied = { ok: false, error: "Chat access denied" };
        assert.deepEqual(await join(candidate, { applicationId: 2 }), denied);
        assert.deepEqual(await send(candidate, { applicationId: 2, text }), denied);
        assert.equal(await prisma.message.count({ where: { text } }), 0);
    } finally {
        await unavailable.close();
    }
});

test("keeps a saved message private if Hiring becomes unavailable before delivery", async () => {
    const candidate = await connectActor();
    const recruiter = await connectActor("mock-recruiter");
    assert.deepEqual(await join(candidate, { applicationId: 2 }), { ok: true });
    assert.deepEqual(await join(recruiter, { applicationId: 2 }), { ok: true });

    const received: unknown[] = [];
    recruiter.on("chat:message", message => received.push(message));
    let reads = 0;
    hiring.overrides.set(2, () => {
        reads += 1;
        if (reads > 1) return { status: 503, body: {} };
        return { body: { applicationId: 2, candidateId: 10, recruiterId: 20, status: "SHORTLISTED" } };
    });

    const ack = await send(candidate, { applicationId: 2, text: "Persisted before Hiring went down" });
    assert.equal(ack.ok, true);
    assert.equal(await prisma.message.count({ where: { id: ack.id } }), 1);
    assert.deepEqual(await join(recruiter, { applicationId: 2 }), { ok: false, error: "Chat access denied" });
    assert.deepEqual(received, []);
});
