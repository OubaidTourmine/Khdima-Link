import type { NotificationType } from "../generated/prisma/enums.js";

export const EVENT_EXCHANGE = "hireflow.events" as const;

export const APPLICATION_CREATED_EVENT_TYPE = "ApplicationCreated" as const;
export const INTERVIEW_SCHEDULED_EVENT_TYPE = "InterviewScheduled" as const;
export const INTERVIEW_UPDATED_EVENT_TYPE = "InterviewUpdated" as const;
export const APPLICATION_ACCEPTED_EVENT_TYPE = "ApplicationAccepted" as const;
export const APPLICATION_REJECTED_EVENT_TYPE = "ApplicationRejected" as const;
export const MESSAGE_SENT_EVENT_TYPE = "MessageSent" as const;
export const MESSAGE_READ_EVENT_TYPE = "MessageRead" as const;

export const APPLICATION_CREATED_ROUTING_KEY = "application.created" as const;
export const INTERVIEW_SCHEDULED_ROUTING_KEY = "interview.scheduled" as const;
export const INTERVIEW_UPDATED_ROUTING_KEY = "interview.updated" as const;
export const APPLICATION_ACCEPTED_ROUTING_KEY = "application.accepted" as const;
export const APPLICATION_REJECTED_ROUTING_KEY = "application.rejected" as const;
export const MESSAGE_SENT_ROUTING_KEY = "message.sent" as const;
export const MESSAGE_READ_ROUTING_KEY = "message.read" as const;

export const EVENT_TYPES = {
    ApplicationCreated: APPLICATION_CREATED_EVENT_TYPE,
    InterviewScheduled: INTERVIEW_SCHEDULED_EVENT_TYPE,
    InterviewUpdated: INTERVIEW_UPDATED_EVENT_TYPE,
    ApplicationAccepted: APPLICATION_ACCEPTED_EVENT_TYPE,
    ApplicationRejected: APPLICATION_REJECTED_EVENT_TYPE,
    MessageSent: MESSAGE_SENT_EVENT_TYPE,
    MessageRead: MESSAGE_READ_EVENT_TYPE,
} as const;

export const ROUTING_KEYS = {
    ApplicationCreated: APPLICATION_CREATED_ROUTING_KEY,
    InterviewScheduled: INTERVIEW_SCHEDULED_ROUTING_KEY,
    InterviewUpdated: INTERVIEW_UPDATED_ROUTING_KEY,
    ApplicationAccepted: APPLICATION_ACCEPTED_ROUTING_KEY,
    ApplicationRejected: APPLICATION_REJECTED_ROUTING_KEY,
    MessageSent: MESSAGE_SENT_ROUTING_KEY,
    MessageRead: MESSAGE_READ_ROUTING_KEY,
} as const;

export type EventType = (typeof EVENT_TYPES)[keyof typeof EVENT_TYPES];

export interface EventEnvelope<TType extends EventType, TPayload> {
    eventId: string;
    type: TType;
    version: 1;
    occurredAt: string;
    payload: TPayload;
}

export interface ApplicationCreatedPayload {
    applicationId: string;
    jobId: string;
    jobTitle: string;
    companyName: string;
    candidateUserId: string;
    candidateName: string;
    recruiterUserIds: string[];
}

export interface InterviewScheduledPayload {
    applicationId: string;
    interviewId?: string;
    jobTitle: string;
    companyName: string;
    candidateUserId: string;
    scheduledAt: string;
    location?: string;
}

export interface InterviewUpdatedPayload extends InterviewScheduledPayload {}

export interface ApplicationOutcomePayload {
    applicationId: string;
    jobTitle: string;
    companyName: string;
    candidateUserId: string;
}

export interface MessageSentPayload {
    messageId: string;
    conversationId: string;
    senderUserId: string;
    senderName: string;
    recipientUserIds: string[];
    senderRole?: "CANDIDATE" | "RECRUITER";
    senderCompanyName?: string;
}

export interface MessageReadPayload {
    conversationId: string;
    readerUserId: string;
    readAt: string;
}

export type ApplicationCreatedEvent = EventEnvelope<typeof APPLICATION_CREATED_EVENT_TYPE, ApplicationCreatedPayload>;
export type InterviewScheduledEvent = EventEnvelope<typeof INTERVIEW_SCHEDULED_EVENT_TYPE, InterviewScheduledPayload>;
export type InterviewUpdatedEvent = EventEnvelope<typeof INTERVIEW_UPDATED_EVENT_TYPE, InterviewUpdatedPayload>;
export type ApplicationAcceptedEvent = EventEnvelope<typeof APPLICATION_ACCEPTED_EVENT_TYPE, ApplicationOutcomePayload>;
export type ApplicationRejectedEvent = EventEnvelope<typeof APPLICATION_REJECTED_EVENT_TYPE, ApplicationOutcomePayload>;
export type MessageSentEvent = EventEnvelope<typeof MESSAGE_SENT_EVENT_TYPE, MessageSentPayload>;
export type MessageReadEvent = EventEnvelope<typeof MESSAGE_READ_EVENT_TYPE, MessageReadPayload>;

