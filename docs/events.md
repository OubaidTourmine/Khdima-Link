# HireFlow event contracts

This document defines the version 1 event contract used between HireFlow
services. Event transport is a durable RabbitMQ topic exchange named
`hireflow.events`. This document specifies the contract only; it does not add
broker code or consumers.

## Envelope

Every event uses this envelope:

| Field | Type | Meaning |
| --- | --- | --- |
| `eventId` | UUID string | Stable identity for this logical event, reused on redelivery. |
| `type` | `EventType` string | One of the event type strings below. |
| `version` | literal `1` | Contract version. |
| `occurredAt` | ISO 8601 string with timezone | Time the event occurred. |
| `payload` | event-specific object | Data needed by consumers. |

All payload IDs are strings. Producers should publish one envelope for each
domain event and preserve its `eventId` when retrying delivery.

## Exchange and routing keys

| Constant | Value |
| --- | --- |
| `EVENT_EXCHANGE` | `hireflow.events` (topic, durable) |
| `APPLICATION_CREATED_ROUTING_KEY` | `application.created` |
| `INTERVIEW_SCHEDULED_ROUTING_KEY` | `interview.scheduled` |
| `APPLICATION_ACCEPTED_ROUTING_KEY` | `application.accepted` |
| `APPLICATION_REJECTED_ROUTING_KEY` | `application.rejected` |
| `MESSAGE_SENT_ROUTING_KEY` | `message.sent` |
| `MESSAGE_READ_ROUTING_KEY` | `message.read` |

## Events

### `ApplicationCreated`

Routing key: `application.created`  
Publisher: Hiring  
Consumer: Notification Service

| Payload field | Type | Description |
| --- | --- | --- |
| `applicationId` | string | Application identifier. |
| `jobId` | string | Job identifier. |
| `jobTitle` | string | Job title at event time. |
| `companyName` | string | Company name at event time. |
| `candidateUserId` | string | Identity user ID of the applicant. |
| `candidateName` | string | Applicant display name. |
| `recruiterUserIds` | non-empty `string[]` | Recruiters who should receive the notification. |

Notification mapping: one `APPLICATION_SUBMITTED` notification per recruiter.
Title: `New application`. Body: `{candidateName} applied for {jobTitle} at
{companyName}`. Data: `applicationId`, `jobId`, and `candidateUserId`.

### `InterviewScheduled`

Routing key: `interview.scheduled`  
Publisher: Hiring  
Consumer: Notification Service

| Payload field | Type | Description |
| --- | --- | --- |
| `applicationId` | string | Application identifier. |
| `jobTitle` | string | Job title at event time. |
| `companyName` | string | Company name at event time. |
| `candidateUserId` | string | Identity user ID of the applicant. |
| `scheduledAt` | ISO 8601 string with timezone | Interview start time. |
| `location` | optional string | Interview location or meeting link. |

Notification mapping: one `INTERVIEW_SCHEDULED` notification for the candidate.
Title: `Interview scheduled`. Body: `Your interview for {jobTitle} at
{companyName} is scheduled for {scheduledAt}`. Data: `applicationId` and,
when present, `location`.

### `ApplicationAccepted`

Routing key: `application.accepted`  
Publisher: Hiring  
Consumer: Notification Service

| Payload field | Type | Description |
| --- | --- | --- |
| `applicationId` | string | Application identifier. |
| `jobTitle` | string | Job title at event time. |
| `companyName` | string | Company name at event time. |
| `candidateUserId` | string | Identity user ID of the applicant. |

Notification mapping: one `APPLICATION_ACCEPTED` notification for the
candidate. Title: `Application accepted`. Body: `Your application for
{jobTitle} at {companyName} was accepted`. Data: `applicationId`.

### `ApplicationRejected`

Routing key: `application.rejected`  
Publisher: Hiring  
Consumer: Notification Service

| Payload field | Type | Description |
| --- | --- | --- |
| `applicationId` | string | Application identifier. |
| `jobTitle` | string | Job title at event time. |
| `companyName` | string | Company name at event time. |
| `candidateUserId` | string | Identity user ID of the applicant. |

Notification mapping: one `APPLICATION_REJECTED` notification for the
candidate. Title: `Application update`. Body: `Your application for {jobTitle}
at {companyName} was not accepted`. Data: `applicationId`.

### `MessageSent`

Routing key: `message.sent`  
Publisher: Communication  
Consumer: Notification Service

| Payload field | Type | Description |
| --- | --- | --- |
| `messageId` | string | Message identifier. |
| `conversationId` | string | Conversation identifier. |
| `senderUserId` | string | Identity user ID of the sender. |
| `senderName` | string | Sender display name. |
| `recipientUserIds` | non-empty `string[]` | Recipients; must not contain `senderUserId`. |
| `preview` | string, at most 100 characters | Message preview safe for notification display. |

Notification mapping: one `NEW_MESSAGE` notification per recipient. Title:
`New message from {senderName}`. Body: `{senderName}: {preview}`. Data:
`conversationId` and `messageId`.

### `MessageRead`

Routing key: `message.read`  
Publisher: Communication  
Consumer: none in v1

| Payload field | Type | Description |
| --- | --- | --- |
| `conversationId` | string | Conversation identifier. |
| `readerUserId` | string | Identity user ID of the reader. |
| `readAt` | ISO 8601 string with timezone | Time the conversation was read. |

Notification Service consumes nothing for `MessageRead` in v1 and creates no
notification.

## Notification idempotency

The Notification Service uses `eventId` as `sourceEventId`. Its database unique
constraint on `(sourceEventId, userId)` prevents redelivery from creating a
second notification for the same recipient. Producers must reuse the same
`eventId` when retrying a logical event; they must not generate a new event ID
for each delivery attempt.

## Versioning

The envelope `version` is `1` for these contracts. Consumers should ignore
unknown optional fields so producers can add optional fields compatibly without
changing the version. Removing or renaming fields, changing a field's meaning or
type, or changing recipient/notification semantics is breaking and requires a
new contract version. A new event type is added as a separately documented
contract and is not treated as a change to an existing event's payload.
