import { describe, expect, it } from "vitest";

import {
    APPLICATION_ACCEPTED_EVENT_TYPE,
    APPLICATION_CREATED_EVENT_TYPE,
    APPLICATION_REJECTED_EVENT_TYPE,
    INTERVIEW_SCHEDULED_EVENT_TYPE,
    MESSAGE_READ_EVENT_TYPE,
    MESSAGE_SENT_EVENT_TYPE,
    buildNotification,
    validateNotificationEvent,
    type NotificationEvent,
} from "../src/events/contracts.js";

const eventId = "11111111-1111-4111-8111-111111111111";
const userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const userB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const occurredAt = "2026-01-02T03:04:05.000Z";
const base = { eventId, version: 1 as const, occurredAt };

const events: NotificationEvent[] = [
    {
        ...base,
        type: APPLICATION_CREATED_EVENT_TYPE,
        payload: {
            applicationId: "app-1", jobId: "job-1", jobTitle: "Engineer", companyName: "HireFlow",
            candidateUserId: userA, candidateName: "Ada", recruiterUserIds: [userB],
        },
    },
    {
        ...base,
        type: INTERVIEW_SCHEDULED_EVENT_TYPE,
        payload: {
            applicationId: "app-1", jobTitle: "Engineer", companyName: "HireFlow",
            candidateUserId: userA, scheduledAt: occurredAt, location: "Room 2",
        },
    },
    {
        ...base,
        type: APPLICATION_ACCEPTED_EVENT_TYPE,
        payload: { applicationId: "app-1", jobTitle: "Engineer", companyName: "HireFlow", candidateUserId: userA },
    },
    {
        ...base,
        type: APPLICATION_REJECTED_EVENT_TYPE,
        payload: { applicationId: "app-1", jobTitle: "Engineer", companyName: "HireFlow", candidateUserId: userA },
    },
    {
        ...base,
        type: MESSAGE_SENT_EVENT_TYPE,
        payload: {
            messageId: "message-1", conversationId: "conversation-1", senderUserId: userA,
            senderName: "Ada", recipientUserIds: [userB], preview: "Hello",
        },
    },
    {
        ...base,
        type: MESSAGE_READ_EVENT_TYPE,
        payload: { conversationId: "conversation-1", readerUserId: userA, readAt: occurredAt },
    },
];

describe("notification event contracts", () => {
    it.each(events.map((event) => [event.type, event] as const))("validates %s", (_type, event) => {
        expect(validateNotificationEvent(event)).toEqual({ valid: true, value: event });
    });

    it.each([
        { ...events[0], payload: { ...events[0]!.payload, recruiterUserIds: [] } },
        { ...events[4], payload: { ...events[4]!.payload, recipientUserIds: [] } },
        { ...events[0], eventId: "not-a-uuid" },
        { ...events[0], version: 2 },
        { ...events[0], type: "UnknownEvent" },
        { type: APPLICATION_CREATED_EVENT_TYPE, version: 1, occurredAt, eventId },
    ])("returns problems for invalid events without throwing", (invalid) => {
        expect(() => validateNotificationEvent(invalid)).not.toThrow();
        const result = validateNotificationEvent(invalid);
        expect(result.valid).toBe(false);
        if (!result.valid) expect(result.problems.length).toBeGreaterThan(0);
    });

    it("builds expected recipient notifications from each supported event", () => {
        const submitted = buildNotification(events[0]!);
        expect(submitted).toEqual([{
            userId: userB,
            type: "APPLICATION_SUBMITTED",
            title: "New application",
            body: "Ada applied for Engineer at HireFlow",
            data: { applicationId: "app-1", jobId: "job-1", candidateUserId: userA },
            sourceEventId: eventId,
        }]);

        const interview = buildNotification(events[1]!)[0]!;
        expect(interview).toMatchObject({ userId: userA, type: "INTERVIEW_SCHEDULED", data: { applicationId: "app-1", location: "Room 2" }, sourceEventId: eventId });
        expect(buildNotification(events[2]!)[0]).toMatchObject({ userId: userA, type: "APPLICATION_ACCEPTED", title: "Application accepted", sourceEventId: eventId });
        expect(buildNotification(events[3]!)[0]).toMatchObject({ userId: userA, type: "APPLICATION_REJECTED", sourceEventId: eventId });
        expect(buildNotification(events[4]!)[0]).toMatchObject({ userId: userB, type: "NEW_MESSAGE", data: { conversationId: "conversation-1", messageId: "message-1" }, sourceEventId: eventId });
        expect(buildNotification(events[5]!)).toEqual([]);
    });
});
