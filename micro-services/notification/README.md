# Notification Service Guide

This guide documents the notification service for frontend developers, API gateway owners, and DevOps. It covers the implemented TypeScript API, its authentication assumptions, live updates, RabbitMQ event inputs, persistence, configuration, and the current deployment state.

> **Docker Compose** builds the TypeScript service, uses the shared PostgreSQL server `khdimalinkdb` and RabbitMQ, and applies Prisma migrations before starting Node. Set unique URL-safe values for `NOTIFICATION_DB_PASSWORD` and `RABBITMQ_PASSWORD` in the root `.env` along with the Identity public key. Use `docker compose up --build -d notification` to start the service and its dependencies.

### Upgrading from the dedicated PostgreSQL container

Run `make migrate-notification` from the repository root **before** the first `make` after upgrading. Keep the same Compose project name and original passwords. The command pauses Notification, copies its database into `khdimalinkdb`, checks the notification count, and starts the service. Recreating the shared database container may briefly interrupt other services. The old volume remains available. The command refuses to overwrite populated tables.

Fresh installations only need `make`. For an existing shared cluster that never had a dedicated notification volume, run `docker compose up -d --wait khdimalinkdb` and then `docker compose exec -T khdimalinkdb bash /docker-entrypoint-initdb.d/10-company-db.sh --notification-only` before `make`. The default database is `khdimalink_notification` and its owner is `notification`.


## What this service does

The TypeScript service stores per-user notifications in PostgreSQL. It creates them from supported domain events consumed from RabbitMQ, exposes REST endpoints for a user's notification list and read state, and emits newly created notifications over Socket.IO to connected users. The browser/API caller does not create notifications directly through a public POST endpoint.

The service has no user table or foreign key to the identity service. A notification is associated with a user by the user's UUID string. Compose verifies Identity access tokens for REST and Socket.IO.

## REST API

In Compose, use `/micro-services/notification/notifications` with `Authorization: Bearer <access-token>` and the Socket.IO path `/micro-services/notification/socket.io`. Nginx strips client-supplied `x-user-id`. The service uses `NOTIFICATION_AUTH_MODE=bearer`. The trusted-header examples below apply only to standalone deployments behind an authenticating gateway.

For local TypeScript-service development, the base URL is `http://localhost:<PORT>` (the example config uses port `3004`).

### `GET /notifications`

Returns the current user's notifications, newest first. Optional query parameters:

| Parameter | Default | Meaning |
| --- | --- | --- |
| `limit` | `20` | Page size, integer from 1 through 50. |
| `cursor` | absent | Notification ID returned from the preceding page's `nextCursor`. |
| `unread` | `false` | Set to the literal `true` to list only unread items. If present with any other value, the request is rejected. |

Example: `GET /notifications?limit=20&unread=true`.

Response (`200`):

```json
{
  "items": [
    {
      "id": "a4c7d13a-1690-47f2-b113-80106c52a277",
      "type": "NEW_MESSAGE",
      "title": "New message from Ada Lovelace",
      "body": "Ada Lovelace: Could we talk tomorrow?",
      "data": {
        "conversationId": "f48a746c-3050-4e89-b438-5887de8e31da",
        "messageId": "6b1c1fc1-8e9f-4b32-a6e4-574e015ffbb2"
      },
      "readAt": null,
      "createdAt": "2026-12-11T12:30:00.000Z"
    }
  ],
  "nextCursor": null
}
```

`data` may be `null` for records without associated data, and `readAt` is `null` until read. Timestamps are serialized as ISO date-time strings. `nextCursor` is a notification ID when another page exists, otherwise `null`. To fetch the next page, pass that ID as `cursor`, keeping other filters (especially `unread`) the same. Ordering is descending by `createdAt`, then descending by `id`; the cursor item itself is skipped. Cursors must identify an existing notification belonging to this user and, when filtering unread, one that is still unread. An invalid, missing, foreign user's, or filter-incompatible cursor returns `400`.

### `GET /notifications/unread-count`

Returns the user's current unread count.

```json
{ "count": 3 }
```

### `PATCH /notifications/:id/read`

Marks one notification as read and returns the resulting notification object (same item fields as list). The ID must be a UUID belonging to the authenticated user. If already read, the existing item is returned unchanged, making the operation idempotent. Invalid-format and nonexistent/other-user IDs both return `404` to avoid disclosing ownership.

