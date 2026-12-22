# KhdimaLink progress

## Hiring branch reconciliation · Step 4 · Verified candidate authentication

Step 3 was committed as `0c3085162e5bb063ea64330e1baddaf66682800c`. Identity's implementation on `origin/main` signs access JWTs with Ed25519 under `EdDSA` and issues them with `typ: JWT`, issuer `hireflow-identity`, the user's UUID in `sub`, and `role`, `jti`, `iat`, and `exp` claims. The default access lifetime is 15 minutes. Identity currently issues access tokens without an audience, and refresh and MFA challenge credentials are opaque.

Hiring's standalone `createRequireCandidate()` middleware reads Identity's base64 DER SPKI public key from `JWT_PUBLIC_KEY_B64` when the middleware is created. It uses `jose` to verify the Bearer JWT with the pinned algorithm, issuer, and type, and rejects explicit audience claims until Identity defines an audience contract. It requires a UUID subject and a signed `CANDIDATE` role, then sets `res.locals.candidateAuth`. Caller identity headers play no part in authentication. Missing credentials return HTTP 401, a verified non-candidate role returns HTTP 403, and unusable key configuration returns HTTP 503 for requests carrying a JWT. The development mock remains separate and development-only.

No production routes mount the new middleware yet. The local checkout still contains the Identity placeholder, so live integration needs a running Identity service and its trusted public key. The verifier uses signed claims through expiration. It has no live Identity account-status, current-role, or MFA state lookup.

| Check | Result |
| --- | --- |
| Hiring tests | 87 passed, 0 failed on a fresh disposable PostgreSQL database. This includes 12 new tests for bearer authentication and development mock isolation. |
| Identity signer interoperability | Hiring accepted a test access token from the actual Identity signing module using ephemeral Ed25519 keys and recovered the same UUID as Identity's verifier. |
| TypeScript | Type checking with declaration output disabled passed. The default check reproduced six pre-existing `TS4094` errors in generated Prisma files. |

## Hiring branch reconciliation · Step 3 · Dual candidate ownership

Migration `20261213010000_add_dual_candidate_ownership` makes the existing integer `candidateId` nullable and adds a nullable PostgreSQL UUID `candidateUserId` on `Application` and `CV`. Each row must have exactly one owner. Applications keep the legacy candidate/job unique index and gain a UUID candidate/job unique index. Existing IDs, CV links, job references, recruiter assignments, statuses, and history are preserved. Legacy UUID columns start null. The migration reports any ownerless legacy application and CV IDs and rolls back before applying schema changes.

Recruiter CV access still requires company ownership of the job and now matches the linked CV ID and both owner fields against the application. Recruiter responses keep the existing numeric `candidateId` field, which is null for UUID-owned rows. Internal chat context returns HTTP 501 for a UUID-owned application and preserves the numeric response for legacy rows. Legacy candidate submission and CV routes require `NODE_ENV=development`. UUID candidate submission, My Applications, and candidate CV access still need verified authentication.

| Check | Result |
| --- | --- |
| Disposable PostgreSQL 17 | Applied the four prior migrations, seeded six applications across all statuses with two CVs and two history entries, and applied the new migration. Full legacy row snapshots matched before migration, after migration, and after the test suite. Both ownership checks were validated. |
| Migration guard | An isolated drift check reported the application and CV IDs with missing owners and rolled back. The rows and schema matched their original state. |
| Prisma 6.19.3 | Validation and client generation passed. All five migrations were up to date and the schema diff was empty. |
| Hiring tests | 75 passed, 0 failed. Coverage included UUID-only ownership, distinct UUID owners for the same job, both uniqueness rules, rejection of invalid owner combinations, recruiter CV matching, legacy candidate submission, numeric and UUID chat context, and rollback on failed operations. |
| TypeScript | Type checking with declaration output disabled passed. The default check reproduced the same six pre-existing `TS4094` errors in generated Prisma files. |

## Hiring branch reconciliation · Step 1 · Additive schema and status history

Migration `20261212230000_add_application_status_history` adds `SUBMITTED`, the indexed history table with an integer application foreign key, and four nullable job snapshot fields. It widens `applicationNote` to 2,000 characters, which the candidate submission route now accepts. New submissions still start at `UNDER_REVIEW`. The migration preserves application and CV links, legacy candidate and job IDs, recruiter assignments, and current statuses. Legacy history starts empty.

