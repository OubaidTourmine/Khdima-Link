import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConsumeMessage } from "amqplib";

import { handleRawMessage } from "../src/events/consumer.js";
import { APPLICATION_ACCEPTED_ROUTING_KEY, APPLICATION_REJECTED_ROUTING_KEY, EVENT_EXCHANGE, INTERVIEW_UPDATED_ROUTING_KEY } from "../src/events/contracts.js";
import { assertTopology, CONSUMED_ROUTING_KEYS, NOTIFICATION_QUEUE } from "../src/events/rabbitmq.js";
import type { BuiltNotification } from "../src/events/contracts.js";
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
    type: "NEW_APPLICATION" as const,
    title: "New Application",
    body: "Ada applied for Engineer.",
    data: { applicationId: "app-1" },
    sourceEventId: event.eventId,
    readAt: null,
    createdAt: new Date("2026-01-02T03:04:05.000Z"),
};

function makeMessage(
    content: string,
    headers: Record<string, unknown> = {},
    routingKey = "application.created",
): ConsumeMessage {
    return {
        content: Buffer.from(content),
        fields: { routingKey } as ConsumeMessage["fields"],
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

    it("creates candidate notifications for application outcomes and queue retries", async () => {
        for (const [type, routingKey] of [
            ["ApplicationShortlisted", "application.shortlisted"],
            ["ApplicationAccepted", NOTIFICATION_QUEUE],
            ["ApplicationAccepted", APPLICATION_ACCEPTED_ROUTING_KEY],
            ["ApplicationRejected", APPLICATION_REJECTED_ROUTING_KEY],
        ] as const) {
            const channel = makeChannel();
            const create = vi.fn(async () => ({ created: [], duplicates: 0 }));
            const outcomeEvent = {
                ...event,
                type,
                payload: {
                    applicationId: "application-1",
                    jobTitle: "Engineer",
                    companyName: "HireFlow",
                    candidateUserId: event.payload.candidateUserId,
                },
            };
            const msg = makeMessage(JSON.stringify(outcomeEvent), {}, routingKey);
            await handleRawMessage(channel, msg, defaultDeps(create));
            expect(channel.ack).toHaveBeenCalledWith(msg);
            expect(channel.nack).not.toHaveBeenCalled();
            expect(create).toHaveBeenCalledWith([expect.objectContaining({ userId: event.payload.candidateUserId })]);
        }
    });

    it("acks and logs unknown routing keys without retrying or dead-lettering", async () => {
        const channel = makeChannel();
        const create = vi.fn();
        const msg = makeMessage(JSON.stringify(event), {}, "interview.deleted");
        const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        await handleRawMessage(channel, msg, defaultDeps(create));
        expect(channel.ack).toHaveBeenCalledWith(msg);
        expect(channel.nack).not.toHaveBeenCalled();
        expect(channel.publish).not.toHaveBeenCalled();
        expect(create).not.toHaveBeenCalled();
        expect(warning).toHaveBeenCalledWith(expect.stringContaining("unhandled RabbitMQ routing key"), "interview.deleted");
    });

    it("persists two updates of the same interview when their event ids differ", async () => {
        const channel = makeChannel();
        const emitted: unknown[][] = [];
        const create = vi.fn(async (entries: BuiltNotification[]) => ({
            created: entries.map((entry, index) => ({
                ...entry,
                id: `55555555-5555-4555-8555-55555555555${index}`,
                readAt: null,
                createdAt: new Date("2026-01-02T03:04:05.000Z"),
            })) as never[],
            duplicates: 0,
        }));
        const firstEvent = {
            ...event,
            type: "InterviewUpdated",
            payload: {
                applicationId: "application-1",
                interviewId: "interview-1",
                jobTitle: "Engineer",
                companyName: "HireFlow",
                candidateUserId: event.payload.candidateUserId,
                scheduledAt: event.occurredAt,
            },
        };
        const secondEvent = { ...firstEvent, eventId: "66666666-6666-4666-8666-666666666666" };
        const emit = (notifications: Parameters<typeof emitNotificationsCreated>[0]): void => { emitted.push(notifications); };

        await handleRawMessage(channel, makeMessage(JSON.stringify(firstEvent), {}, INTERVIEW_UPDATED_ROUTING_KEY), defaultDeps(create, emit));
        await handleRawMessage(channel, makeMessage(JSON.stringify(secondEvent), {}, INTERVIEW_UPDATED_ROUTING_KEY), defaultDeps(create, emit));

        expect(create).toHaveBeenCalledTimes(2);
        expect(create.mock.calls.map(([entries]) => entries[0]?.sourceEventId)).toEqual([
            event.eventId,
            secondEvent.eventId,
        ]);
        expect(emitted).toHaveLength(2);
        expect(channel.ack).toHaveBeenCalledTimes(2);
        expect(channel.nack).not.toHaveBeenCalled();
    });

    it("creates only one row and emits once when the same event id is delivered twice", async () => {
        const channel = makeChannel();
        const emitted: unknown[][] = [];
        const persistedKeys = new Set<string>();
        const create = vi.fn(async (entries: BuiltNotification[]) => {
            const created = entries.flatMap((entry, index) => {
                const uniqueKey = `${entry.sourceEventId}:${entry.userId}`;
                if (persistedKeys.has(uniqueKey)) return [];
                persistedKeys.add(uniqueKey);
                return [{
                    ...entry,
                    id: `77777777-7777-4777-8777-77777777777${index}`,
                    readAt: null,
                    createdAt: new Date("2026-01-02T03:04:05.000Z"),
                }];
            });
            return { created: created as never[], duplicates: entries.length - created.length };
        });
        const emit = (notifications: Parameters<typeof emitNotificationsCreated>[0]): void => { emitted.push(notifications); };
        const body = JSON.stringify({ ...event, type: "InterviewUpdated", payload: {
            applicationId: "application-1", interviewId: "interview-1", jobTitle: "Engineer",
            companyName: "HireFlow", candidateUserId: event.payload.candidateUserId, scheduledAt: event.occurredAt,
        } });

        await handleRawMessage(channel, makeMessage(body, {}, INTERVIEW_UPDATED_ROUTING_KEY), defaultDeps(create, emit));
        await handleRawMessage(channel, makeMessage(body, {}, INTERVIEW_UPDATED_ROUTING_KEY), defaultDeps(create, emit));

        expect(create).toHaveBeenCalledTimes(2);
        expect([...persistedKeys]).toEqual([`${event.eventId}:${event.payload.candidateUserId}`]);
        expect(emitted).toHaveLength(1);
        expect(channel.ack).toHaveBeenCalledTimes(2);
        expect(channel.nack).not.toHaveBeenCalled();
    });

    it("binds the existing and new notification topics", async () => {
        expect(CONSUMED_ROUTING_KEYS).toEqual(expect.arrayContaining([
            "application.created", "interview.scheduled", "interview.updated", "message.sent",
            "application.shortlisted", "application.accepted", "application.rejected",
            "company.invitation.created", "company.member.removed",
        ]));
        const channel = {
            assertExchange: vi.fn(async () => undefined),
            assertQueue: vi.fn(async () => undefined),
            bindQueue: vi.fn(async (_queue: string, _exchange: string, _routingKey: string) => undefined),
            unbindQueue: vi.fn(async (_queue: string, _exchange: string, _routingKey: string) => undefined),
        };
        await assertTopology(channel as never);
        for (const key of CONSUMED_ROUTING_KEYS) {
            expect(channel.bindQueue).toHaveBeenCalledWith(NOTIFICATION_QUEUE, EVENT_EXCHANGE, key);
        }
        expect(channel.bindQueue).toHaveBeenCalledWith(NOTIFICATION_QUEUE, EVENT_EXCHANGE, INTERVIEW_UPDATED_ROUTING_KEY);
    });
});
