# Phase 3 — Identity shortlisting and chat

Candidates and assigned recruiters can use real Identity access tokens to join a shortlisted application’s conversation, exchange persisted messages, and read its history. A recruiter with access to the same company’s Hiring applications still needs the specific assignment to access chat. Once Hiring rejects the application, a socket already in the room can read its existing conversation and its subsequent send requests are denied.

## Authentication and authorization

- Communication checks the Identity EdDSA signature, Ed25519 SPKI public key configured as `JWT_PUBLIC_KEY_B64`, issuer `hireflow-identity`, `typ: JWT`, expiration, required claims, and UUID subject. The supported JWT roles are `CANDIDATE` and `RECRUITER`. REST reads `Authorization: Bearer <access-token>`. Socket.IO accepts `auth.token`, with `auth.credential` available as the existing alternative field. Actor identity and message sender come from verification. A UUID actor’s expiration is also checked on room actions and delivery to an already-connected recipient. [JWT best current practices](https://www.rfc-editor.org/rfc/rfc8725.html#section-3).
- Communication calls Hiring’s internal chat-context endpoint using `HIRING_INTERNAL_TOKEN`. The endpoint supplies current application status and either the legacy participant IDs or both UUID participant fields, with a nullable recruiter while unassigned. User tokens and internal service credentials are exercised separately in the integration test.
- REST history, room joins, and sends use the same role-and-participant policy and confirm the stored conversation matches the Hiring context. `SUBMITTED` and `UNDER_REVIEW` deny chat. `SHORTLISTED`, `INTERVIEW`, and `ACCEPTED` allow participant reads and sends. `REJECTED` allows reading and joining an existing conversation and denies sends or creating a conversation. REST uses the conversation ID. Socket.IO uses the application ID for `conversation:join` and `chat:send`.
- Every send checks fresh Hiring context before persistence. The service checks Hiring again before emitting `chat:message` and filters recipients by current authorization. A status check and a write to Communication span separate services. A message authorized and persisted before an intervening status change can remain in history.
- The existing development-only Communication identity provider remains behind both `NODE_ENV=development` and `MOCK_AUTH_ENABLED=true`. It operates on legacy integer participants. Hiring’s recruiter routes continue to require JWTs.

## Migration and compatibility

The Communication migration adds nullable `candidateUserId`, `recruiterUserId`, and `senderUserId` PostgreSQL UUID columns. It makes the three legacy integer columns nullable and enforces one complete participant pair per conversation and exactly one identity representation per message sender. The existing unique `applicationId` index remains the one-conversation-per-application guard. The migration also indexes both UUID participant columns for conversation listing.

The current REST and Socket.IO field names remain in place. Participant and sender IDs are UUID strings for real-token conversations and numbers for legacy conversations. Historical records are carried forward with their integer IDs and no UUID mapping. Hiring returns `501` for a mixture of an integer participant and a UUID participant. The service has no verified way to link a legacy integer ID to a real Identity account.

A disposable database was seeded with an integer conversation and message before the migration. The original row fields were identical after migration and the new UUID fields were null. PostgreSQL rejected both a mixed-representation conversation and a message containing both sender columns. Prisma schema comparison reported no difference after deployment.

## Changed files

| File or group | Reason |
| --- | --- |
| [Communication Prisma schema](micro-services/communication/prisma/schema.prisma) and [UUID chat migration](micro-services/communication/prisma/migrations/20261215000000_add_uuid_chat_participants/migration.sql) | Add the UUID columns, constraints and participant indexes. |
| [Hiring application repository](micro-services/hiring/src/modules/applications/application-repository.ts) and [application service](micro-services/hiring/src/modules/applications/application-service.ts) | Extend internal chat context with the candidate UUID and react to the two supported participant formats. |
| [Hiring application tests](micro-services/hiring/test/applications.test.ts) | Verify UUID context before assignment, internal credential separation and mixed-identity denial. |
| [Communication chat authentication](micro-services/communication/src/middleware/chat-auth.ts), replaced `src/middleware/mock-auth.ts`, and [conversation routes](micro-services/communication/src/modules/conversations/conversation-routes.ts) | Share real-token and gated legacy authentication between REST and sockets. |
| [Chat policy](micro-services/communication/src/chat-access-policy.ts), [Hiring client](micro-services/communication/src/clients/hiring-client.ts), and [Socket.IO handlers](micro-services/communication/src/chat-socket.ts) | Check current participant identity, status and JWT expiration while preserving the existing events. |
| [Conversation repository](micro-services/communication/src/modules/conversations/conversation-repository.ts), [conversation service](micro-services/communication/src/modules/conversations/conversation-service.ts), and [message repository](micro-services/communication/src/modules/messages/message-repository.ts) | Store and read the matching participant format and present the authenticated sender using the existing `senderId` field. |
| [Communication package](micro-services/communication/package.json) and [lockfile](micro-services/communication/package-lock.json) | Lock `jose` and expose the `test:shortlist-chat` command. |
| [TypeScript build configuration](micro-services/communication/tsconfig.json) | Compile Communication source to the existing `dist` entry point. The multi-service integration runs through `tsx`. |
| [Environment example](micro-services/communication/.env.example) and [terminal chat client](micro-services/communication/src/client.ts) | Document the public key and allow the CLI to connect using `IDENTITY_ACCESS_TOKEN`. |
| [Chat policy tests](micro-services/communication/test/chat-access-policy.test.ts), [Hiring client tests](micro-services/communication/test/hiring-client.test.ts), and [Shortlist → Chat integration](micro-services/communication/test/integration/shortlist-chat.test.ts) | Exercise expiry, context validation, real Identity login, recruiter shortlisting, persisted messages in both directions, and denial after a status or participant check. |

## Verification

Runs used Node.js 20.19.2 and PostgreSQL 17.11 on loopback with disposable databases. The real-token integration registers and logs in a candidate, assigned recruiter, and unrelated recruiter through Identity. It seeds a UUID-owned Hiring application and gives both recruiters membership in the same company. Shortlisting and rejection go through Hiring’s real recruiter API.

| Service | Command | Result |
| --- | --- | --- |
| Hiring | `npm run build` | Exit 0. |
| Communication | `npm run build` | Exit 0. |
| Communication | `node --import tsx --test test/*.test.ts` | **76 passed**, 0 failed, 0 skipped. |
| Communication | `npm run test:shortlist-chat` | **1 passed**, 0 failed, 0 skipped. Verified both participants, persisted messages and REST history, denial of the unrelated recruiter, and read-only access after rejection. |
| Hiring | `npm test` | **87 passed**, 0 failed, 0 skipped. |
| Hiring | `npm run test:identity-shortlist` | **7 passed**, 0 failed, 0 skipped. |
| Communication migration | `prisma migrate deploy` and `prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code` | Exit 0. The legacy fixture survived the migration, both constraints rejected invalid writes, and the schema comparison found no drift. |

The first real-token run against the Phase 2 code failed at Hiring chat context with `501`. The passing rerun used the Phase 3 UUID context.

### Reproduce the integration

With four distinct disposable local PostgreSQL database URLs, run from the repository root. These commands install dependencies, apply migrations, and generate Prisma clients before running the test.

```bash
export CHAT_INTEGRATION_IDENTITY_DATABASE_URL='<disposable Identity database URL>'
export CHAT_INTEGRATION_JOBS_DATABASE_URL='<disposable Company & Jobs database URL>'
export CHAT_INTEGRATION_HIRING_DATABASE_URL='<disposable Hiring database URL>'
export DATABASE_URL='<disposable Communication database URL>'

(
  cd micro-services/identity
  npm ci
  DATABASE_URL="$CHAT_INTEGRATION_IDENTITY_DATABASE_URL" ./node_modules/.bin/prisma migrate deploy
  DATABASE_URL="$CHAT_INTEGRATION_IDENTITY_DATABASE_URL" ./node_modules/.bin/prisma generate
)
(
  cd micro-services/company-jobs
  npm ci
  DATABASE_URL="$CHAT_INTEGRATION_JOBS_DATABASE_URL" ./node_modules/.bin/prisma migrate deploy
  DATABASE_URL="$CHAT_INTEGRATION_JOBS_DATABASE_URL" ./node_modules/.bin/prisma generate
)
(
  cd micro-services/hiring
  npm ci
  DATABASE_URL="$CHAT_INTEGRATION_HIRING_DATABASE_URL" ./node_modules/.bin/prisma migrate deploy
  DATABASE_URL="$CHAT_INTEGRATION_HIRING_DATABASE_URL" ./node_modules/.bin/prisma generate
)
(
  cd micro-services/communication
  npm ci
  ./node_modules/.bin/prisma migrate deploy
  ./node_modules/.bin/prisma generate
  npm run test:shortlist-chat
)
```

## Phase 4 blockers

Hiring’s candidate CV upload and application submission still use legacy development candidate ownership. Phase 4 needs real candidate JWT authentication on those routes, UUID-scoped CV lookup and ownership checks, and application creation using the verified candidate UUID. The Phase 3 integration therefore seeds the candidate’s UUID-owned application before exercising the real shortlist and chat routes. Existing mixed legacy/UUID applications need an authoritative participant mapping before they can provide a two-UUID chat context.