After company ownership and transition validation, the repository runs its conditional update and history insert in one Prisma transaction. The history entry records the previous status, new status, and authenticated development recruiter ID as a decimal string in `changedBy`. A competing update that matches zero rows returns HTTP 409 with no history entry. A history insert error rolls back the status and recruiter assignment.

### Verification

| Check | Result |
| --- | --- |
| Disposable PostgreSQL 17 migration | Applied the three original migrations, seeded a legacy CV and linked applications covering all five original statuses, then applied the new migration. Original fields and assignments matched exactly, snapshot columns were null, and history stayed empty. |
| Prisma | Schema validation and client generation passed. The migrated database matched the schema. |
| Hiring tests | 70 passed. Coverage included recruiter routes, candidate submission with a 2,000-character note, successful and rejected transitions, a concurrent shortlist with one history row, and rollback of both status and assignment on a failed history insert. |
| TypeScript | Type checking with declaration output disabled passed. The default check reported the same six pre-existing `TS4094` errors in generated Prisma files. |

Candidate Applications reconciliation still needs the integer job ID contract, verified gateway identity propagation, a decision on legacy candidate ownership, and a decision on when `SUBMITTED` moves to `UNDER_REVIEW`. Communication's integer application key is compatible. Its numeric participant contract still needs reconciliation with Identity UUIDs.

## Recruiter Applications · Step 1 · Hiring database

Completed on 2026-12-09. Hiring now stores the five application statuses `UNDER_REVIEW`, `SHORTLISTED`, `INTERVIEW`, `ACCEPTED`, and `REJECTED`. New candidate applications start at `UNDER_REVIEW` and can omit `recruiterId`. The nullable integer can hold a recruiter ID when a recruiter is assigned later.

Prisma applied migration `20261209182758_add_application_shortlisting_and_recruiter` to the local `khdimalink_hiring` PostgreSQL database in the `public` schema. The SQL adds an enum value and a nullable column. The one existing application retained all its original field values based on a before-and-after checksum. Its new `recruiterId` is `NULL`.

### Verification

| Check | Result |
| --- | --- |
| `prisma validate` and `prisma generate` | Both passed. Prisma Client 6.19.3 was generated. |
| `prisma migrate status` and database-to-schema diff | All three migrations applied. Prisma reported no schema differences. |
| PostgreSQL schema | All five enum values present in the specified order. The status default is `UNDER_REVIEW` and `recruiterId` is nullable. |
| Candidate submission smoke test | 1 passed, 0 failed against the real Hiring route and local PostgreSQL, with a stubbed Company & Jobs lookup. Submission returned HTTP 201, persisted the CV and note with `UNDER_REVIEW` and a null recruiter, and returned HTTP 409 for a duplicate. Prisma also stored `SHORTLISTED` and a recruiter ID on the temporary test row. The test cleaned up its fixtures. |
| `tsc --noEmit --declaration false --declarationMap false` | Passed. |
| `tsc --noEmit` | Failed with the same six `TS4094` errors in generated Prisma files before and after the change. |
| `npm test` | Exited 1 because Hiring's test script is a placeholder that prints `Error: no test specified`. |

## Recruiter Applications · Step 2 · Company jobs with application counts

Hiring's application repository now has `countApplicationsByJobIds`. It groups application rows by `jobId` and counts every status in one Prisma query scoped to the supplied IDs. Empty input returns immediately. The Step 2C service supplies zero for a job with no matching group.

### Recruiter authorization still belongs to Hiring

Hiring's original mock supplies a candidate ID. Step 2C adds a separate recruiter mock with a server-owned company assignment for local development. Production recruiter authentication and company membership still require Identity integration.

### Verification

| Check | Result |
| --- | --- |
| Hiring tests | 3 passed, 0 failed on a disposable PostgreSQL database. The tests verified scoped counts across statuses, a requested job with no group, an empty ID list, unchanged application rows after counting, and the real candidate submission route with a stubbed Company & Jobs lookup. |
| Fixture cleanup | PostgreSQL reported zero application and CV rows after the tests. The disposable PostgreSQL instance was stopped. |
| `prisma validate` | Passed. |
| `tsc --noEmit --declaration false --declarationMap false` | Passed. |
| `tsc --noEmit` and `npm run build` | Both exited 1 with the same six existing `TS4094` errors in generated Prisma files. Prisma Client generation succeeded during the build. |

To run the Hiring suite, export `HIRING_TEST_DATABASE_URL` for a disposable Hiring database and run from `micro-services/hiring`.