No request body is needed. Example: `PATCH /notifications/a4c7d13a-1690-47f2-b113-80106c52a277/read`.

### `POST /notifications/read-all`

Marks all currently unread notifications for the user as read. No request body is needed.

```json
{ "updated": 3 }
```

`updated` is the number of rows changed by this request; repeated calls can return zero.

### Authentication example

This is the **internal gateway-to-service** request shape, not a browser credential pattern:

```http
GET /notifications?limit=20 HTTP/1.1
Host: notification-service:3000
x-user-id: a4c7d13a-1690-47f2-b113-80106c52a277
```

The gateway must derive the UUID from a verified session/token and overwrite or strip any caller-supplied `x-user-id`. The notification REST middleware only validates UUID syntax. A missing or malformed header returns `401` with `{ "error": "Unauthorized" }`.

### Validation and errors

Expected application errors use `{ "error": "..." }` JSON:

| Status | When |
| --- | --- |
| `400` | Invalid `limit`, non-`true` `unread`, non-string cursor, or UUID cursor that is not usable for this user's current filter. |
| `401` | Missing/malformed `x-user-id`. |
| `404` | Invalid-format or not-owned notification ID on the mark-one-read route. |
| `500` | Unexpected service/database failure; response is generic `{ "error": "Internal server error" }`. |

Express 5 forwards rejected async route handlers into the common error handler. Internal errors are logged server-side. `Content-Type: application/json` is expected for JSON request bodies, although these four routes currently do not require a body.

## Live updates with Socket.IO

Socket.IO is attached to the same HTTP server and port as REST. The default Socket.IO path is `/socket.io/`. The socket server validates a HireFlow access token signed with EdDSA by the identity service. The expected issuer is `hireflow-identity`; the token must contain `sub` and `exp`, and `sub` must be a UUID.

Pass the token using Socket.IO's `auth` payload (recommended):

```js
import { io } from "socket.io-client";

const socket = io(NOTIFICATION_BASE_URL, {
  auth: { token: accessToken }
});

socket.on("notification:new", (notification) => {
  // Add/merge this item in the UI and refresh the unread count as needed.
});
```

An `Authorization: Bearer <token>` handshake header is also accepted where the client/runtime supports it. Missing, invalid, expired, wrong-issuer, wrong-algorithm, or malformed-subject tokens fail the handshake with `Unauthorized`. The server joins accepted connections to a private `user:<sub>` room. The service emits only; it defines no client socket commands and no `notification:read` event. Read state must be changed through REST.

Event name: `notification:new`.

Payload:

```json
{
  "id": "a4c7d13a-1690-47f2-b113-80106c52a277",
  "type": "NEW_APPLICATION",
  "title": "New application",
  "body": "Ada Lovelace applied for Engineer at Acme",
  "data": {
    "applicationId": "f48a746c-3050-4e89-b438-5887de8e31da",
    "jobId": "e1f70632-5228-4380-b80f-a693d32f4afd",
    "candidateUserId": "22f1406e-46f6-4e7b-93eb-f6d79389cd33"
  },
  "readAt": null,
  "createdAt": "2026-12-11T12:30:00.000Z"
}
```

The payload has the same fields as a notification list item. Socket.IO delivery is a live hint, not a durable queue for the browser: disconnected clients do not receive missed events. On connect/reconnect, fetch the REST list and unread count to reconcile state. A consumer replica emits to sockets connected to that same process only; a multi-replica deployment needs a shared Socket.IO adapter (for example, Redis) or sticky/single-instance routing. No shared adapter is configured here.

`CORS_ORIGIN` configures Socket.IO's allowed origin. It does not configure Express REST CORS middleware (none is currently installed). In a same-origin gateway setup this is usually fine; cross-origin REST access requires an explicit proxy/CORS decision.

## Notification types and `data`

`type` is one of the persisted Prisma enum values:

