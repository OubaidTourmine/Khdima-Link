import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConsumeMessage } from "amqplib";

import { handleRawMessage } from "../src/events/consumer.js";
import { emitNotificationsCreated, onNotificationsCreated } from "../src/modules/notifications/notification-events.js";
import type { MessageHandlerDependencies } from "../src/events/consumer.js";

const event = {
    eventId: "11111111-1111-4111-8111-111111111111",
    type: "ApplicationCreated",
    version: 1,
    occurredAt: "2026-01-02T03:04:05.000Z",
    payload: {
        applicationId: "app-1", jobId: "job-1", jobTitle: "Engineer", companyName: "HireFlow",
        candidateUserId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", candidateName: "Ada",
        recruiterUserIds: ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"],
    },
};
const saved = {
    id: "22222222-2222-4222-8222-222222222222",
    userId: event.payload.recruiterUserIds[0]!,
    type: "APPLICATION_SUBMITTED" as const,
    title: "New application",
    body: "Ada applied for Engineer at HireFlow",
    data: { applicationId: "app-1" },
    sourceEventId: event.eventId,
    readAt: null,
    createdAt: new Date("2026-01-02T03:04:05.000Z"),
};

function makeMessage(content: string, headers: Record<string, unknown> = {}): ConsumeMessage {
    return {
        content: Buffer.from(content),
        fields: {} as ConsumeMessage["fields"],
        properties: { headers } as ConsumeMessage["properties"],
    } as ConsumeMessage;
}

function makeChannel() {
    return {
        ack: vi.fn(),
        nack: vi.fn(),
        publish: vi.fn(() => true),
    };
}

const noEmit = vi.fn();
const defaultDeps = (
    createFromEntries: MessageHandlerDependencies["createFromEntries"],
    emit: MessageHandlerDependencies["emitNotificationsCreated"] = noEmit,
): MessageHandlerDependencies => ({
    createFromEntries,
    emitNotificationsCreated: emit,
});

afterEach(() => vi.restoreAllMocks());

describe("RabbitMQ event handler", () => {
    it("persists valid events, emits created rows, then acknowledges", async () => {
        const channel = makeChannel();
        const create = vi.fn(async () => ({ created: [saved] as never[], duplicates: 0 }));
        const hookEvents: unknown[] = [];
        const unsubscribe = onNotificationsCreated((notifications) => hookEvents.push(notifications));
        const msg = makeMessage(JSON.stringify(event));
        try {
            await handleRawMessage(channel, msg, defaultDeps(create, emitNotificationsCreated));
        } finally {
            unsubscribe();
        }
        expect(create).toHaveBeenCalledOnce();
        expect(hookEvents).toEqual([[expect.objectContaining({ id: saved.id, userId: saved.userId, title: saved.title })]]);
        expect(channel.ack).toHaveBeenCalledWith(msg);
        expect(channel.nack).not.toHaveBeenCalled();
    });

    it("acks duplicate deliveries without emitting the created hook", async () => {
        const channel = makeChannel();
        const create = vi.fn(async () => ({ created: [], duplicates: 1 }));
        const emit = vi.fn();
        const msg = makeMessage(JSON.stringify(event));
        await handleRawMessage(channel, msg, defaultDeps(create, emit));
        expect(create).toHaveBeenCalledOnce();
        expect(emit).not.toHaveBeenCalled();
        expect(channel.ack).toHaveBeenCalledWith(msg);
    });

    it.each(["{not json", JSON.stringify({ ...event, payload: { ...event.payload, recruiterUserIds: [] } })])("dead-letters poison messages", async (body) => {
        const channel = makeChannel();
        const create = vi.fn();
        const msg = makeMessage(body);
        await handleRawMessage(channel, msg, defaultDeps(create));
        expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
        expect(channel.ack).not.toHaveBeenCalled();
        expect(channel.publish).not.toHaveBeenCalled();
        expect(create).not.toHaveBeenCalled();
    });

    it("retries transient persistence errors and increments retry count", async () => {
        const channel = makeChannel();
        const create = vi.fn().mockRejectedValue(new Error("database unavailable"));
        const msg = makeMessage(JSON.stringify(event));
        await handleRawMessage(channel, msg, defaultDeps(create));
        expect(channel.publish).toHaveBeenCalledWith("", "notification.events.retry", msg.content, {
            persistent: true,
            headers: { "x-retry-count": 1 },
        });
        expect(channel.ack).toHaveBeenCalledWith(msg);
        expect(channel.nack).not.toHaveBeenCalled();
    });

    it("dead-letters after the retry limit", async () => {
        const channel = makeChannel();
        const create = vi.fn().mockRejectedValue(new Error("database unavailable"));
        const msg = makeMessage(JSON.stringify(event), { "x-retry-count": 3 });
        await handleRawMessage(channel, msg, defaultDeps(create));
        expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
        expect(channel.publish).not.toHaveBeenCalled();
        expect(channel.ack).not.toHaveBeenCalled();
    });
});