```sh
DATABASE_URL="${HIRING_TEST_DATABASE_URL:?Set a disposable Hiring test database URL}" ./node_modules/.bin/prisma migrate deploy
npm test
```

## Recruiter Applications · Step 2B · Protected company jobs listing

Company & Jobs now serves `GET /internal/companies/:companyId/jobs` separately from the public published jobs list and detail. Set `COMPANY_JOBS_INTERNAL_TOKEN` in the service environment and send it as an `Authorization: Bearer <token>` header. Missing or incorrect headers return `401`. An unset or blank server token returns `503`.

The endpoint returns job IDs, company IDs, titles, locations, work modes, and statuses. It defaults to `status=all`, `page=1`, and `limit=10`. The maximum limit is 100. The optional title search accepts up to 200 characters and matches case-insensitive literal substrings. All includes `DRAFT`, `PUBLISHED`, and `CLOSED`. Active selects `PUBLISHED`, and Closed selects `CLOSED`.

Prisma scopes the three counts and the requested page to the same company and title search. The counts cover the full search results, and `pagination.total` reflects the selected status filter. Pages are ordered by job ID ascending. A missing company returns `404`. An existing company with no matching jobs returns an empty page. Application counts and recruiter company authorization belong to Hiring.

The existing gateway proxies the Company & Jobs service prefix. The Bearer credential controls access even when the gateway forwards the internal path.

### Verification

| Check | Result |
| --- | --- |
| `npm test` | 12 passed, 0 failed against disposable PostgreSQL. Coverage included authentication, fail-closed example configuration, company scoping, all three status filters, search, paging, totals, empty and missing companies, invalid input, the public list and detail, and unchanged database records after GET. |
| Fixture cleanup | PostgreSQL reported zero companies and jobs after the suite. The disposable instance was stopped. |
| TypeScript and build | The service and test file passed TypeScript checks. `npm run build` passed and generated Prisma Client 6.19.3. |
| `prisma validate` | Passed. All four existing Company & Jobs migrations applied successfully to the disposable database. |

Run the Company & Jobs tests from `micro-services/company-jobs` with `COMPANY_JOBS_TEST_DATABASE_URL` set to a disposable PostgreSQL database.

```sh
DATABASE_URL="${COMPANY_JOBS_TEST_DATABASE_URL:?Set a disposable Company & Jobs test database URL}" ./node_modules/.bin/prisma migrate deploy
DATABASE_URL="$COMPANY_JOBS_TEST_DATABASE_URL" ./node_modules/.bin/prisma generate
npm test
```

## Recruiter Applications · Step 2C · Recruiter jobs with application counts

Hiring now serves `GET /api/recruiter/jobs`. Local authentication requires both `NODE_ENV=development` and `HIRING_DEV_RECRUITER_AUTH_ENABLED=true`. One configured Bearer credential, `HIRING_DEV_RECRUITER_TOKEN`, maps to `HIRING_DEV_RECRUITER_ID` and `HIRING_DEV_RECRUITER_COMPANY_ID` in Hiring's environment. The route returns `401` for a missing or invalid credential or a disabled mock, and `403` when a recognized development credential has no valid recruiter and company assignment. Candidate authentication and submission still use the existing candidate flow.

Hiring forwards validated `search`, `status`, `page`, and `limit` to the Step 2B endpoint for the assigned company. It uses `JOBS_SERVICE_URL` and the server-side `COMPANY_JOBS_INTERNAL_TOKEN`, which must differ from the recruiter token. The client applies a five-second timeout to the request and response body. Missing upstream configuration or downtime returns `503`, a missing upstream company returns `404`, timeouts return `504`, and upstream credential rejection or invalid responses return `502`.

Company & Jobs owns filtering, totals, and pagination. Hiring verifies the page belongs to the assigned company, then uses the existing Prisma `groupBy()` query to count applications for the job IDs on that page. It adds `applicationCount` to each job and uses zero when a job has no group. The response preserves the upstream jobs, `counts`, and `pagination`.

### Verification on 2026-12-12

Step 2C was already implemented in the working tree. This pass updated `PROGRESS.md` with fresh verification results.

