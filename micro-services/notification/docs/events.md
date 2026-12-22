# Notification Event Contracts

Events use the durable topic exchange `hireflow.events` and the envelope
`{ eventId, type, version: 1, occurredAt, payload }`. `eventId` is the unique
source event UUID. Notification idempotency uses that value as `sourceEventId`,
so separate updates to one interview remain separate events and notifications.

Notification Service consumes these four routing keys:

| Routing key | Event type | Recipient and notification |
| --- | --- | --- |
| `application.created` | `ApplicationCreated` | One `NEW_APPLICATION` for each `recruiterUserIds` entry. Title: `New Application`. Body: `{candidateName} applied for {jobTitle}.` Data: `applicationId`, `jobId`, `candidateUserId`. |
| `interview.scheduled` | `InterviewScheduled` | One `INTERVIEW_SCHEDULED` for `candidateUserId`. Title: `Interview Scheduled`. Body: `Your interview for {jobTitle} at {companyName} has been scheduled.` Data: `applicationId`, optional `interviewId`, `scheduledAt`, optional `location`. |
| `interview.updated` | `InterviewUpdated` | One `INTERVIEW_UPDATED` for `candidateUserId`. Title: `Interview Updated`. Body: `Your interview for {jobTitle} at {companyName} has been updated.` Data has the same fields as `InterviewScheduled`. |
| `message.sent` | `MessageSent` | One `NEW_MESSAGE` for each `recipientUserIds` entry. Title: `New Message`. Data: `conversationId`, `messageId`. `preview` is not included in the notification body or data. |

`InterviewScheduled` and `InterviewUpdated` carry `applicationId`, `jobTitle`,
`companyName`, `candidateUserId`, `scheduledAt`, optional `interviewId`, and
optional `location`.

`MessageSent` carries `messageId`, `conversationId`, `senderUserId`,
`senderName`, non-empty `recipientUserIds`, and `preview` (at most 100
characters). Optional `senderRole` is `CANDIDATE` or `RECRUITER`; optional
`senderCompanyName` supplies recruiter company context. A recruiter sender with
`senderCompanyName` produces `{senderName} from {senderCompanyName} sent you a
message.` Otherwise the body is `{senderName} sent you a message.`

Hiring still publishes `application.accepted` and `application.rejected` in its
current implementation. Notification explicitly unbinds those routing keys,
acknowledges any such deliveries that are already in flight, and creates no
notification for them.
