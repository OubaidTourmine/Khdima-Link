# Hiring domain events

Hiring publishes best-effort domain events to the durable `hireflow.events` topic
exchange. Each envelope is created with a fresh UUID `eventId`, `version: 1`, and
an ISO `occurredAt` timestamp. There is no transactional outbox or retry queue in
Hiring; a broker outage can lose a notification event, while an already persisted
Hiring mutation remains successful.

## Notification events

| Routing key | Type | Payload |
| --- | --- | --- |
| `application.created` | `ApplicationCreated` | `applicationId`, `jobId`, `jobTitle`, `companyName`, `candidateUserId`, `candidateName`, `recruiterUserIds` |
| `interview.scheduled` | `InterviewScheduled` | `applicationId`, `interviewId`, `jobTitle`, `companyName`, `candidateUserId`, `scheduledAt`, optional `location` |
| `interview.updated` | `InterviewUpdated` | Same fields as `InterviewScheduled` |

All IDs in these event payloads are strings. Application and interview records use
integer IDs internally, converted to strings when events are built. Candidate and
recruiter identity IDs are UUID strings.

Application creation is persisted before notification enrichment and publishing.
Hiring gets recruiter recipients, and fallback job metadata, from the internal
Company+Jobs notification-summary endpoint. The stored application title and
company snapshots take precedence. Candidate display names come from Identity;
if the lookup fails, the event uses `A candidate`. If recruiter recipients cannot
be resolved or the list is empty, Hiring logs the application ID and does not
publish. Enrichment and publishing are best effort and do not hold the apply
response open.

Interview scheduling publishes after the interview transaction commits. Editing a
scheduled interview publishes `interview.updated` only when its persisted start
instant or effective meeting location changes. No event is emitted for a no-op
edit or completion/status changes. Each update receives a new `eventId`, so distinct
edits to one interview remain distinct events.

## Existing decision events

Hiring continues to publish `application.accepted` and `application.rejected` with
the existing `ApplicationAccepted` and `ApplicationRejected` payloads. Their
behavior is unchanged by this notification integration.
