import { randomUUID } from "node:crypto";

export const EVENT_EXCHANGE = "hireflow.events" as const;

export const INTERVIEW_SCHEDULED_ROUTING_KEY = "interview.scheduled" as const;
export const APPLICATION_ACCEPTED_ROUTING_KEY = "application.accepted" as const;
export const APPLICATION_REJECTED_ROUTING_KEY = "application.rejected" as const;

export const INTERVIEW_SCHEDULED_EVENT_TYPE = "InterviewScheduled" as const;
export const APPLICATION_ACCEPTED_EVENT_TYPE = "ApplicationAccepted" as const;
export const APPLICATION_REJECTED_EVENT_TYPE = "ApplicationRejected" as const;

export interface InterviewScheduledPayload {
  applicationId: string;
  jobTitle: string;
  companyName: string;
  candidateUserId: string;
  scheduledAt: string;
  location?: string;
}

export interface ApplicationOutcomePayload {
  applicationId: string;
  jobTitle: string;
  companyName: string;
  candidateUserId: string;
}

export type DomainEventType =
  | typeof INTERVIEW_SCHEDULED_EVENT_TYPE
  | typeof APPLICATION_ACCEPTED_EVENT_TYPE
  | typeof APPLICATION_REJECTED_EVENT_TYPE;

export interface EventEnvelope<TType extends DomainEventType, TPayload> {
  eventId: string;
  type: TType;
  version: 1;
  occurredAt: string;
  payload: TPayload;
}

export type InterviewScheduledEvent = EventEnvelope<typeof INTERVIEW_SCHEDULED_EVENT_TYPE, InterviewScheduledPayload>;
export type ApplicationAcceptedEvent = EventEnvelope<typeof APPLICATION_ACCEPTED_EVENT_TYPE, ApplicationOutcomePayload>;
export type ApplicationRejectedEvent = EventEnvelope<typeof APPLICATION_REJECTED_EVENT_TYPE, ApplicationOutcomePayload>;

export function buildDomainEvent<TType extends DomainEventType, TPayload>(
  type: TType,
  payload: TPayload,
): EventEnvelope<TType, TPayload> {
  return {
    eventId: randomUUID(),
    type,
    version: 1,
    occurredAt: new Date().toISOString(),
    payload,
  };
}
