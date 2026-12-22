# Communication events

Communication publishes `MessageSent` to the durable topic exchange `hireflow.events`
with routing key `message.sent`. The envelope uses a fresh UUID `eventId`,
`version: 1`, and an ISO 8601 `occurredAt` timestamp.

The payload contains `messageId` and `conversationId` as strings, the sender UUID
(`senderUserId`), `senderName`, one UUID in `recipientUserIds` for the other
participant, and `senderRole` (`CANDIDATE` or `RECRUITER`). Recruiter events may
include `senderCompanyName` when Company+Jobs lookup succeeds. The event does not
contain message text or a preview.

Publishing happens after the message is saved, the room broadcast is attempted, and
the Socket.IO acknowledgement is sent. Display-name failures use `A candidate` or
`A recruiter`; missing recipient UUIDs skip the event. Company lookup failure omits
`senderCompanyName`. RabbitMQ is best effort: Communication has no transactional
outbox, so a broker outage can lose a notification event without failing the chat
send. Set `RABBITMQ_URL` to enable publishing.