export type NotificationEvent =
    | ApplicationCreatedEvent
    | InterviewScheduledEvent
    | InterviewUpdatedEvent
    | ApplicationAcceptedEvent
    | ApplicationRejectedEvent
    | MessageSentEvent
    | MessageReadEvent;

export type ValidationResult<T> =
    | { valid: true; value: T }
    | { valid: false; problems: string[] };

export interface BuiltNotification {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    data: Record<string, string>;
    sourceEventId: string;
}

type UnknownRecord = Record<string, unknown>;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

function isRecord(value: unknown): value is UnknownRecord {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.trim().length > 0;
}

function isIsoDateTime(value: unknown): value is string {
    if (typeof value !== "string") return false;
    const match = ISO_DATE_PATTERN.exec(value);
    if (!match || !Number.isFinite(Date.parse(value))) return false;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const daysByMonth = [31, isLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    const daysInMonth = daysByMonth[month - 1];
    return daysInMonth !== undefined && day >= 1 && day <= daysInMonth;
}

function addStringProblem(
    payload: UnknownRecord,
    field: string,
    path: string,
    problems: string[],
): void {
    if (typeof payload[field] !== "string") {
        problems.push(`${path}.${field} must be a string`);
    }
}

function addIdProblem(
    payload: UnknownRecord,
    field: string,
    path: string,
    problems: string[],
): void {
    if (!isNonEmptyString(payload[field])) {
        problems.push(`${path}.${field} must be a non-empty string`);
    }
}

function addIsoDateProblem(
    payload: UnknownRecord,
    field: string,
    path: string,
    problems: string[],
): void {
    if (!isIsoDateTime(payload[field])) {
        problems.push(`${path}.${field} must be an ISO 8601 date-time with a timezone`);
    }
}

function addStringArrayProblems(
    payload: UnknownRecord,
    field: string,
    path: string,
    problems: string[],
): void {
    const value = payload[field];
    if (!Array.isArray(value) || value.length === 0) {
        problems.push(`${path}.${field} must be a non-empty array of non-empty strings`);
        return;
    }
    value.forEach((item, index) => {
        if (!isNonEmptyString(item)) {
            problems.push(`${path}.${field}[${index}] must be a non-empty string`);
        }
    });
}

function validatePayload(type: EventType, payload: unknown): string[] {
    const problems: string[] = [];
    if (!isRecord(payload)) return ["payload must be an object"];

    switch (type) {
        case APPLICATION_CREATED_EVENT_TYPE:
            for (const field of ["applicationId", "jobId", "candidateUserId"]) {
                addIdProblem(payload, field, "payload", problems);
            }
            for (const field of ["jobTitle", "companyName", "candidateName"]) {
                addStringProblem(payload, field, "payload", problems);
            }
            addStringArrayProblems(payload, "recruiterUserIds", "payload", problems);
            break;
        case INTERVIEW_SCHEDULED_EVENT_TYPE:
        case INTERVIEW_UPDATED_EVENT_TYPE:
            for (const field of ["applicationId", "candidateUserId"]) {
                addIdProblem(payload, field, "payload", problems);
            }
            if (payload.interviewId !== undefined) addIdProblem(payload, "interviewId", "payload", problems);
            for (const field of ["jobTitle", "companyName"]) {
                addStringProblem(payload, field, "payload", problems);
            }
            addIsoDateProblem(payload, "scheduledAt", "payload", problems);
            if (payload.location !== undefined && typeof payload.location !== "string") {
                problems.push("payload.location must be a string when provided");
            }
            break;
        case APPLICATION_ACCEPTED_EVENT_TYPE:
        case APPLICATION_REJECTED_EVENT_TYPE:
            for (const field of ["applicationId", "candidateUserId"]) {
                addIdProblem(payload, field, "payload", problems);
            }
            for (const field of ["jobTitle", "companyName"]) {
                addStringProblem(payload, field, "payload", problems);
            }
            break;
        case MESSAGE_SENT_EVENT_TYPE: {
            for (const field of ["messageId", "conversationId"]) {
                addIdProblem(payload, field, "payload", problems);
            }
            if (typeof payload.senderUserId !== "string" || !UUID_PATTERN.test(payload.senderUserId)) {
                problems.push("payload.senderUserId must be a UUID string");
            }
            addStringProblem(payload, "senderName", "payload", problems);
            addStringArrayProblems(payload, "recipientUserIds", "payload", problems);
            if (
                payload.senderRole !== undefined
                && payload.senderRole !== "CANDIDATE"
                && payload.senderRole !== "RECRUITER"
            ) {
                problems.push("payload.senderRole must be CANDIDATE or RECRUITER when provided");
            }
            if (payload.senderCompanyName !== undefined && typeof payload.senderCompanyName !== "string") {
                problems.push("payload.senderCompanyName must be a string when provided");
            }
            if (
                isNonEmptyString(payload.senderUserId)
                && Array.isArray(payload.recipientUserIds)
                && payload.recipientUserIds.includes(payload.senderUserId)
            ) {
                problems.push("payload.recipientUserIds must not contain senderUserId");
            }
            break;
        }
        case MESSAGE_READ_EVENT_TYPE:
            for (const field of ["conversationId", "readerUserId"]) {
                addIdProblem(payload, field, "payload", problems);
            }
            addIsoDateProblem(payload, "readAt", "payload", problems);
            break;
    }

    return problems;
}

const EVENT_TYPE_SET = new Set<string>(Object.values(EVENT_TYPES));

export function validateNotificationEvent(input: unknown): ValidationResult<NotificationEvent> {
    try {
        if (!isRecord(input)) {
            return { valid: false, problems: ["event must be an object"] };
        }

        const problems: string[] = [];
        if (typeof input.eventId !== "string" || !UUID_PATTERN.test(input.eventId)) {
            problems.push("eventId must be a UUID string");
        }

        if (typeof input.type !== "string" || !EVENT_TYPE_SET.has(input.type)) {
            problems.push("type must be a supported event type");
        }

        if (input.version !== 1) {
            problems.push("version must be 1");
        }

        if (!isIsoDateTime(input.occurredAt)) {
            problems.push("occurredAt must be an ISO 8601 date-time with a timezone");
        }

        if (typeof input.type === "string" && EVENT_TYPE_SET.has(input.type)) {
            problems.push(...validatePayload(input.type as EventType, input.payload));
        } else if (!isRecord(input.payload)) {
            problems.push("payload must be an object");
        }

        if (problems.length > 0) {
            return { valid: false, problems };
        }

        return { valid: true, value: input as unknown as NotificationEvent };
    } catch {
        return { valid: false, problems: ["event could not be validated"] };
    }
}

export function buildNotification(event: NotificationEvent): BuiltNotification[] {
    const sourceEventId = event.eventId;

    switch (event.type) {
        case APPLICATION_CREATED_EVENT_TYPE:
            return event.payload.recruiterUserIds.map((userId) => ({
                userId,
                type: "NEW_APPLICATION",
                title: "New Application",
                body: `${event.payload.candidateName} applied for ${event.payload.jobTitle}.`,
                data: {
                    applicationId: event.payload.applicationId,
                    jobId: event.payload.jobId,
                    candidateUserId: event.payload.candidateUserId,
                },
                sourceEventId,
            }));
        case INTERVIEW_SCHEDULED_EVENT_TYPE:
        case INTERVIEW_UPDATED_EVENT_TYPE: {
            const updated = event.type === INTERVIEW_UPDATED_EVENT_TYPE;
            return [{
                userId: event.payload.candidateUserId,
                type: updated ? "INTERVIEW_UPDATED" : "INTERVIEW_SCHEDULED",
                title: updated ? "Interview Updated" : "Interview Scheduled",
                body: updated
                    ? `Your interview for ${event.payload.jobTitle} at ${event.payload.companyName} has been updated.`
                    : `Your interview for ${event.payload.jobTitle} at ${event.payload.companyName} has been scheduled.`,
                data: {
                    applicationId: event.payload.applicationId,
                    ...(event.payload.interviewId === undefined ? {} : { interviewId: event.payload.interviewId }),
                    scheduledAt: event.payload.scheduledAt,
                    ...(event.payload.location === undefined ? {} : { location: event.payload.location }),
                },
                sourceEventId,
            }];
        }
        case APPLICATION_ACCEPTED_EVENT_TYPE:
        case APPLICATION_REJECTED_EVENT_TYPE:
            return [];
        case MESSAGE_SENT_EVENT_TYPE:
            return event.payload.recipientUserIds.map((userId) => ({
                userId,
                type: "NEW_MESSAGE",
                title: "New Message",
                body: event.payload.senderRole === "RECRUITER" && event.payload.senderCompanyName
                    ? `${event.payload.senderName} from ${event.payload.senderCompanyName} sent you a message.`
                    : `${event.payload.senderName} sent you a message.`,
                data: {
                    conversationId: event.payload.conversationId,
                    messageId: event.payload.messageId,
                },
                sourceEventId,
            }));
        case MESSAGE_READ_EVENT_TYPE:
            return [];
    }
}