| Check | Result |
| --- | --- |
| Hiring `npm test` | 21 passed, 0 failed against disposable PostgreSQL, with a local HTTP stub for Company & Jobs. Covered recruiter credentials and company scoping, all job statuses, application totals including zero, forwarding of search and status filters, pagination and counts, upstream failures, and candidate submission. |
| Hiring `tsc --noEmit --declaration false --declarationMap false` | Passed. |
| Hiring `tsc --noEmit` | Exited 1 with the six pre-existing `TS4094` errors in generated Prisma files. |
| Hiring schema and fixture cleanup | `prisma validate` passed. All three migrations applied. PostgreSQL reported zero application and CV rows after the suite. The disposable instance was stopped. |
| Live Company & Jobs integration | The current `micro-services/company-jobs/src/modules/jobs/job-routes.ts` has an incomplete `getCompanyJ` route registration on line 13. The Company & Jobs TypeScript check returned `TS1005`, which blocks a fresh live smoke test. |

### Local requests

Run these against Hiring on port `3002` once both services are running. Set `HIRING_DEV_RECRUITER_TOKEN` in the terminal to the same recruiter credential configured in Hiring. Use the Hiring `.env.example` to configure development mode, the recruiter and company assignment, and the upstream URL. The two services share `COMPANY_JOBS_INTERNAL_TOKEN` through their environments.

```sh
curl -i -H "Authorization: Bearer ${HIRING_DEV_RECRUITER_TOKEN:?Set the Hiring development recruiter token}" \
  'http://127.0.0.1:3002/api/recruiter/jobs'

curl -i -G -H "Authorization: Bearer ${HIRING_DEV_RECRUITER_TOKEN:?Set the Hiring development recruiter token}" \
  --data-urlencode 'search=Developer' --data 'status=active&page=1&limit=10' \
  'http://127.0.0.1:3002/api/recruiter/jobs'

curl -i 'http://127.0.0.1:3002/api/recruiter/jobs'
```

Step 3B implements the job-specific applicants list and its company ownership check. Production use still requires real Identity and company membership integration.

## Recruiter Applications · Step 2E · Live integration configuration check

On 2026-12-12, read-only queries reached both configured local PostgreSQL databases. Company & Jobs and Hiring use distinct database names on the same PostgreSQL endpoint. The expected latest migrations were present, with four applied migrations for Company & Jobs and three for Hiring. The service entry points use ports `3001` and `3002` respectively, and Hiring's `JOBS_SERVICE_URL` targets port `3001`.

The authenticated live request is pending. Both service environments need the same `COMPANY_JOBS_INTERNAL_TOKEN`. Hiring also needs `NODE_ENV=development`, `HIRING_DEV_RECRUITER_AUTH_ENABLED=true`, a separate `HIRING_DEV_RECRUITER_TOKEN`, and positive `HIRING_DEV_RECRUITER_ID` and `HIRING_DEV_RECRUITER_COMPANY_ID` values. Company membership could not be checked because the recruiter company ID is missing. Use a company ID that already exists in the configured Company & Jobs database.

Step 2E changed this progress record only. The live endpoint cases were not run because recruiter authentication could not be configured from the current local values. The latest test results remain the Step 2D runs with 12 Company & Jobs and 21 Hiring tests passing. Company & Jobs passed TypeScript and build in Step 2D. Hiring's standard TypeScript check has six previously reported generated Prisma `TS4094` errors.

## Recruiter Applications · Step 3 · Applicant listing repository

Hiring's `findJobApplications()` reads one job's applications from PostgreSQL. It applies the optional Prisma application status, counts all rows matching that filter before pagination, and groups the selected job's full application set by status for the filter counts. `findMany()` selects the list fields and uses `createdAt DESC, id DESC` for stable pagination. The three reads share a repeatable-read snapshot. Empty and out-of-range pages return an empty application list.

The applicant HTTP route in Step 3B uses this repository after verifying job ownership with Company & Jobs.

Hiring `npm test` passed 23 tests with zero failures on disposable PostgreSQL. The added repository coverage checks job scoping, all five application statuses, stable ordering, pagination, filtered totals, full status counts, empty results, and unchanged rows. Existing candidate submission and recruiter jobs tests passed. The suite left zero application and CV rows and the database was stopped. Hiring TypeScript passed with declaration output disabled. The standard check still reports the six pre-existing generated Prisma `TS4094` errors.

## Recruiter Applications · Step 3A · Protected job ownership lookup

Company & Jobs serves `GET /internal/companies/:companyId/jobs/:jobId`. The existing internal middleware checks the `COMPANY_JOBS_INTERNAL_TOKEN` Bearer credential. Missing or invalid credentials return `401` when the server token is configured. Missing server configuration returns `503`.

