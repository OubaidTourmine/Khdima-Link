# Communication Service progress

Update this file after each completed and verified step. Record the checks and results, then name the next task.

## Objective and business rules

Provide private chat between the candidate and assigned recruiter, with at most one conversation per application and no group chat. Only those two participants may read or send, subject to the application status.

| Application status | Chat behavior |
| --- | --- |
| `UNDER_REVIEW` | Locked for reads and sends |
| `SHORTLISTED` | Opens automatically |
| `INTERVIEW`, `ACCEPTED` | Stays open for reads and sends |
| `REJECTED` | Existing conversation is read-only |

## Current architecture and implementation

- Node.js, TypeScript with ESM, Express, and Socket.IO share one HTTP server in `src/server.ts`. It listens on `127.0.0.1` using `PORT` (default `3003`). Run `npm run dev` to start it and `npm run client` to start the interactive demo client.
- `src/chat-access-policy.ts` exports the typed development application snapshot and `canAccessChat`. The pure policy checks actor and participant IDs, actions, and status. It denies invalid inputs and outsiders.
- `src/development-context-provider.ts` resolves `mock-candidate` and `mock-recruiter` to typed actors with IDs `10` and `20`. Application IDs `1` through `5` represent `UNDER_REVIEW`, `SHORTLISTED`, `INTERVIEW`, `ACCEPTED`, and `REJECTED`, respectively. Both lookups require `NODE_ENV=development` and `MOCK_AUTH_ENABLED=true`.
- `src/chat-socket.ts` authenticates the handshake, stores the actor in `socket.data`, and uses `canAccessChat` to authorize `conversation:join` and `chat:send`. The first authorized join for an eligible application creates its conversation. A send writes a message to PostgreSQL before broadcasting to the application room, including the sender. `src/client.ts` reads `SERVER_URL`, `MOCK_CREDENTIAL`, `DEMO_APPLICATION_ID`, and `DEMO_MESSAGE` and accepts more messages through stdin.
- The conversation and message modules use simple services and repositories. The repositories call Prisma through the shared client. Conversation creation uses an upsert keyed by application ID. A saved message's ID and ISO timestamp are returned in both the `chat:message` event and the successful `chat:send` acknowledgment.
- Express serves the conversation list and recent message history on the same HTTP server as Socket.IO. The HTTP authentication middleware resolves the same development credentials as the socket handshake.

## Completed and verified

**Step 1 — Chat access policy.** `test/chat-access-policy.test.ts` covers all five statuses for both participants and an outsider, plus missing and invalid inputs.

**Step 2 — Development-only context provider.** `test/development-context-provider.test.ts` covers both actors, all five fixtures, invalid inputs, fixture isolation, and disabled mode.

**Step 3 — Private real-time messaging.** `test/chat-socket.test.ts` uses real clients and a loopback server to verify both send directions, isolation between rooms, handshake and status denials, input limits, and the join requirement. Run the checks below from `micro-services/communication/`.

| Check | Result |
| --- | --- |
| `node --import tsx test/chat-access-policy.test.ts` | 27 passed, 0 failed |
| `node --import tsx test/development-context-provider.test.ts` | 16 passed, 0 failed |
| `node --import tsx test/chat-socket.test.ts` | 9 passed, 0 failed |
| `./node_modules/.bin/tsc --noEmit --incremental false` | Passed |
| `npm run dev` and two `npm run client` processes on `3003` | Both clients received both messages |

**Step 4 — PostgreSQL and Prisma.** Prisma 6.19.3 generates a TypeScript client into `src/generated/prisma`, and `src/lib/prisma.ts` exports one shared client using `DATABASE_URL`. The initial migration creates `Conversation` and `Message`, with one conversation per application, a 2,000-character message limit, participant and message history indexes, and a local foreign key that protects conversations with messages from deletion. The build generates the client before running TypeScript. Declaration output is disabled because TypeScript 7 reports errors when generating declarations for the Prisma 6 client.

