import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import { createHiringStub } from "./helpers/hiring-stub.js";
import { createTestDatabase } from "./helpers/test-database.js";

const database = createTestDatabase();
const hiring = createHiringStub();
const originalNodeEnv = process.env.NODE_ENV;
const originalMockAuthEnabled = process.env.MOCK_AUTH_ENABLED;
const participants = { candidateId: 10, recruiterId: 20 };
const firstTime = Date.parse("2026-12-07T14:30:00.000Z");
const history = Array.from({ length: 55 }, (_, index) => ({
    id: index + 1,
    conversationId: 101,
    senderId: index % 2 === 0 ? 10 : 20,
    text: `Message ${index + 1}`,
    createdAt: new Date(firstTime + Math.floor(index / 3) * 1_000),
}));
let prisma: PrismaClient;
let server: Server | undefined;
let endpoint: string;

before(async () => {
    await hiring.start();
    prisma = await database.connect();
    await prisma.conversation.createMany({ data: [
        { id: 101, applicationId: 2, ...participants },
        { id: 102, applicationId: 3, candidateId: 10, recruiterId: 90 },
        { id: 103, applicationId: 4, ...participants },
        { id: 104, applicationId: 5, ...participants },
        { id: 105, applicationId: 1, ...participants },
        { id: 106, applicationId: 99, ...participants },
    ] });

    await prisma.message.createMany({ data: [
        ...history.slice().reverse(),
        { id: 901, conversationId: 101, senderId: 10, text: "Older with a high ID", createdAt: new Date(firstTime - 1_000) },
        { id: 902, conversationId: 102, senderId: 90, text: "Other recruiter", createdAt: new Date(firstTime) },
        { id: 903, conversationId: 104, senderId: 20, text: "Saved before rejection", createdAt: new Date(firstTime) },
        { id: 904, conversationId: 105, senderId: 20, text: "Locked conversation", createdAt: new Date(firstTime) },
        { id: 905, conversationId: 106, senderId: 20, text: "Unknown application", createdAt: new Date(firstTime) },
    ] });

    process.env.NODE_ENV = "development";
    process.env.MOCK_AUTH_ENABLED = "true";
    const { default: app } = await import("../src/app.js");
    server = createServer(app);
    const listening = once(server, "listening");
    server.listen(0, "127.0.0.1");
    await listening;

    const address = server.address();
    assert.ok(address && typeof address !== "string");
    endpoint = `http://127.0.0.1:${address.port}/api/conversations`;
});

after(async () => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalMockAuthEnabled === undefined) delete process.env.MOCK_AUTH_ENABLED;
    else process.env.MOCK_AUTH_ENABLED = originalMockAuthEnabled;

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

function getMessages(id: string | number, credential?: string) {
    const headers = credential ? { authorization: `Bearer ${credential}` } : {};
    return fetch(`${endpoint}/${id}/messages`, { headers });
}

test("returns the same latest 50 messages in chronological order to both participants", async () => {
    const messages = history.slice(-50).map(({ id, senderId, text, createdAt }) => ({
        id, senderId, text, createdAt: createdAt.toISOString(),
    }));
    for (const credential of ["mock-candidate", "mock-recruiter"]) {
        const response = await getMessages(101, credential);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { messages });
    }
});

test("rejects missing and unknown credentials", async () => {
    for (const credential of [undefined, "mock-outsider"]) {
        const response = await getMessages(101, credential);
        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), { error: "Authentication failed" });
    }
});

test("rejects invalid IDs and treats valid missing IDs as not found", async () => {
    for (const id of ["0", "-1", "2.5", "unknown", "1e2", "0x65", "9007199254740992"]) {
        const response = await getMessages(id, "mock-candidate");
        assert.equal(response.status, 400);
        assert.deepEqual(await response.json(), { error: "Invalid conversation ID" });
    }

    for (const id of [2, 999, 2_147_483_648, Number.MAX_SAFE_INTEGER]) {
        const response = await getMessages(id, "mock-candidate");
        assert.equal(response.status, 404);
        assert.deepEqual(await response.json(), { error: "Conversation not found" });
    }
});

test("hides other participants' conversations, mismatched records, and locked or unknown applications", async () => {
    const spoofed = await fetch(`${endpoint}/102/messages?recruiterId=90&senderId=90&role=RECRUITER`, {
        headers: { authorization: "Bearer mock-recruiter", "x-user-id": "90" },
    });
    assert.equal(spoofed.status, 404);
    assert.deepEqual(await spoofed.json(), { error: "Conversation not found" });

    for (const id of [102, 105, 106]) {
        const response = await getMessages(id, "mock-candidate");
        assert.equal(response.status, 404);
        assert.deepEqual(await response.json(), { error: "Conversation not found" });
    }
});

test("returns existing messages for a rejected application", async () => {
    const response = await getMessages(104, "mock-recruiter");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { messages: [{
        id: 903, senderId: 20, text: "Saved before rejection", createdAt: new Date(firstTime).toISOString(),
    }] });
});

test("returns an empty list for an authorized empty conversation without writing records", async () => {
    const readDatabase = () => Promise.all([
        prisma.conversation.findMany({ orderBy: { id: "asc" } }),
        prisma.message.findMany({ orderBy: { id: "asc" } }),
    ]);
    const beforeGet = await readDatabase();

    const populated = await getMessages(101, "mock-candidate");
    assert.equal(populated.status, 200);
    await populated.json();
    const empty = await getMessages(103, "mock-candidate");
    assert.equal(empty.status, 200);
    assert.deepEqual(await empty.json(), { messages: [] });

    assert.deepEqual(await readDatabase(), beforeGet);
});

test("history is hidden if Hiring credentials fail or the response cannot be validated", async () => {
    const token = process.env.HIRING_INTERNAL_TOKEN;
    assert.ok(token);
    try {
        process.env.HIRING_INTERNAL_TOKEN = "incorrect";
        assert.equal((await getMessages(101, "mock-candidate")).status, 404);
    } finally {
        process.env.HIRING_INTERNAL_TOKEN = token;
    }

    hiring.overrides.set(2, () => ({
        body: { applicationId: 3, candidateId: 10, recruiterId: 20, status: "SHORTLISTED" },
    }));
    try {
        assert.equal((await getMessages(101, "mock-candidate")).status, 404);
    } finally {
        hiring.overrides.delete(2);
    }
});