The controller validates both parameters as positive PostgreSQL `Int` values. Prisma looks up both `id` and `companyId` in a single `findUnique()` query and selects only those fields. A match returns `200` for `DRAFT`, `PUBLISHED`, or `CLOSED`. A missing or out-of-company job returns the same `404`. The public job detail serves published jobs only, so it cannot verify ownership for the full recruiter workflow.

Company & Jobs passed 16 tests with zero failures against disposable PostgreSQL. The suite verified ownership, authorization, validation, the public routes, and the protected listing. GET requests left fixture rows unchanged. Fixture cleanup left zero companies and jobs, and the disposable server was stopped. The source and test TypeScript checks and `npm run build` passed.

## Recruiter Applications · Step 3B · Applicants for an owned job

Hiring serves `GET /api/recruiter/jobs/:jobId/applications`. The route reuses development recruiter authentication. The controller accepts a positive PostgreSQL `Int` job ID, `status=all` or any of `UNDER_REVIEW`, `SHORTLISTED`, `INTERVIEW`, `ACCEPTED`, and `REJECTED`, and positive `page` and `limit` values. Defaults are `all`, `1`, and `10`. The maximum limit is `100`.

Hiring takes the company ID from recruiter authentication. It calls the protected ownership endpoint with the internal Bearer token and checks that both response IDs match. It reads applications only after that check succeeds. An upstream `404` returns `404`, upstream credential rejection or invalid data returns `502`, missing configuration or service unavailability returns `503`, and timeout returns `504`.

The response has `jobId`, `applications`, `counts`, and `pagination`. Each application has `id`, `candidateId`, `jobId`, `status`, `recruiterId` (nullable), `cvId`, and `createdAt` (ISO timestamp). The repository returns the requested page newest first, breaking timestamp ties by descending application ID. `counts` has `all`, `underReview`, `shortlisted`, `interview`, `accepted`, and `rejected` across the entire job. Missing status groups are zero. `pagination` has `page`, `limit`, and the total matching the selected status.

Hiring `npm test` passed 33 tests with zero failures against disposable PostgreSQL and a local Company & Jobs HTTP stub. The 10 new API tests cover ownership, credentials, input validation, filters, paging, empty lists, upstream failures, and unchanged records. They verify ownership failures skip the application query. Existing candidate submission and recruiter jobs tests passed. Fixture cleanup left zero applications and CVs, and the disposable server was stopped. TypeScript passed with declaration output disabled. The standard check still reports six pre-existing `TS4094` errors in generated Prisma files. Authenticated integration with manually run services remains unverified because the local development credentials and mapping are missing.

## Recruiter Applications · Step 4A · Application details

Hiring serves `GET /api/recruiter/applications/:applicationId` behind development recruiter authentication. The controller validates a positive PostgreSQL `Int` application ID. The service selects the application by ID and uses its stored job ID and the recruiter's server-resolved company ID in the existing protected ownership check. Missing applications and inaccessible jobs return the same `404`. Authorized recruiters can view applications to closed jobs.

After the ownership check succeeds, Hiring looks up CV metadata using the application's CV and candidate IDs. The response contains `application` with `id`, `candidateId`, `jobId`, `cvId`, `status`, `recruiterId`, `createdAt`, and `applicationNote`. The timestamp is ISO-formatted, and `recruiterId` and `applicationNote` are nullable. `cv` contains `id`, `filename`, and `sizeBytes`, or is `null` if no CV matches. Hiring stores the original filename in PostgreSQL and writes the PDF under a generated storage key in `uploads/cvs`. The detail response includes metadata only. Candidate profile fields require Identity integration. The ownership contract supplies IDs only, so the response has no job title or company name.

Hiring `npm test` passed 40 tests with zero failures against disposable PostgreSQL and a local Company & Jobs HTTP stub. Seven new tests cover authorized details, foreign and unknown applications, invalid IDs, authentication, closed jobs, safe CV metadata, upstream failures, and unchanged rows. All 33 existing tests passed. Cleanup left zero applications and CVs, and the disposable PostgreSQL instance was stopped. TypeScript passed with declaration output disabled. The standard check still reports the six existing generated Prisma `TS4094` errors. The manually run services remain unverified because the shared service credential and development recruiter configuration are unavailable.

## Recruiter Applications · Step 4B · Secure CV viewing and download