| Type | Typical recipient | `data` keys |
| --- | --- | --- |
| `NEW_APPLICATION` | Recruiters listed on an application-created event | `applicationId`, `jobId`, `candidateUserId` |
| `INTERVIEW_SCHEDULED` | Candidate | `applicationId`, `scheduledAt`, optional `interviewId` and `location` |
| `INTERVIEW_UPDATED` | Candidate | `applicationId`, `scheduledAt`, optional `interviewId` and `location` |
| `APPLICATION_SHORTLISTED` | Candidate | `applicationId` |
| `COMPANY_INVITATION_CREATED` | Invited recruiter | `companyId`, `invitationId` |
| `COMPANY_MEMBER_REMOVED` | Removed recruiter | `companyId`, `membershipId` |
| `APPLICATION_ACCEPTED` | Candidate | `applicationId` |
| `APPLICATION_REJECTED` | Candidate | `applicationId` |
| `NEW_MESSAGE` | Message recipients | `conversationId`, `messageId` |

Frontend code should branch on `type` and use identifiers in `data` for navigation/deep links. Treat `title` and `body` as display text; avoid parsing them to recover IDs. `data` is a JSON object of string values for notifications created by the current event builder, but it is typed as nullable JSON in storage/response for forward compatibility.

## Event inputs (service-to-service)

Notifications are created by consuming RabbitMQ messages, not REST writes. The consumer listens to durable topic exchange `hireflow.events` and queue `notification.events`, bound to:

| `type` | Routing key | Notifications created |
| --- | --- | --- |
| `ApplicationCreated` | `application.created` | One `NEW_APPLICATION` per `recruiterUserIds` entry |
| `InterviewScheduled` | `interview.scheduled` | One `INTERVIEW_SCHEDULED` for `candidateUserId` |
| `InterviewUpdated` | `interview.updated` | One `INTERVIEW_UPDATED` for `candidateUserId` |
| `ApplicationShortlisted` | `application.shortlisted` | One `APPLICATION_SHORTLISTED` for `candidateUserId` |
| `CompanyInvitationCreated` | `company.invitation.created` | One `COMPANY_INVITATION_CREATED` for `recruiterUserId` |
| `CompanyMemberRemoved` | `company.member.removed` | One `COMPANY_MEMBER_REMOVED` for `recruiterUserId` |
| `ApplicationAccepted` | `application.accepted` | One `APPLICATION_ACCEPTED` for `candidateUserId` |
| `ApplicationRejected` | `application.rejected` | One `APPLICATION_REJECTED` for `candidateUserId` |
| `MessageSent` | `message.sent` | One `NEW_MESSAGE` per `recipientUserIds` entry |

Hiring publishes shortlisted, accepted and rejected outcomes from the committed application. Each payload contains `applicationId`, `candidateUserId`, `jobTitle` and `companyName`. Both the status endpoint and completed interview decisions use the same publisher. Every allowed transition to rejection produces the same event. A legacy application without a candidate Identity UUID has no addressable inbox.

