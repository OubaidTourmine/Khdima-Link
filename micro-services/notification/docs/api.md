# Notification Service API

Notification routes support two authentication modes, selected by
`NOTIFICATION_AUTH_MODE`:

- When `NOTIFICATION_AUTH_MODE=bearer`, send `Authorization: Bearer <access token>`.
  The service verifies the token; both user ID and role come from its verified
  claims. Any `x-user-role` header is ignored.
- In the default mode, the service trusts `x-user-id` and `x-user-role` only when
  they are supplied by a trusted gateway that overwrites client-supplied values.

In default gateway mode, the required headers are:

| Header | Required value |
| --- | --- |
| `x-user-id` | Identity user's UUID. |
| `x-user-role` | Exact Identity role `CANDIDATE` or `RECRUITER`, matching the route group. |

In gateway mode, missing or invalid `x-user-id` returns
`401 {"error":"Unauthorized"}`. A missing or mismatched role returns
`403 {"error":"Forbidden"}`. In bearer mode, invalid/missing tokens return 401;
a missing or mismatched verified role returns 403. Rows are always scoped by
user ID and the notification types allowed for the route role. A row outside
that scope returns the same `404 {"error":"Notification not found"}` as a
nonexistent row.

The gateway's public prefixes are `/micro-services/notification/notifications/candidate/`
and `/micro-services/notification/notifications/recruiter/`. The suffixes below
are relative to each prefix.

| Role | Method and route | Response |
| --- | --- | --- |
| Candidate | `GET /` | `200 {"items":[NotificationItem],"nextCursor":"<uuid>"}`; `nextCursor` is `null` at the end. Query: `limit` defaults to 20 and accepts 1–50, `cursor` is the prior page's item ID, and `unread=true` filters unread rows. |
| Candidate | `GET /unread-count` | `200 {"count":number}` |
| Candidate | `POST /read-all` | `200 {"updated":number}` |
| Candidate | `PATCH /:id/read` | `200 NotificationItem` |
| Recruiter | `GET /` | `200 {"items":[NotificationItem],"nextCursor":"<uuid>"}`; same query options as candidate list. |
| Recruiter | `GET /unread-count` | `200 {"count":number}` |
| Recruiter | `POST /read-all` | `200 {"updated":number}` |
| Recruiter | `PATCH /:id/read` | `200 NotificationItem` |

`NotificationItem` is `{ id, type, title, body, data, readAt, createdAt }`.
It never contains `userId` or `sourceEventId`. An invalid limit, unread value,
or cursor returns `400 {"error":"..."}`.

## Notification types

| Role | Type | Title | Body |
| --- | --- | --- | --- |
| Recruiter | `NEW_APPLICATION` | `New Application` | `{candidateName} applied for {jobTitle}.` |
| Candidate | `INTERVIEW_SCHEDULED` | `Interview Scheduled` | `Your interview for {jobTitle} at {companyName} has been scheduled.` |
| Candidate | `INTERVIEW_UPDATED` | `Interview Updated` | `Your interview for {jobTitle} at {companyName} has been updated.` |
| Candidate and recruiter | `NEW_MESSAGE` | `New Message` | `{senderName} from {senderCompanyName} sent you a message.` for a recruiter sender with a company name; otherwise `{senderName} sent you a message.` |