Hiring serves `GET /api/recruiter/applications/:applicationId/cv` for inline viewing and `GET /api/recruiter/applications/:applicationId/cv/download` for attachments. Both reuse recruiter authentication and the Step 4A application ownership check. Hiring looks up the CV by the application's stored CV ID and candidate ID only after Company & Jobs confirms ownership. Missing and foreign applications return the same `404`. A missing candidate-owned CV or file also returns `404`. Ownership-service failures stop the request before any file read.

Uploads store the original filename, byte size, and generated `UUID.pdf` storage key in PostgreSQL. The PDF lives in `uploads/cvs` relative to Hiring's working directory. The reader accepts only generated keys and opens each storage component without following symlinks. It uses Linux `/proc/self/fd` to resolve each child from its already-open parent, rejects nonregular and hard-linked files, and checks the PDF signature on the file handle it then streams. The responses use `application/pdf`, a sanitized filename, `nosniff`, and `private, no-store`. Unexpected file-open or read errors before streaming return a generic `500`. An interrupted stream closes the connection.

Hiring `npm test` passed 52 tests with zero failures using disposable PostgreSQL, temporary CV storage, and a local Company & Jobs HTTP stub. Twelve new tests cover both dispositions, exact bytes, response headers, recruiter and company checks, missing data, traversal, links, closed jobs, upstream downtime, and the existing candidate PDF upload. The 40 previous tests still passed. Cleanup left zero application and CV rows and removed the test storage directory. TypeScript passed with declaration output disabled. The standard check still reports the six pre-existing generated Prisma `TS4094` errors. The manual two-service check remains pending because the local shared token and development recruiter configuration are unavailable.

## Recruiter Applications · Step 5A · Shortlist and reject

Hiring serves `PATCH /api/recruiter/applications/:applicationId/status` using development recruiter authentication. The body must contain only `status`, set to `SHORTLISTED` or `REJECTED`. Hiring verifies the application job against the recruiter's server-resolved company through the protected Company & Jobs lookup before checking assignment and transition rules. Missing and foreign applications return the same `404`.

Shortlisting is allowed from `UNDER_REVIEW` and assigns the acting recruiter when the application is unassigned. Rejecting directly from `UNDER_REVIEW` preserves the existing assignment, including `NULL`. Rejecting from `SHORTLISTED` or `INTERVIEW` requires the assigned recruiter. For any assigned application, a different recruiter receives `409`. `ACCEPTED` and `REJECTED` are terminal, and unsupported transitions return `409`.

The repository uses one conditional Prisma `updateManyAndReturn()` keyed by application ID, job ID, current status, and current recruiter ID. If another request changes one of those fields before the write, the stale request updates zero rows and returns `409`. The successful response contains `application` with `id`, `candidateId`, `jobId`, `status`, and `recruiterId`.

Hiring `npm test` passed 61 tests with zero failures on disposable PostgreSQL, temporary CV storage, and a local Company & Jobs HTTP stub. Nine new tests cover transitions, assignment, invalid inputs, unauthorized attempts, upstream failures, and competing shortlist requests. The concurrency test verified one `200`, one `409`, and the winning recruiter's ID in PostgreSQL. Candidate submission, recruiter listing and details, and CV access still passed. Cleanup left zero application and CV rows. TypeScript passed with declaration output disabled. The standard check still reports the six pre-existing generated Prisma `TS4094` errors. The manual two-service check remains pending because local credentials are unavailable.

## Recruiter Applications · Step 5B · Interview and accept

The existing `PATCH /api/recruiter/applications/:applicationId/status` now supports `SHORTLISTED` → `INTERVIEW` and `INTERVIEW` → `ACCEPTED` alongside the Step 5A shortlist and rejection actions. Hiring verifies company ownership first, then requires the assigned recruiter to advance the application. A different assignee returns `403`. An unassigned application, a skipped or repeated transition, or an attempt to change a terminal status returns `409` when the caller is otherwise authorized.

The repository still matches the application ID, job ID, current status, and current recruiter ID in a single conditional `updateManyAndReturn()`. It writes a recruiter assignment only when shortlisting an unassigned application. Interview and acceptance preserve `recruiterId` and use the existing response shape. A stale write returns `409`.

Hiring `npm test` passed 64 tests with zero failures using disposable PostgreSQL, temporary CV storage, and a local Company & Jobs HTTP stub. Coverage includes both advancements, assignment and company restrictions, terminal and repeated actions, and a concurrent acceptance-versus-rejection test that produced one success and one conflict. Candidate submission, applicant listing, details, CV access, and Step 5A transitions still passed. Cleanup left zero application and CV rows. TypeScript passed with declaration output disabled. The standard check still reports six pre-existing generated Prisma `TS4094` errors. Authenticated manual integration remains unverified because local credentials are unavailable.

