# KhdimaLink Phase 4 — candidate application through chat

The full terminal integration starts the real Identity, Company & Jobs, Hiring, and Communication apps on loopback. It provisions a published job and recruiter memberships as test fixtures. Candidates and recruiters register and log in through Identity. The candidate uploads a PDF and submits an application through Hiring’s public API. The recruiter shortlists it through Hiring’s real recruiter API. Both participants join through Socket.IO, exchange persisted messages, and read them through Communication’s REST history.

## Ownership and tracking

Hiring reuses the candidate JWT verifier for `POST /api/cvs`, `GET /api/cvs`, `POST /api/applications`, and `GET /api/applications/me`. The verified JWT subject supplies the owner UUID for each query or write. The CV lookup matches the requested CV ID and that UUID. The submission checks Company & Jobs’ published-job detail endpoint and stores the application as `UNDER_REVIEW`. The existing database uniqueness rule prevents a second submission by the same candidate for the same job.

Tracking returns `{ "applications": [...] }` for the authenticated candidate, newest first, with application ID, job ID, CV ID, current status and timestamps. The test verifies `SHORTLISTED` in the owner’s tracking response and an empty list for the other candidate. It also verifies `404` for a second candidate attempting to use the uploaded CV and for a submission to a draft job, and `409` for a duplicate submission. The fixture includes a spoofed owner in the request and verifies that the stored owner still comes from the JWT.

Phase 4 reuses the existing UUID columns and exactly-one-owner constraints. The new writes set the UUID owner and leave the legacy integer owner null. Legacy rows and the database schema remain intact. A numeric development owner has no automatic mapping to an Identity UUID.

## Changed files

| File | Reason |
| --- | --- |
| [Hiring candidate JWT middleware](micro-services/hiring/src/middleware/candidate-auth.ts) | Expose the existing verifier as route middleware and load its key from the service environment. |
| [CV routes](micro-services/hiring/src/modules/cvs/cv-routes.ts), [controller](micro-services/hiring/src/modules/cvs/cv-controller.ts), [service](micro-services/hiring/src/modules/cvs/cv-service.ts), and [repository](micro-services/hiring/src/modules/cvs/cv-repository.ts) | Require candidate JWTs for upload and listing, and use UUID ownership through storage and retrieval. |
| [Application routes](micro-services/hiring/src/modules/applications/application-routes.ts), [controller](micro-services/hiring/src/modules/applications/application-controller.ts), [service](micro-services/hiring/src/modules/applications/application-service.ts), and [repository](micro-services/hiring/src/modules/applications/application-repository.ts) | Verify JWTs for application creation and tracking, enforce CV and published-job checks, and query tracking by UUID. |
| [Hiring environment example](micro-services/hiring/.env.example) and [Candidate Jobs API](micro-services/hiring/KhdimaLink_Candidate_Jobs_API.md) | Update the candidate auth and submission contract. |
| [Application regression tests](micro-services/hiring/test/applications.test.ts) and [recruiter/CV regression tests](micro-services/hiring/test/recruiter-jobs.test.ts) | Exercise mounted JWT routes while retaining legacy ownership and recruiter coverage. |
| [Terminal integration](micro-services/communication/test/integration/shortlist-chat.test.ts) | Replace seeded CV/application rows with real API requests and check second-candidate denial, shortlist tracking, and persisted chat. |

## Terminal commands

Use four distinct disposable localhost PostgreSQL databases and run from the repository root. The test creates its own accounts, application data, chat schema and upload directory. The four URL variables below refer to disposable databases only.