Company & Jobs publishes `companyId`, `companyName`, `recruiterUserId` and either `invitationId` or `membershipId`. [Pre-registration invitations](../company-jobs/README.md#recruiter-invitations) wait for a verified recruiter. Only an owner removing another member produces a removal notification. The recruiter's inbox remains accessible through their Identity account after membership ends. These events exclude CVs, notes and email addresses.

Apply the `20261220200000_notification_events` migrations in Notification, Company & Jobs and Hiring and regenerate their Prisma clients. Deploy the matching Identity lookup and Notification consumer before the producers. Configure `RABBITMQ_URL` on all three services as in Compose. Hiring stores a pending UUID on the status history row and retries unconfirmed outcomes every 10 seconds. Company & Jobs uses its leased membership outbox with separate RabbitMQ and Hiring destinations. The RabbitMQ path runs independently of `MEMBERSHIP_OUTBOX_ENABLED`. Both publishers reuse the original event ID on retry. Only new `(sourceEventId, userId)` rows emit `notification:new`.

### Disposable notification test

Run from the repository root with the normal Compose environment and a fresh project name. The test creates accounts, companies, applications and CVs, then replays events. Use an isolated broker and disposable volumes.

```sh
export IDENTITY_DB=khdimalink_identity_test COMPANY_DB=khdimalink_company_jobs_test
export HIRING_DB=khdimalink_hiring_test COMMUNICATION_DB=khdimalink_communication_test
export NOTIFICATION_DB=khdimalink_notification_test GOOGLE_CLIENT_ID=local-test
docker compose -p khdimalink-notification-test -f compose.yaml up -d --build --wait identity company-jobs hiring communication notification
docker compose -p khdimalink-notification-test -f compose.yaml exec -T notification node --input-type=module < scripts/test-notification-events.mjs
docker compose -p khdimalink-notification-test -f compose.yaml down --volumes
```

### Envelope and retries

`MessageRead` is recognized and validated by the contract code, but is not bound to this consumer queue and intentionally builds no notification. Producers should publish a version-1 envelope like:

```json
{
  "eventId": "ec3491a4-6ca1-4698-b13f-b80dffbe7237",
  "type": "MessageSent",
  "version": 1,
  "occurredAt": "2026-12-11T12:30:00.000Z",
  "payload": {
    "messageId": "6b1c1fc1-8e9f-4b32-a6e4-574e015ffbb2",
    "conversationId": "f48a746c-3050-4e89-b438-5887de8e31da",
    "senderUserId": "22f1406e-46f6-4e7b-93eb-f6d79389cd33",
    "senderName": "Ada Lovelace",
    "recipientUserIds": ["a4c7d13a-1690-47f2-b113-80106c52a277"],
    "preview": "Could we talk tomorrow?"
  }
}
```

The envelope requires a UUID `eventId`, exact supported `type`, numeric `version: 1`, and timezone-qualified ISO 8601 `occurredAt`. Payloads are validated per event in `src/events/contracts.ts`. ID-like fields are required to be non-empty strings (the envelope event ID itself is UUID-checked); user IDs should in practice be UUIDs. `MessageSent.preview` must be a string of at most 100 Unicode code points, and recipient IDs cannot include the sender. `recipientUserIds` and `recruiterUserIds` must be nonempty arrays. Keep event schemas and routing keys coordinated with producing services.

### Delivery, retries, and deduplication

- Messages are consumed with manual acknowledgements and prefetch 10.
- Malformed JSON or invalid contracts are rejected without requeue (`nack`); with the configured dead-letter exchange they go to `notification.events.dlq`.
- Database/processing failures are republished to `notification.events.retry` with an incremented `x-retry-count`, acknowledged from the source queue, and retried after the queue's 5 second TTL. Up to three republish attempts are made; exhausted failures are dead-lettered.
- If retry publishing fails, the original message is nacked/requeued.
- A unique database key on `(sourceEventId, userId)` makes a repeated event for a recipient idempotent. Duplicate recipients/results are skipped. Use globally unique event IDs and do not reuse an event ID for a different logical event.
- The consumer reconnects to RabbitMQ with exponential backoff (1 second up to 30 seconds) and resets the delay after a stable 30 second connection.

RabbitMQ topology names are asserted by the service. The broker must permit declaring/binding the durable exchange and queues, and producers must publish persistent messages to the named exchange/routing keys for durable delivery expectations.

## Persistence and pagination details

Prisma schema: `prisma/schema.prisma`; initial SQL migration: `prisma/migrations/20261208172616_init_notification/migration.sql`. The `Notification` table stores `id`, `userId`, enum `type`, display `title`/`body`, optional JSON `data`, nullable `readAt`, `sourceEventId`, and `createdAt`. There is a unique `(sourceEventId, userId)` index and indexes for `(userId, createdAt)` and `(userId, readAt)`. Mark-read operations are scoped to the owning user in SQL updates.

There is no delete/archive endpoint or retention job in this service today. Plan database retention separately if required. Since events are generated once per recipient and a database unique constraint is per source event and recipient, a single source event should not intentionally create two notifications for one user.

## Health and metrics

| Path | Purpose | Behavior |
| --- | --- | --- |
| `GET /health` | Readiness/dependency status | Queries PostgreSQL with `SELECT 1`; returns `503` if DB is unavailable. Returns `200` with `status: "ok"` when RabbitMQ consumer is connected, otherwise `200` with `status: "degraded"`. Body includes `db` and `rabbitmq`. |
| `GET /metrics` | Prometheus scrape | Exposes `prom-client` default Node.js/process metrics in the registry's content type. |

The Compose health check queries `/health`. A `200 degraded` response means HTTP and PostgreSQL are available but event ingestion/live notification creation may be unavailable. alert on degraded status if RabbitMQ is expected to be continuously available. `/metrics` is not authenticated by this app; restrict scrape access at the network/proxy layer.

## Configuration

Copy the [root template](../../.env.example) to the repository root as `.env` and fill in the credentials. Docker Compose builds the database and RabbitMQ URLs and passes the following settings to Notification.

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | Yes | HTTP and Socket.IO port, integer 1–65535. Compose uses `3000`. |
| `DATABASE_URL` | Yes | PostgreSQL connection URL with database name, e.g. `postgresql://USER:PASSWORD@HOST:5432/notification_db?schema=public`. |
| `RABBITMQ_URL` | Yes | AMQP connection URL, e.g. `amqp://user:password@rabbitmq:5672`. Consumer startup retries if broker is temporarily unavailable. |
| `JWT_PUBLIC_KEY_B64` | Yes | Base64-encoded DER SPKI Ed25519 public key corresponding to the identity service's signing key. Used for socket access tokens. |
| `CORS_ORIGIN` | No | Socket.IO allowed origin; defaults to `*`. Configure the actual frontend origin in production. Does not enable REST CORS. |

Do not put the JWT private key in this service. Use the identity service's public key only. Supply secrets through the orchestrator/secret manager; do not commit a real `.env`.

## Local development and build

For standalone development, export the variables in the table above in your shell using locally reachable addresses. Run these commands from `micro-services/notification`:

```bash
npm install
npx prisma migrate deploy
npm run dev
```

The package's `dev` script runs `tsx watch src/server.ts`. `npm run build` generates the Prisma client and compiles TypeScript; `npm start` runs `dist/server.js`. The package currently has no `db:deploy` script, so run Prisma CLI directly as shown.

The Docker image copies the native Prisma engine into `dist/generated/prisma`. The runtime executes `prisma migrate deploy` before starting `node dist/server.js`.

## Frontend integration checklist

1. Obtain the base URL/path from the gateway owner once a proxy route is configured.
2. Use the application's normal authenticated API client; let the gateway derive `x-user-id` from the verified session. Browser clients must not directly construct trusted identity headers.
3. Fetch `GET /notifications` and `GET /notifications/unread-count` on page load and after reconnect.
4. Listen for `notification:new`, merge by `id`, and update unread badge locally or refetch the count. Reconcile using REST because socket events are not replayed.
5. Use `PATCH /notifications/:id/read` and `POST /notifications/read-all` to change read state, then update the UI from the returned item/count.
6. Handle `401` by following the app's sign-in refresh flow; handle `400` by correcting query/cursor parameters. Treat `404` on mark-read as an unavailable item.
7. Use `type` and `data` IDs for routing; render the `title` and `body` as text.
8. Connect the socket with the current access token and reconnect after token refresh if needed. Keep the token out of query strings and logs.

## DevOps integration checklist

1. Build the notification image and verify that migrations succeed.
2. Provision PostgreSQL, set `DATABASE_URL`, and apply Prisma migrations as a deployment step.
3. Provision RabbitMQ, set `RABBITMQ_URL`, and allow topology declarations and producer publishing.
4. Set `JWT_PUBLIC_KEY_B64` from the identity service's public key and set a restrictive `CORS_ORIGIN` for Socket.IO.
5. Forward Socket.IO upgrades. Use bearer mode unless the gateway authenticates each request and supplies a trusted user ID.
6. Make health checks inspect the actual service dependency status. Decide whether `200 degraded` should trigger an alert or be treated as not-ready in your platform.
7. Restrict `/metrics` to the monitoring network, and ensure logs/metrics do not expose access tokens or notification content unnecessarily.
8. If running multiple service replicas, add a shared Socket.IO adapter for cross-replica delivery; ensure RabbitMQ queue consumer topology and operational scaling are reviewed.

## Source map

- HTTP routes and parameter parsing: `src/modules/notifications/notification-routes.ts`
- Business rules and pagination: `src/modules/notifications/notification-service.ts`
- Database queries: `src/modules/notifications/notification-repository.ts`
- Event schemas and notification text/data mapping: `src/events/contracts.ts`
- RabbitMQ topology and consumer/retry logic: `src/events/rabbitmq.ts`, `src/events/consumer.ts`
- Socket authentication and delivery: `src/realtime/socket.ts`
- Startup, environment, and health/metrics: `src/server.ts`, `src/config/env.ts`, `src/app.ts`
- Container build and runtime in `Dockerfile` and `src/server.ts`