## Recruiter Applications · Step 6A · Internal chat context

Hiring serves `GET /internal/applications/:applicationId/chat-context`. Set `HIRING_INTERNAL_TOKEN` in the Hiring server environment and pass it as a Bearer credential. Use a private token distinct from the recruiter development token. An unset or blank token returns `503`, and missing or invalid credentials return `401` when a server token is configured. The response uses `Cache-Control: no-store`.

After authentication, the controller validates a positive PostgreSQL `Int` application ID. The repository selects the four required values with a read-only Prisma `findUnique()` query. Hiring returns `applicationId`, `candidateId`, `recruiterId`, and `status` from the current row. An unassigned application has `recruiterId: null`, and an unknown application returns `404`.

The Communication mock on `feature/message-api` uses the same four fields and currently models the recruiter ID as a number. The later integration needs to handle a nullable recruiter ID. Communication remains responsible for participant checks and chat policy.

Hiring passed 69 tests against disposable PostgreSQL with zero failures. Five new API tests cover credentials, ID validation, the exact response fields for all statuses, a null recruiter ID, fresh data after a fixture update, and unchanged database records after GET. Fixture cleanup left zero application and CV rows. TypeScript passed with declaration output disabled. The standard check still reports six pre-existing `TS4094` errors in generated Prisma files.

## Shortlist to chat · legacy development identities

Merge commit `f06c531` is on `feature/message-api`. Both merge parents are present, with no unmerged paths or active merge. The merge restored 11 tracked Communication Prisma outputs from Hiring's branch. The committed client's embedded schema matched the current Communication schema. The generated files were removed from the Git index, remain ignored, and were regenerated from `micro-services/communication/prisma/schema.prisma`.

Communication fetches `GET /internal/applications/:applicationId/chat-context` using `HIRING_SERVICE_URL` and `HIRING_INTERNAL_TOKEN`. The request sends the private Bearer token, refuses redirects, and has a two-second deadline for the response and body. It verifies the requested application ID, PostgreSQL integer participant IDs, nullable recruiter assignment, and Hiring status. Missing configuration, errors, invalid data, and Hiring's `501` for UUID-owned applications deny access. The development credentials still resolve server-side to candidate 10 and recruiter 20.

`SUBMITTED` and `UNDER_REVIEW` are locked. `SHORTLISTED`, `INTERVIEW`, and `ACCEPTED` permit the matching candidate and assigned recruiter to read and send. The first authorized join can create a conversation with an assigned recruiter, and the existing unique application key and upsert reuse it across simultaneous joins. `REJECTED` permits reads of an existing conversation and denies sends and creation. REST lists filter inaccessible conversations, and direct history reads return `404` for denied or unavailable context. An absent recruiter authorizes no recruiter. An existing candidate can still access their conversation per status after the assignment is cleared. A replacement recruiter ID that differs from the conversation's stored participant locks that conversation under the existing participant consistency rule. Hiring currently has no reassignment endpoint.

Socket.IO checks Hiring before every send, including sends from already joined sockets. After PostgreSQL saves a message, Socket.IO fetches fresh Hiring context and checks each room member's authenticated role and ID before emitting. It skips live delivery when the second lookup fails. The send acknowledgment reports persistence. A saved message is available through REST history once the caller has read access again.

Hiring and Communication have separate databases. Hiring can change after a successful authorization check and before a conversation or message is written, REST data is returned, or a socket event is emitted. Each operation uses current context at its check. A change after that check and an event already emitted may still race with revocation.

### Manual run

Run commands from each service directory with separate local PostgreSQL database URLs. Apply each service's existing migrations with `npx prisma migrate deploy` and generate its client with `npx prisma generate`.

- Company & Jobs on port 3001 needs `DATABASE_URL` and `COMPANY_JOBS_INTERNAL_TOKEN`.
- Hiring on port 3002 needs `DATABASE_URL`, `JOBS_SERVICE_URL=http://127.0.0.1:3001`, the same `COMPANY_JOBS_INTERNAL_TOKEN`, and a separate `HIRING_INTERNAL_TOKEN`. Set `NODE_ENV=development`, `HIRING_DEV_RECRUITER_AUTH_ENABLED=true`, `HIRING_DEV_RECRUITER_ID=20`, and `HIRING_DEV_RECRUITER_COMPANY_ID` to the company that owns the test job. Use a distinct `HIRING_DEV_RECRUITER_TOKEN`.
- Communication on port 3003 needs `DATABASE_URL`, `HIRING_SERVICE_URL=http://127.0.0.1:3002`, the same `HIRING_INTERNAL_TOKEN`, `NODE_ENV=development`, and `MOCK_AUTH_ENABLED=true`. See `micro-services/communication/.env.example`.