```bash
export CHAT_INTEGRATION_IDENTITY_DATABASE_URL='<disposable Identity URL>'
export CHAT_INTEGRATION_JOBS_DATABASE_URL='<disposable Company & Jobs URL>'
export CHAT_INTEGRATION_HIRING_DATABASE_URL='<disposable Hiring URL>'
export DATABASE_URL='<disposable Communication URL>'
export HIRING_TEST_DATABASE_URL="$CHAT_INTEGRATION_HIRING_DATABASE_URL"
export IDENTITY_TEST_DATABASE_URL="$CHAT_INTEGRATION_IDENTITY_DATABASE_URL"
export COMPANY_JOBS_TEST_DATABASE_URL="$CHAT_INTEGRATION_JOBS_DATABASE_URL"

for service in identity company-jobs hiring communication; do
  case "$service" in
    identity) test_url="$IDENTITY_TEST_DATABASE_URL" ;;
    company-jobs) test_url="$COMPANY_JOBS_TEST_DATABASE_URL" ;;
    hiring) test_url="$HIRING_TEST_DATABASE_URL" ;;
    communication) test_url="$DATABASE_URL" ;;
  esac
  (
    cd "micro-services/$service"
    npm ci
    DATABASE_URL="$test_url" ./node_modules/.bin/prisma migrate deploy
    DATABASE_URL="$test_url" ./node_modules/.bin/prisma generate
  ) || exit 1
done

(cd micro-services/hiring && DATABASE_URL="$HIRING_TEST_DATABASE_URL" npm run build && npm test && npm run test:identity-shortlist)
(cd micro-services/communication && npm run build && node --import tsx --test test/*.test.ts && npm run test:shortlist-chat)
```

For a fresh local cluster, the following Bash setup supplies those four variables before the commands above. Replace the placeholder exports above with these values.

```bash
phase4_pg="$(pg_config --bindir)"
phase4_dir="$(mktemp -d /tmp/khdimalink-candidate-chat.XXXXXX)"
phase4_port=55487
phase4_base="postgresql://phase4@127.0.0.1:$phase4_port"

"$phase4_pg/initdb" -D "$phase4_dir/data" -U phase4 -A trust --no-locale --encoding=UTF8 &&
  "$phase4_pg/pg_ctl" -D "$phase4_dir/data" -l "$phase4_dir/postgres.log" \
    -o "-h 127.0.0.1 -p $phase4_port -k $phase4_dir" -w start || exit 1
trap '"$phase4_pg/pg_ctl" -D "$phase4_dir/data" -m fast -w stop' EXIT
for test_db in phase4_identity phase4_company phase4_hiring phase4_communication; do
  "$phase4_pg/createdb" -h 127.0.0.1 -p "$phase4_port" -U phase4 "$test_db" || exit 1
done

export CHAT_INTEGRATION_IDENTITY_DATABASE_URL="$phase4_base/phase4_identity"
export CHAT_INTEGRATION_JOBS_DATABASE_URL="$phase4_base/phase4_company"
export CHAT_INTEGRATION_HIRING_DATABASE_URL="$phase4_base/phase4_hiring"
export DATABASE_URL="$phase4_base/phase4_communication"
```

## Results and remaining boundaries

| Verification | Result |
| --- | --- |
| Hiring and Communication `npm run build` | Both exited successfully. |
| Hiring `npm test` | 87 passed, 0 failed, 0 skipped. Includes legacy rows, exactly-one-owner database constraints, CV handling, and recruiter transitions. |
| Hiring `npm run test:identity-shortlist` | 7 passed, 0 failed, 0 skipped. |
| Communication `node --import tsx --test test/*.test.ts` | 76 passed, 0 failed, 0 skipped. |
| Communication `npm run test:shortlist-chat` | 1 passed, 0 failed, 0 skipped. The real-token flow created the CV and application over HTTP and asserted both directions of persisted chat and REST history. |

The initial run against Phase 3 failed with `401` at authenticated PDF upload. The final run passed with the candidate routes wired to the JWT verifier. Test migrations were applied to disposable PostgreSQL databases. Phase 4 introduced no migration.

The verified path runs from candidate signup and login through CV upload, application, shortlist, tracking, and chat. Historical integer-owned records remain outside the UUID candidate’s tracking list. Making those records available to real users requires an authoritative legacy-to-Identity mapping. Deployment still requires configuring the service credentials and Identity public key for the target environment.