| Check | Result |
| --- | --- |
| `npm run build -- --noEmit --incremental false` | Prisma client generated and TypeScript check passed |
| `tsc --outDir <temporary-build-directory> --incremental false` | JavaScript compilation passed |
| `prisma format --check` and `prisma validate` | Passed |
| `npm run db:migrate -- --name init_chat --skip-generate` and `prisma migrate status` | Applied `20261207172744_init_chat` on an isolated local PostgreSQL 18 database. Schema up to date. |
| PostgreSQL constraint and Prisma client checks | Two messages linked to one conversation. Duplicate applications, orphan messages, 2,001-character messages, and deletion of a conversation with messages were rejected. A 2,000-character message was accepted. Test rows were rolled back. |
| `node --import tsx test/chat-access-policy.test.ts` | 27 passed, 0 failed |
| `node --import tsx test/development-context-provider.test.ts` | 16 passed, 0 failed |
| `node --import tsx --test test/chat-access-policy.test.ts test/development-context-provider.test.ts test/chat-socket.test.ts` | 52 passed, 0 failed (27 access policy, 16 development context, 9 Socket.IO). Three stale error-string expectations were corrected in the Socket.IO tests. |
| `./node_modules/.bin/tsc --noEmit --incremental false` | Passed after the test corrections. |

The initial migration is applied on the persistent PostgreSQL 18 server at `127.0.0.1:5432`. A connection as `khdima_communication` verified both tables in the `public` schema of `khdimalink_communication`. `prisma migrate status` reported that the schema is up to date.

**Step 5 — Persist conversations and messages.** The join handler loads the server-owned application and checks `READ`. For a missing conversation, the service checks `SEND` before creating it. A rejected application can join an existing conversation for its own participants. The send handler checks `SEND` and room membership, then the message service looks up the conversation and saves the text with the authenticated sender ID. A rejected insert returns an error acknowledgment.

| Check | Result |
| --- | --- |
| `node --import tsx --test test/chat-access-policy.test.ts test/development-context-provider.test.ts test/chat-socket.test.ts` | 55 passed, 0 failed, 0 skipped (27 access policy, 16 development context, 12 Socket.IO). |
| `./node_modules/.bin/tsc --noEmit --incremental false` | Passed. |
| PostgreSQL integration checks | Concurrent and repeated joins reused one conversation with server-owned participants. Both participants' messages and acknowledgment fields matched the saved rows. Closing and restarting the Socket.IO server and reconnecting Prisma preserved the saved message. A PostgreSQL constraint rejection returned an error and emitted no message. Missing credentials, locked and rejected applications, stored participant mismatches, and missing room membership were covered. |
| Database isolation and cleanup | Tests used their own schema on `khdimalink_communication`. A follow-up query confirmed zero remaining test schemas and both public tables present. |

**Step 6A — List conversations.** `GET /api/conversations` uses `Authorization: Bearer mock-candidate` or `Authorization: Bearer mock-recruiter`. Run the service with `NODE_ENV=development MOCK_AUTH_ENABLED=true npm run dev` and a local `DATABASE_URL`.

```bash
curl -i -H 'Authorization: Bearer mock-candidate' http://127.0.0.1:3003/api/conversations
```

| HTTP status | Response |
| --- | --- |
| `200` | `{ "conversations": [...] }`. Each entry includes `id`, `applicationId`, `candidateId`, `recruiterId`, and `latestMessage`. The preview contains `id`, `senderId`, `text`, and ISO `createdAt`, or is `null`. An empty list is valid. |
| `401` | `{ "error": "Authentication failed" }` for missing or invalid credentials, or when development mock authentication is disabled. |
| `500` | `{ "error": "Internal server error" }` if the list cannot be loaded. |

The list checks `READ` against the server-resolved application and verifies the stored participants. It reads existing rows in conversation ID order. The latest message is selected by creation time and then by message ID when timestamps tie.

