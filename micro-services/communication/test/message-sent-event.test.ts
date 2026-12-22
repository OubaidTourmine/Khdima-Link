import assert from "node:assert/strict";
import { test } from "node:test";
import { publishMessageSent, publishMessageSentAfterAck } from "../src/events/message-sent.js";
import type { MessageSentDependencies } from "../src/events/message-sent.js";

const candidateUserId = "10000000-0000-4000-8000-000000000001";
const recruiterUserId = "20000000-0000-4000-8000-000000000002";
const application = {
    applicationId: 31, candidateId: candidateUserId, recruiterId: recruiterUserId,
    status: "SHORTLISTED" as const, jobId: 12,
};
const message = { id: 41 };

function dependencies(overrides: Partial<MessageSentDependencies> = {}) {
    const published: Array<{ routingKey: string; event: unknown }> = [];
    return {
        published,
        dependencies: {
            findApplicationChatContexts: async () => undefined,
            findDisplayNames: async () => new Map([
                [candidateUserId, { id: candidateUserId, firstName: " Ada ", lastName: " Lovelace " }],
                [recruiterUserId, { id: recruiterUserId, firstName: " Ada ", lastName: " Lovelace " }],
            ]),
            findJobSummaries: async () => new Map([[12, { id: 12, company: { name: "HireFlow" } }]]),
            publishDomainEvent: async (routingKey: string, event: unknown) => { published.push({ routingKey, event }); },
            ...overrides,
        } satisfies MessageSentDependencies,
    };
}

test("candidate message event has the contract fields and no message text", async () => {
    const { published, dependencies: deps } = dependencies();
    await publishMessageSent(31, application, { userId: candidateUserId, role: "CANDIDATE", expiresAt: 4_000_000_000 }, message, deps);
    assert.equal(published.length, 1);
    const { routingKey, event } = published[0]!;
    assert.equal(routingKey, "message.sent");
    assert.deepEqual(event, {
        eventId: (event as { eventId: string }).eventId,
        type: "MessageSent",
        version: 1,
        occurredAt: (event as { occurredAt: string }).occurredAt,
        payload: {
            messageId: "41", conversationId: "31", senderUserId: candidateUserId,
            senderName: "Ada Lovelace", recipientUserIds: [recruiterUserId], senderRole: "CANDIDATE",
        },
    });
    assert.equal((event as { eventId: string }).eventId.length, 36);
    assert.equal(JSON.stringify(event).includes("preview"), false);
    assert.equal(JSON.stringify(event).includes("message text"), false);
    assert.equal((event as { payload: { recipientUserIds: string[] } }).payload.recipientUserIds.includes(candidateUserId), false);
});

test("recruiter events include the company name from job summary", async () => {
    const { published, dependencies: deps } = dependencies();
    await publishMessageSent(31, application, { userId: recruiterUserId, role: "RECRUITER", expiresAt: 4_000_000_000 }, message, deps);
    assert.deepEqual((published[0]!.event as { payload: unknown }).payload, {
        messageId: "41", conversationId: "31", senderUserId: recruiterUserId,
        senderName: "Ada Lovelace", recipientUserIds: [candidateUserId], senderRole: "RECRUITER",
        senderCompanyName: "HireFlow",
    });
});

test("skips legacy recipients, uses generic name on Identity failure, and omits failed company lookup", async () => {
    const legacy = dependencies();
    await publishMessageSent(31, { ...application, recruiterId: 20 },
        { userId: candidateUserId, role: "CANDIDATE", expiresAt: 4_000_000_000 }, message, legacy.dependencies);
    assert.equal(legacy.published.length, 0);

    const fallback = dependencies({
        findDisplayNames: async () => undefined,
        findJobSummaries: async () => undefined,
    });
    await publishMessageSent(31, application,
        { userId: candidateUserId, role: "CANDIDATE", expiresAt: 4_000_000_000 }, message, fallback.dependencies);
    assert.equal(((fallback.published[0]!.event as { payload: Record<string, unknown> }).payload).senderName, "A candidate");
    fallback.published.length = 0;
    await publishMessageSent(31, application,
        { userId: recruiterUserId, role: "RECRUITER", expiresAt: 4_000_000_000 }, message, fallback.dependencies);
    assert.deepEqual((fallback.published[0]!.event as { payload: unknown }).payload, {
        messageId: "41", conversationId: "31", senderUserId: recruiterUserId,
        senderName: "A recruiter", recipientUserIds: [candidateUserId], senderRole: "RECRUITER",
    });

    const candidate = dependencies();
    await publishMessageSent(31, application,
        { userId: candidateUserId, role: "CANDIDATE", expiresAt: 4_000_000_000 }, message, candidate.dependencies);
    assert.equal("senderCompanyName" in ((candidate.published[0]!.event as { payload: Record<string, unknown> }).payload), false);
});

test("post-ack publication is fire-and-forget and absorbs publisher rejection", async () => {
    const order: string[] = [];
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    const errors: unknown[] = [];
    const mocked = dependencies({
        findDisplayNames: async () => { order.push("enrichment"); await pending; return undefined; },
        publishDomainEvent: async () => { throw new Error("broker offline"); },
    });
    order.push("room broadcast");
    order.push("ack");
    publishMessageSentAfterAck(31, application,
        { userId: candidateUserId, role: "CANDIDATE", expiresAt: 4_000_000_000 }, message,
        { ...mocked.dependencies, publishDomainEvent: async (key, event) => {
            try { await mocked.dependencies.publishDomainEvent(key, event); }
            catch (error) { errors.push(error); throw error; }
        } });
    assert.deepEqual(order, ["room broadcast", "ack", "enrichment"]);
    release();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(errors.length, 1);
});
