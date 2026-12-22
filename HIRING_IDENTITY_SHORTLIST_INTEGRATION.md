# Hiring Identity recruiter shortlisting integration

This report records the Phase 2 implementation and test results. The current API resolves a single company per recruiter through `GET /api/recruiter/company`, and `GET /api/recruiter/jobs` resolves that company automatically. [Current recruiter API](KHDIMALINK_API_RESPONSES.md#recruiter-company--get-apirecruitercompany) · [Membership migration and departure behavior](micro-services/company-jobs/README.md)

Phase 2 connects recruiter routes in Hiring to Identity access tokens and Company & Jobs membership. The tested flow registers a real recruiter through Identity, logs in, checks a scoped job and application, and records a shortlist using the recruiter’s Identity UUID.

## 1. Changed files

Paths in the Hiring and Company & Jobs tables are relative to their service roots. The report documents the change and its verification.

### Hiring

| File | Reason |
| --- | --- |
| [`.env.example`](micro-services/hiring/.env.example) | Document the Identity verification key and remove the retired recruiter mock settings from setup. |
| [`package.json`](micro-services/hiring/package.json) | Add the `test:identity-shortlist` command for the three-service integration suite. |
| [`tsconfig.json`](micro-services/hiring/tsconfig.json) | Compile the service source into `dist` for the existing start command. Run integration tests through `tsx`. The prior build attempted declaration emission for generated Prisma classes and pulled in sibling services through the new integration test. |
| [`prisma/schema.prisma`](micro-services/hiring/prisma/schema.prisma) | Add optional PostgreSQL UUID `Application.recruiterUserId`. |
| [`prisma/migrations/20261214220000_add_uuid_recruiter_assignment/migration.sql`](micro-services/hiring/prisma/migrations/20261214220000_add_uuid_recruiter_assignment/migration.sql) | Add the nullable UUID and enforce at most one legacy or UUID recruiter assignment. |
| [`src/clients/jobs-client.ts`](micro-services/hiring/src/clients/jobs-client.ts) | Call recruiter company discovery and the Phase 1 membership endpoint using the existing service client. Validate response IDs and recruiting permission. |
| [`src/middleware/identity-auth.ts`](micro-services/hiring/src/middleware/identity-auth.ts) | Reuse the existing Ed25519 token verification logic across candidate and recruiter middleware. |
| [`src/middleware/candidate-auth.ts`](micro-services/hiring/src/middleware/candidate-auth.ts) | Use the shared verifier and retain the candidate middleware’s exported factory and locals contract. |
| [`src/middleware/recruiter-auth.ts`](micro-services/hiring/src/middleware/recruiter-auth.ts) | Bind the verified recruiter UUID in response locals. |
| [`src/middleware/mock-auth.ts`](micro-services/hiring/src/middleware/mock-auth.ts) | Remove the unused development recruiter middleware and retain the development candidate path. |
| [`src/modules/applications/application-routes.ts`](micro-services/hiring/src/modules/applications/application-routes.ts) | Mount recruiter JWT verification on the six existing routes and on recruiter company discovery. |
| [`src/modules/applications/application-controller.ts`](micro-services/hiring/src/modules/applications/application-controller.ts) | Use the verified UUID as the actor and accept an optional company selector for job listing. |
| [`src/modules/applications/application-service.ts`](micro-services/hiring/src/modules/applications/application-service.ts) | Check membership and job ownership, enforce UUID assignments during transitions, and return the existing unsupported chat-context response for UUID participants. |
| [`src/modules/applications/application-repository.ts`](micro-services/hiring/src/modules/applications/application-repository.ts) | Select the UUID assignment, include both assignment columns in the compare-and-set predicate, and write UUID history in the same transaction. |
| [`test/applications.test.ts`](micro-services/hiring/test/applications.test.ts) | Cover the extra nullable field in the existing application listing and retain legacy data and chat-context checks. |
| [`test/recruiter-jobs.test.ts`](micro-services/hiring/test/recruiter-jobs.test.ts) | Adapt existing recruiter-route, status-transition, CV, and concurrency tests to the real verifier and the Company & Jobs contract. |
| [`test/integration/identity-shortlist.test.ts`](micro-services/hiring/test/integration/identity-shortlist.test.ts) | Run actual Identity, Company & Jobs, and Hiring apps with separate PostgreSQL databases and exercise live JWT and membership authorization. |

### Company & Jobs

| File | Reason |
| --- | --- |
| [`src/app.ts`](micro-services/company-jobs/src/app.ts) | Mount recruiter company discovery under `/internal/recruiters`. |
| [`src/modules/memberships/membership-routes.ts`](micro-services/company-jobs/src/modules/memberships/membership-routes.ts) | Protect the discovery endpoint with the existing internal service-token middleware. |
| [`src/modules/memberships/membership-controller.ts`](micro-services/company-jobs/src/modules/memberships/membership-controller.ts) | Validate UUID and optional integer job scope and return authorized company IDs. |
| [`src/modules/memberships/membership-input.ts`](micro-services/company-jobs/src/modules/memberships/membership-input.ts) | Share integer resource validation for company and job inputs. |
| [`src/modules/memberships/membership-service.ts`](micro-services/company-jobs/src/modules/memberships/membership-service.ts) | Use the same recruiting roles for discovery and the existing membership permission response. |
| [`src/modules/memberships/membership-repository.ts`](micro-services/company-jobs/src/modules/memberships/membership-repository.ts) | Query memberships by verified recruiter UUID and optionally join through the job’s owning company. |
| [`prisma/schema.prisma`](micro-services/company-jobs/prisma/schema.prisma) | Index `CompanyMember.identityUserId` for discovery across companies. |
| [`prisma/migrations/20261214220000_index_memberships_by_identity/migration.sql`](micro-services/company-jobs/prisma/migrations/20261214220000_index_memberships_by_identity/migration.sql) | Add the discovery index independently of the Phase 1 membership migration. |

## 2. JWT and authorization flow

1. Identity issues an EdDSA access token after login. Hiring verifies it using Identity’s matching Ed25519 SPKI public key in `JWT_PUBLIC_KEY_B64`. It requires the `hireflow-identity` issuer, `typ: JWT`, a valid expiration, integer `iat` and `exp`, a nonempty `jti`, and a UUID `sub`. The issued tokens have no audience, and the verifier enforces that contract. The route requires `role: RECRUITER`. Invalid and expired credentials receive `401`, a valid token with an insufficient role receives `403`, and a token-shaped request with unusable key configuration receives `503`. The verified `sub` supplies the actor UUID. [Identity signer](micro-services/identity/src/modules/auth/tokens.ts#L17) · [JWT verification guidance](https://www.rfc-editor.org/rfc/rfc8725.html#section-3).
2. Phase 1’s `GET /internal/companies/:companyId/recruiters/:userId` checks a known company and recruiter pair. Phase 2 adds `GET /internal/recruiters/:userId/companies` for discovery with an optional `jobId` filter. Both require `COMPANY_JOBS_INTERNAL_TOKEN`. The filter intersects the recruiter’s current memberships with the job’s company, including jobs in draft or closed status.
3. `GET /api/recruiter/companies` returns `{ "companyIds": [...] }` for the authenticated recruiter. `GET /api/recruiter/jobs` retains existing filtering, counts, ordering and pagination within a company. With one membership, it selects that company automatically. With multiple memberships, the caller supplies `?companyId=<id>` and Hiring verifies that selection through the existing membership endpoint. A missing selector with multiple memberships returns `400`. A missing or unauthorized membership returns `404`.
4. Job application listing, application detail, CV view, CV download, and status changes derive job scope from the application or job route. Hiring resolves the company using the job-scoped discovery endpoint, checks the existing internal job ownership endpoint, and requires a matching membership response with `canRecruit: true`. The checks use the recruiter UUID bound by the middleware. Missing or foreign resources return `404`, and upstream authorization or response failures deny access before disclosure or mutation. The status request body contains only `status`.
5. Membership is read live on each request. A deletion denies subsequent requests using the same unexpired JWT. Local JWT verification does not query Identity for acting-account suspension or role changes, so an otherwise valid token retains its issued claims until expiration.

## 3. Recruiter UUID assignment and migration

The Hiring migration adds `Application.recruiterUserId UUID NULL` and a check constraint allowing an unassigned application or exactly one assignment representation. Legacy integer IDs and existing history remain stored as written. A UUID recruiter can read company-authorized applications assigned to legacy recruiters, but a legacy assignment has no verified UUID owner and cannot be changed through the real recruiter routes. A future mapping would need authoritative evidence linking the legacy assignment to an Identity account.

Shortlisting assigns the actor’s UUID when both assignment columns are empty. Later changes require the matching UUID for assigned applications. Rejection directly from `UNDER_REVIEW` can keep an application unassigned. The existing transition table remains `UNDER_REVIEW → SHORTLISTED → INTERVIEW → ACCEPTED`, plus rejection from `UNDER_REVIEW`, `SHORTLISTED`, and `INTERVIEW` under the existing assignment rules. The repository compares the previously read application ID, job ID, status, legacy recruiter ID, and recruiter UUID in the update. The winning update and new status-history row commit in one transaction, and `ApplicationStatusHistory.changedBy` stores the verified actor UUID as text. [PostgreSQL concurrent updates at Read Committed](https://www.postgresql.org/docs/17/transaction-iso.html#XACT-READ-COMMITTED).

Application response payloads that previously exposed `recruiterId` now also expose `recruiterUserId`. New UUID shortlists leave the legacy integer field empty. Integer job, company, application, and CV resource IDs continue to identify their existing resources.

## 4. Tests executed

Tests ran with Node.js 20.19.2 and PostgreSQL 17.11. The apps and test fixtures used disposable UTF-8 databases and loopback HTTP listeners. The integration suite registered and logged in real test users through the Identity app. It provisioned company memberships and application fixtures only in the disposable databases. The suite used the real Company & Jobs API to revoke a membership and checked that the same valid JWT could no longer read or update the application.

| Directory | Command | Exact result |
| --- | --- | --- |
| Hiring | `npm run build` | Exit 0 on the final build. |
| Company & Jobs | `npm run build` | Exit 0. |
| Hiring | `npm test` | **87 passed**, 0 failed, 0 skipped. Includes upstream failure, legacy chat context, CV access, status transitions, optimistic concurrency, and rollback when history insertion fails. |
| Hiring | `npm run test:identity-shortlist` | **7 passed**, 0 failed, 0 skipped. Covers real login, multi-company scope, missing or invalid tokens, wrong role, foreign-company and nonmember denial, all six existing recruiter routes, UUID shortlist and history, legacy assignment protection, concurrent shortlists, and revocation. |
| Company & Jobs | `npm test` | **16 passed**, 0 failed, 0 skipped. |
| Company & Jobs | `npm run test:identity-memberships` | **9 passed**, 0 failed, 0 skipped. |
| Hiring and Company & Jobs | `prisma migrate deploy`, then `prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code` | Both migrations deployed. Both schema comparisons returned exit 0 with no difference. |
| Separate migration database | `prisma migrate deploy` against the previous Hiring migration set, seed a legacy application and history with `psql`, then deploy the new migration and compare the original row fields | Exit 0. The legacy application and its history were identical after deployment, the UUID remained null, and PostgreSQL rejected a row containing both assignment types. |
| Communication | `node --import tsx --test test/*.test.ts` | **74 passed**, 0 failed, 0 skipped in the unchanged suite. |
| Communication | `node --import tsx --test test/integration/shortlist-chat.test.ts` | **0 passed**, **1 failed** at line 139. The fixture still sends the retired development recruiter credential to Hiring and expected `200`. The active recruiter route returned `401`. [Legacy test](micro-services/communication/test/integration/shortlist-chat.test.ts#L139). |

The targeted pre-change real-Identity test failed with `404` on the new company discovery route. The first build exposed Hiring’s previous declaration-emitting configuration, and the first regression run exposed a test assertion tied to the old first upstream request. The final reruns above used the corrected build scope and verified that a rejected service credential stops the request at discovery, before the job lookup or any application query.

## 5. Remaining blockers for Communication

- Hiring’s internal chat context still serves the legacy integer participant shape. A UUID candidate or recruiter returns `501`. An existing application assigned to a legacy integer recruiter retains its original chat context.
- Communication still uses its development actors, legacy integer conversation participants and integer message senders. UUID chat requires a compatible Hiring chat-context contract, real Identity verification for Communication HTTP and Socket.IO, and a deliberate migration path for existing conversations and messages.
- The cross-service Shortlist → Chat fixture needs a real recruiter and verified membership when that cutover is implemented. This phase verifies real recruiter shortlisting through Hiring.

## 6. Terminal commands for real JWT recruiter shortlisting

Run this block in **Bash from the repository root** with Node.js 20.19 or later and local PostgreSQL server binaries. It creates three new databases in a disposable cluster, generates Prisma clients, then runs the test that obtains bearer tokens from Identity and PATCHes Hiring with `{ "status": "SHORTLISTED" }`. It creates its test users and fixtures automatically.

```bash
set -euo pipefail

phase2_repo="$PWD"
phase2_pg="$(pg_config --bindir)"
phase2_dir="$(mktemp -d /tmp/khdimalink-shortlist.XXXXXX)"
phase2_port=55485
phase2_base="postgresql://phase2@127.0.0.1:$phase2_port"

"$phase2_pg/initdb" -D "$phase2_dir/data" -U phase2 -A trust --no-locale --encoding=UTF8
"$phase2_pg/pg_ctl" -D "$phase2_dir/data" -l "$phase2_dir/postgres.log" \
  -o "-h 127.0.0.1 -p $phase2_port -k $phase2_dir" -w start
trap '"$phase2_pg/pg_ctl" -D "$phase2_dir/data" -m fast -w stop' EXIT

for phase2_db in phase2_identity phase2_company phase2_hiring; do
  "$phase2_pg/createdb" -h 127.0.0.1 -p "$phase2_port" -U phase2 "$phase2_db"
done

export IDENTITY_TEST_DATABASE_URL="$phase2_base/phase2_identity"
export COMPANY_JOBS_TEST_DATABASE_URL="$phase2_base/phase2_company"
export HIRING_TEST_DATABASE_URL="$phase2_base/phase2_hiring"

for phase2_service in identity company-jobs hiring; do
  case "$phase2_service" in
    identity) phase2_url="$IDENTITY_TEST_DATABASE_URL" ;;
    company-jobs) phase2_url="$COMPANY_JOBS_TEST_DATABASE_URL" ;;
    hiring) phase2_url="$HIRING_TEST_DATABASE_URL" ;;
  esac
  (
    cd "$phase2_repo/micro-services/$phase2_service"
    npm ci
    DATABASE_URL="$phase2_url" ./node_modules/.bin/prisma migrate deploy
    DATABASE_URL="$phase2_url" ./node_modules/.bin/prisma generate
  )
done

cd "$phase2_repo/micro-services/hiring"
npm run test:identity-shortlist
npm test
```

For service configuration outside the test harness, set Hiring’s `JWT_PUBLIC_KEY_B64` to the same public key used by Identity, `JOBS_SERVICE_URL` to the Company & Jobs address, and `COMPANY_JOBS_INTERNAL_TOKEN` to the existing shared internal credential. Identity signs user tokens with its own private key. Use the Phase 1 owner bootstrap and member-management flow when provisioning an existing company. [Company & Jobs membership setup](micro-services/company-jobs/README.md).
