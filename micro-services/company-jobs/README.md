# Company & Jobs company management

Company & Jobs owns the association between a company ID and an Identity user UUID. A company can have multiple members. Each recruiter UUID can have zero or one company membership, regardless of the company role. The company role `OWNER` grants member management and recruiting permissions. The company role `RECRUITER` grants recruiting permission. Both require an Identity account with the global `RECRUITER` role.

## Recruiter Job API

The recruiter job endpoints, request/response fields, authentication rules, validation, and lifecycle behavior are documented in [Recruiter Jobs API](docs/recruiter-jobs-api.md).

## Membership migration

Before upgrading an existing database with the `CompanyMember` table, set `DATABASE_URL` to the target Company & Jobs database and run the read-only preflight from `micro-services/company-jobs`.

```sh
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f prisma/check-membership-conflicts.sql
```

Each returned row reports a recruiter UUID and its conflicting company IDs. If any rows are returned, stop and report the conflicts for manual resolution before migration. Once the query returns zero rows, run `npx prisma migrate deploy`. The migration rechecks for conflicts while blocking membership writes and adds a unique index on `identityUserId`. It preserves all membership rows. Deploy the Company & Jobs and Hiring endpoint changes together.

## Configuration and initial owner

Apply the Company & Jobs Prisma migrations. A company with no members can receive its first owner through operator bootstrap.

- In Company & Jobs, set `JWT_PUBLIC_KEY_B64` to the matching Identity Ed25519 public key in base64 SPKI DER format.
- Set `IDENTITY_SERVICE_URL` in Company & Jobs and share a dedicated `IDENTITY_RECRUITER_LOOKUP_TOKEN` between Company & Jobs and Identity. Identity uses that credential for `GET /internal/recruiters/:userId`, which checks eligibility by UUID, and `POST /internal/recruiters/lookup`, which resolves an active recruiter’s UUID from their email.
- Keep the existing `COMPANY_JOBS_INTERNAL_TOKEN` for Hiring’s internal calls. Use distinct secrets for the two internal credentials.

A trusted operator with Company & Jobs database access can provision the first owner after verifying that the chosen recruiter represents the company. Run from `micro-services/company-jobs` with the Company & Jobs database and Identity lookup configuration in the environment. Set `COMPANY_ID` and `IDENTITY_USER_ID` to the company ID and recruiter UUID being provisioned.

```sh
npm run bootstrap:company-owner -- "$COMPANY_ID" "$IDENTITY_USER_ID"
```

The command verifies the target with Identity and requires both an existing company with no members and a recruiter without a current membership. Member changes serialize per company. At least one owner is required after provisioning.

## Company creation

Run `npx prisma migrate deploy` and regenerate the Company & Jobs Prisma client when deploying. Migration `20261218120000_add_company_contact_and_logo` adds a nullable contact email and a logo table. Existing rows start with no email or logo. Earlier nullable profile fields can still be filled in over time. The API requires the core profile fields for new submissions.

`POST /api/company-jobs/companies` accepts an Identity recruiter access token. The verified token subject becomes the company’s `OWNER` in the same transaction that creates the company. A recruiter with either membership role already assigned receives `409`. Companies are identified by their database IDs and may share a display name.

```sh
curl -i "$COMPANY_JOBS_URL/api/company-jobs/companies" \
  -H "Authorization: Bearer $RECRUITER_JWT" \
  -H 'Content-Type: application/json' \
  -d '{
    "name": "SQLI",
    "description": "Digital technology and consulting company.",
    "industry": "Information Technology",
    "companySize": "1001-5000",
    "country": "Morocco",
    "city": "Rabat",
    "website": "https://www.sqli.com",
    "contactEmail": "jobs@sqli.com",
    "foundedYear": 1990,
    "linkedinUrl": "https://www.linkedin.com/company/sqli"
  }'
```

`201 Created` returns the company and the creator’s membership.