Start each service with `npm run dev`. Pick a published job owned by the configured recruiter company and confirm it through `GET http://127.0.0.1:3001/api/company-jobs/jobs`. Set `JOB_ID` to that job's ID. Upload a test PDF and use the returned `id` as `CV_ID` when submitting the application. Hiring's development candidate route assigns candidate 10.

```sh
curl -fsS -F 'file=@./test-cv.pdf;type=application/pdf' http://127.0.0.1:3002/api/cvs
curl -fsS http://127.0.0.1:3002/api/applications \
  -H 'Content-Type: application/json' -d "{\"jobId\":$JOB_ID,\"cvId\":$CV_ID}"
```

The submission returns `201` with `UNDER_REVIEW`. Export its `id` as `APPLICATION_ID`. In separate Communication terminals, run the candidate and recruiter clients. A join attempt before shortlisting should be denied.

```sh
MOCK_CREDENTIAL=mock-candidate DEMO_APPLICATION_ID="$APPLICATION_ID" npm run client
MOCK_CREDENTIAL=mock-recruiter DEMO_APPLICATION_ID="$APPLICATION_ID" npm run client
```

Shortlist the application with the development recruiter token, then restart both clients and send a message from either terminal.

```sh
curl -fsS -X PATCH "http://127.0.0.1:3002/api/recruiter/applications/$APPLICATION_ID/status" \
  -H "Authorization: Bearer $HIRING_DEV_RECRUITER_TOKEN" \
  -H 'Content-Type: application/json' -d '{"status":"SHORTLISTED"}'
curl -fsS http://127.0.0.1:3003/api/conversations -H 'Authorization: Bearer mock-candidate'
curl -fsS "http://127.0.0.1:3003/api/conversations/$CONVERSATION_ID/messages" \
  -H 'Authorization: Bearer mock-recruiter'
```

Use the conversation ID from the list as `CONVERSATION_ID`. To rerun the isolated suite, run `node --import tsx --test test/*.test.ts` in Communication with a disposable local UTF-8 `DATABASE_URL`. Run `npm test` in Hiring with a migrated disposable `HIRING_TEST_DATABASE_URL`. For the three-service test, use Communication's `node --import tsx --test test/integration/shortlist-chat.test.ts` with that Communication URL plus migrated disposable `CHAT_INTEGRATION_JOBS_DATABASE_URL` and `CHAT_INTEGRATION_HIRING_DATABASE_URL`. It uses three distinct databases, real application routes, ephemeral localhost ports, and temporary credentials.

### Fresh verification on 2026-12-13

| Suite | Passed | Failed |
| --- | ---: | ---: |
| Hiring | 87 | 0 |
| Communication | 74 | 0 |
| Company & Jobs | 16 | 0 |
| Three-service integration | 1 | 0 |
| Total | 178 | 0 |

The expanded integration test creates a CV fixture, calls Hiring's candidate submission API, and verifies `UNDER_REVIEW` and blocked joins. It then calls the actual recruiter status API to shortlist the application, verifies the stored recruiter assignment and fresh Hiring context, and checks one shared conversation, persistence before delivery, and REST history through Communication. Further status changes to `INTERVIEW` and `ACCEPTED` preserve recruiter sends. Hiring returns `501` for UUID application chat context and Communication denies both joins. The Communication suite also verifies read-only rejection, participant mismatches, revocation for previously joined sockets, and failure before persistence or delivery when Hiring is unavailable.

All suites used disposable UTF-8 PostgreSQL 17 databases and ephemeral HTTP listeners. Cleanup left zero Hiring and Company & Jobs fixture rows and zero temporary Communication schemas. The PostgreSQL instance was stopped. TypeScript checks passed for Company & Jobs, Communication, and Hiring with declaration output disabled. Hiring's default TypeScript check still reports six pre-existing generated Prisma `TS4094` errors. Manual verification on ports 3001–3003 is pending the shared tokens and development recruiter mapping. The integration implementation was already present in the working tree. This pass extended the three-service test and updated this progress record.