For the frontend, Identity will supply participant display names, Company & Jobs owns company names and job titles, and Hiring supplies the application status, job link, and recruiter assignment when its contract supports it. The frontend can derive initials, stringify IDs, format timestamps, and map `senderId` to the corresponding participant. Unread state requires a future Communication feature.

| Check | Result |
| --- | --- |
| `node --import tsx --test --test-reporter=spec test/*.test.ts` | 60 passed, 0 failed, 0 skipped, including five conversation-list tests. |
| `./node_modules/.bin/tsc --noEmit --incremental false` | Passed. |
| Normal server entry point | `curl` returned `200` for each mock participant and `401` with no credential. A Socket.IO client using the same credential joined through the same server. |
| PostgreSQL integration | Verified denied rows, an empty result with no writes, a latest-message timestamp tie, and a database error handled as JSON. REST and Socket.IO tests used separate schemas with shared setup and cleanup. |

**Step 6B — Get conversation messages.** `GET /api/conversations/:id/messages` takes the conversation `id` from the list endpoint. It uses the same Bearer credentials and checks stored membership, the server-owned application `READ` policy, and both participant IDs before querying messages.

```bash
curl -i -H 'Authorization: Bearer mock-candidate' \
  http://127.0.0.1:3003/api/conversations/101/messages
```

| HTTP status | Response |
| --- | --- |
| `200` | `{ "messages": [...] }` with the latest 50 messages in chronological order, or an empty array. Each message contains a numeric `id`, numeric `senderId`, `text`, and an ISO `createdAt` timestamp. |
| `400` | `{ "error": "Invalid conversation ID" }` when the ID is invalid. |
| `401` | `{ "error": "Authentication failed" }` when mock authentication fails. |
| `404` | `{ "error": "Conversation not found" }` for a missing or inaccessible conversation. |

The query selects the newest messages by timestamp and ID, then reverses the result for display. An existing rejected conversation remains readable. GET requests leave the stored rows intact.

| Check | Result |
| --- | --- |
| `node --import tsx --test --test-reporter=spec test/*.test.ts` | 66 passed, 0 failed, 0 skipped, including six history tests and all 12 Socket.IO tests. |
| `./node_modules/.bin/tsc --noEmit --incremental false` | Passed. |
| Normal server entry point | `curl` verified `200` for both participants, `400` for an invalid ID, `401` without a credential, and `404` for a missing conversation. |
| PostgreSQL integration | Verified the 50-message bound, chronological tie ordering, exclusion of other conversations, access denials, empty history, and identical database rows before and after GET. The follow-up check found zero test schemas and both public tables present. |

## Current limitations and risks

- The fixed mock credentials are for local development. Room membership lives in memory. HTTP history returns the latest 50 saved messages. Loading older messages and automatic replay are pending.
- Hiring has no `SHORTLISTED` status, recruiter assignment, status-change API, or application lookup for Chat. Identity is a starter service. Real application-driven access depends on those upstream contracts.

## Architectural decisions

- Hiring owns application status. Communication owns the PostgreSQL conversation and message schema, with a unique application ID on conversations. Application and user IDs are external references. Notifications belong to a separate service.
- REST and Socket.IO share the `canAccessChat` policy. Resolve actor identity and recruiter assignment on the server. Check `READ` before joining a room, listing conversations, or returning history. Recheck `SEND` for every message and persist before broadcasting.
- In development, an eligible application's conversation is created on the first authorized join. When Hiring can notify Communication of a transition to `SHORTLISTED`, Communication should run the same idempotent creation using Hiring's application and participant IDs.
- Run services manually using local npm scripts and environment-configured localhost endpoints. Mock authentication must be explicitly enabled for development.

## Pending work in implementation order

6C. Add pagination for older messages.
7. Integrate Hiring's application context and status changes and Identity's authentication when those contracts exist. Verify automatic opening on shortlist and read-only behavior after rejection end to end.

## Exact next task

**Older message history.** Add a way to load older pages using the chronological message ordering.