```json
{
  "company": {
    "id": 42,
    "name": "SQLI",
    "description": "Digital technology and consulting company.",
    "industry": "Information Technology",
    "companySize": "1001-5000",
    "country": "Morocco",
    "city": "Rabat",
    "website": "https://www.sqli.com",
    "contactEmail": "jobs@sqli.com",
    "foundedYear": 1990,
    "linkedinUrl": "https://www.linkedin.com/company/sqli",
    "logoUrl": null
  },
  "membership": {
    "companyId": 42,
    "identityUserId": "cb926f91-66d6-4dff-9cc1-6ada4a5d8c3a",
    "role": "OWNER"
  }
}
```

- Required strings are trimmed and must be nonempty. Limits are 150 characters for `name`, 5,000 for `description`, and 100 each for `industry`, `country`, and `city`.
- `companySize` must be one of `1-10`, `11-50`, `51-200`, `201-500`, `501-1000`, `1001-5000`, `5001-10000`, or `10001+`.
- Omit optional fields to receive `null` for them. `website` must be an absolute HTTP(S) URL. `linkedinUrl` must be an HTTPS company URL with a `/company/<slug>` path on `linkedin.com` or `www.linkedin.com`. URLs are limited to 2,048 characters and cannot contain credentials. `foundedYear` must be an integer from 1800 through the current UTC year.
- `contactEmail` is optional and accepts a single address of up to 254 characters. Company members can read it in the authenticated profile.
- Unknown fields, including company IDs, owner IDs, and roles, return `400`. See the [API responses](../../KHDIMALINK_API_RESPONSES.md#company-creation--post-apicompany-jobscompanies) for error bodies.

The same recruiter token can immediately retrieve the ID from Hiring’s `GET /api/recruiter/company` and use the member-management routes below.

## Company profiles

Anyone can read a company profile by its numeric ID. A recruiter with an `OWNER` or `RECRUITER` membership can read their own company profile. Only an `OWNER` can edit it. The service verifies the current ownership again inside the update transaction.

For a recruiter without a company, `GET /api/company-jobs/companies/me` returns `200 OK` with `{"company":null,"membership":null}`. The `Membership-ETag` header is present when the caller has a membership.

```sh
curl -i "$COMPANY_JOBS_URL/api/company-jobs/companies/42"

curl -i "$COMPANY_JOBS_URL/api/company-jobs/companies/me" \
  -H "Authorization: Bearer $RECRUITER_JWT"

curl -i -X PATCH "$COMPANY_JOBS_URL/api/company-jobs/companies/me" \
  -H "Authorization: Bearer $RECRUITER_JWT" \
  -H 'Content-Type: application/json' \
  -d '{"city":"Casablanca","website":null}'
```

All three routes return `200 OK` on success. The response below shows the result of the patch. The public route returns the `company` wrapper with public fields. Authenticated responses also include `company.contactEmail` and the caller’s membership role.

```json
{
  "company": {
    "id": 42,
    "name": "SQLI",
    "description": "Digital technology and consulting company.",
    "industry": "Information Technology",
    "companySize": "1001-5000",
    "country": "Morocco",
    "city": "Casablanca",
    "website": null,
    "contactEmail": "jobs@sqli.com",
    "foundedYear": 1990,
    "linkedinUrl": "https://www.linkedin.com/company/sqli",
    "logoUrl": null
  },
  "membership": { "role": "OWNER" }
}
```

Send at least one profile field in a patch. Supplied values follow the creation rules above. Omitted fields retain their values. Send `null` to clear `website`, `contactEmail`, `foundedYear`, or `linkedinUrl`. Required fields must be nonempty when supplied. Legacy fields may still appear as `null` and can be completed across multiple edits. Duplicate display names are allowed. Profile requests accept no client-supplied IDs or roles in the patch body. [Profile error responses](../../KHDIMALINK_API_RESPONSES.md#company-profiles)

Owners upload or replace a logo with `PUT /api/company-jobs/companies/me/logo`. Send raw PNG, JPEG, or WebP bytes up to 2 MiB. Public and authenticated profiles expose the logo path in `logoUrl`. [Upload and image retrieval contract](../../KHDIMALINK_API_RESPONSES.md#company-logo)

## Member management

Send a real Identity access token in the Bearer header. The service derives the acting UUID from the verified JWT and checks for an `OWNER` membership in the requested company. The UUID on a write identifies the target member.

| Method and path | Operation |
| --- | --- |
| `GET /api/company-jobs/companies/:companyId/members` | List members with first and last names, emails, roles, `isCurrentUser`, `isProtected`, and opaque `membershipTag` values. |
| `PATCH /api/company-jobs/companies/:companyId/members/:userId` | Set the existing member’s role to `OWNER` or `RECRUITER`. Send a JSON object with a single `role` field. Clients can send the member's `membershipTag` as `If-Match`. |
| `DELETE /api/company-jobs/companies/:companyId/members/:userId` | Remove membership. Clients can send the member's `membershipTag` as `If-Match` to scope retries to that instance. |

The table marks the sole current owner with `isProtected: true`. The backend enforces this restriction on writes even if the table has changed since it was loaded. Send the quoted `membershipTag` exactly as returned for updates and removals. A stale tag returns `412`. Invalid authentication returns `401`, insufficient permissions return `403`, and a missing membership or target returns `404`. Removing or demoting the last owner returns `409`. Identity eligibility is checked when promoting an existing member to `OWNER`. Use the invitation flow for new members.

Company & Jobs batches member identities through `POST /internal/recruiters/team-members` using `IDENTITY_RECRUITER_LOOKUP_TOKEN` and checks ownership again before returning emails. Missing Identity records leave the three display fields null, and an unavailable lookup returns `503`. Deploy the Identity endpoint alongside Company & Jobs. [Team Management requests and responses](../../KHDIMALINK_API_RESPONSES.md#team-management)

## Recruiter invitations

Apply migration `20261215140000_add_company_invitations` with `npx prisma migrate deploy` and regenerate the Company & Jobs Prisma client. Deploy the Identity email lookup alongside Company & Jobs.

An owner invites an active recruiter by email. A successful invite queues one in-app notification in the same transaction. A candidate, inactive account, current member or duplicate pending invitation returns `409`.

If Identity has no account for the address, the owner receives `201` with a pending invitation. Only a hash of the normalized email is saved for matching. There is no email delivery or notification until a recruiter with that **verified** email requests `GET /api/company-jobs/invitations/me` before expiry. Company & Jobs checks the address and account ID with Identity, links the invitation and queues its notification once. An unverified password signup alone cannot claim an earlier invitation. The owner can cancel and issue a new invitation directly to an existing active recruiter. Cancelled and expired invitations never resolve.

Deploy the matching Identity lookup, apply `20261220200000_notification_events` and configure `RABBITMQ_URL` for delivery. Invitation and removal notifications use the membership outbox independently of the HTTP delivery flag.

The recruiter must accept using their own access token before joining as a `RECRUITER`. Invitations expire after seven days. A recruiter can receive invitations from multiple companies while they have no membership. Joining a company, creating one, or receiving bootstrap ownership cancels other live invitations and records overdue invitations as expired.

```sh
curl -i "$COMPANY_JOBS_URL/api/company-jobs/companies/me/invitations" \
  -H "Authorization: Bearer $OWNER_JWT" \
  -H 'Content-Type: application/json' \
  -d '{"email":"recruiter@example.com"}'
```

`201 Created` returns invitation metadata.

```json
{
  "invitation": {
    "id": "85d912eb-d9cf-493f-a49d-0548be7c7b51",
    "companyId": 42,
    "companyName": "SQLI",
    "status": "PENDING",
    "createdAt": "2026-12-15T12:00:00.000Z",
    "expiresAt": "2026-12-22T12:00:00.000Z",
    "respondedAt": null
  }
}
```

```sh
curl -i "$COMPANY_JOBS_URL/api/company-jobs/invitations/me" \
  -H "Authorization: Bearer $RECRUITER_JWT"

curl -i -X PATCH "$COMPANY_JOBS_URL/api/company-jobs/invitations/$INVITATION_ID/accept" \
  -H "Authorization: Bearer $RECRUITER_JWT"
```

Owners list company invitations at `GET /api/company-jobs/companies/me/invitations` and can cancel a pending invitation at `PATCH /api/company-jobs/invitations/:id/cancel`. The recipient can use `PATCH /api/company-jobs/invitations/:id/decline`. Add `?status=PENDING` to either list route for unexpired pending invitations. Lists return `{"invitations":[...]}`, and actions return the same invitation object with its new status. An unavailable recipient or a duplicate pending invitation returns the same `409` body. Invitation responses omit email addresses and Identity UUIDs. [Full invitation API](../../KHDIMALINK_API_RESPONSES.md#recruiter-invitations)

## Internal lookup for Hiring

After verifying a recruiter JWT, Hiring passes its subject to `GET /internal/recruiters/:userId/company` with `COMPANY_JOBS_INTERNAL_TOKEN` in the Bearer header. The service returns `200 {"companyId":4}` or `404 {"error":"Company membership not found"}`. This replaces `GET /internal/recruiters/:userId/companies` and its optional job filter.

Hiring uses `GET /internal/companies/:companyId/recruiters/:userId` for the live, company-scoped permission check. A `200` returns `companyId`, `identityUserId`, `role`, `canRecruit`, `membershipId`, and `eligibleForAssignmentBackfill`. A missing membership returns `404`. Hiring confirms the job's company before granting application access and uses the membership ID to enforce assignment permissions.

Hiring can retrieve notification recipients and job details with `GET /internal/jobs/:jobId/notification-summary`, using the same `Authorization: Bearer <COMPANY_JOBS_INTERNAL_TOKEN>` credential. The integer `jobId` may refer to a draft, published, or closed job. A `200` response is `{"jobId":123,"title":"Backend Engineer","companyName":"Example Company","recruiterUserIds":["<identity-user-uuid>"]}`; the recipient list contains the distinct OWNER and RECRUITER member UUIDs in sorted order, or an empty array when the company has no members. Invalid IDs return `400 {"error":"Invalid job ID"}` and unknown jobs return `404 {"error":"Job not found"}`.

The response describes current company membership. Hiring’s user authentication remains responsible for Identity claims and account policy. Company & Jobs verifies JWTs locally on the company-creation and member-management routes, so a change to the acting user’s Identity account can take up to the JWT expiration to affect local verification.

## Recruiter departure

Fetch `GET /api/company-jobs/companies/me` as the recruiter and use its quoted `Membership-ETag` value to leave that membership instance.

```sh
curl -i -X DELETE "$COMPANY_JOBS_URL/api/company-jobs/companies/me/membership" \
  -H "Authorization: Bearer $RECRUITER_JWT" \
  -H "If-Match: $MEMBERSHIP_ETAG"
```

Success returns `204 No Content`. A missing precondition returns `428`, a stale instance returns `412`, and the last owner receives `409`. Owner removal uses the same departure transaction. If a client might retry removal after a recruiter rejoins, it should send the original `membershipTag` in `If-Match`. Each ended membership records one departure and one `MembershipEnded` outbox entry in the same transaction. The former member keeps their Identity account and can accept a later invitation.

Hiring checks live membership and job ownership for recruiter jobs, applications, and CVs. Application assignments retain the membership instance that granted access. Rejoining gives the recruiter a new instance, and the old assignment stays inactive. Hiring's single and batch chat contexts mask the recruiter when the assignment has ended or verification is unavailable. Communication uses those contexts for history, conversation lists, cursors, unread counts, and socket authorization. Candidates retain existing history and read state, and sending pauses while the recruiter is unavailable. [Departure service](src/modules/memberships/membership-service.ts) · [Hiring authorization](../hiring/src/modules/applications/application-service.ts)

### Deployment and historical assignments

1. Pause membership departure and recruiter assignment writes during the mixed-version rollout. Apply `20261215150000_add_membership_departure` in Company & Jobs and `20261215150000_bind_application_membership` in Hiring with `npx prisma migrate deploy`. Regenerate both Prisma clients and deploy the updated services, including Communication's chat checks.
2. Run `npm run backfill:assignment-memberships` once from `micro-services/hiring` in a source checkout with its Prisma client generated. Provide Hiring's `DATABASE_URL`, `JOBS_SERVICE_URL`, and `COMPANY_JOBS_INTERNAL_TOKEN`. The command only binds historical UUID assignments to verified, pre-migration membership instances in the job's company. It records completion in Hiring. If an upstream lookup fails, retry before opening recruiter writes. Completed batches can be retried safely.
3. Check the unresolved count reported by the command. To inspect unresolved UUID assignments in Hiring, select applications with `recruiterUserId IS NOT NULL` and `recruiterMembershipId IS NULL`. Those assignments and their statuses and history remain stored. They grant no recruiter chat access or assignment-based status changes. Numeric legacy assignments retain their isolated development handling. Resume writes after the cutover and all live checks are deployed.

Post-migration memberships carry a join timestamp and are ineligible for the cutover. If an eligible membership ends during a lookup, the recorded binding can only reference that ended instance. Live checks deny it even if the recruiter has already rejoined.

### Departure delivery and reassignment

Complete the Phase 1 assignment cutover before the Phase 2 rollout. Pause recruiter assignment writes during migration. Apply `20261215160000_lease_membership_outbox` in Company & Jobs and `20261215160000_add_application_assignments` in Hiring, regenerate both Prisma clients, and deploy Hiring's event receiver before enabling the worker.

Set `HIRING_SERVICE_URL` in Company & Jobs and the same `HIRING_MEMBERSHIP_EVENTS_TOKEN` in Company & Jobs and Hiring. Use a credential distinct from `HIRING_INTERNAL_TOKEN` and development recruiter credentials. Set `MEMBERSHIP_OUTBOX_ENABLED=true` in Company & Jobs after Hiring is ready. With the worker disabled, departures still write durable outbox rows and live authorization still revokes access.

Workers claim due rows under PostgreSQL row locks and use 15-second leases. The HTTP request runs after the claim commits and has a three-second deadline. Unacknowledged events retry indefinitely with jittered exponential backoff capped at five minutes. During shutdown, the worker stops taking new claims and waits for its current attempt. After a restart, a worker can reclaim an expired lease. Hiring records each event and ended membership instance and applies assignment changes in one transaction.

Inspect pending or repeatedly failing deliveries in `MembershipOutbox` using `deliveredAt IS NULL` and the `attemptCount`, `nextAttemptAt`, `leaseUntil`, and `lastError` columns. Repair the receiver or credential and let the same event retry. An operator can bring forward `nextAttemptAt` on an undelivered row whose lease has expired. Keep the original event ID and payload so the consumer can detect duplicates and conflicts.

Hiring moves departed `SHORTLISTED` and `INTERVIEW` assignments to the owner queue. `ACCEPTED` and `REJECTED` remain closed. The migration preserves legacy assignments with unverified company ownership outside the queue. To review unresolved UUID assignments in Hiring, look for `assignmentState = 'AWAITING_REASSIGNMENT'` with a null `recruiterCompanyId`. Manual reassignment preserves recruitment status and writes separate audit history. Existing candidate history stays readable, and replacement chat stays paused until handoff. [Reassignment API](../../KHDIMALINK_API_RESPONSES.md#application-reassignment)

## Tests

Run `npm test` with `COMPANY_JOBS_TEST_DATABASE_URL` pointing to a disposable, migrated Company & Jobs database. Run `npm run test:identity-memberships` with that variable and `IDENTITY_TEST_DATABASE_URL` pointing to a separate disposable, migrated Identity database. Install dependencies and generate Prisma clients for both services. The integration suite starts both apps on loopback ports and exercises real Identity registration, login, and service-authenticated recruiter lookups.
