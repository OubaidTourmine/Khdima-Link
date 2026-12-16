# Company & Jobs recruiter membership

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

Apply the Company & Jobs Prisma migrations to add `CompanyMember` and `CompanyRole`. Existing companies have no members until provisioned.

- In Company & Jobs, set `JWT_PUBLIC_KEY_B64` to the matching Identity Ed25519 public key in base64 SPKI DER format.
- Set `IDENTITY_SERVICE_URL` in Company & Jobs and share a dedicated `IDENTITY_RECRUITER_LOOKUP_TOKEN` between Company & Jobs and Identity. Identity uses that credential for `GET /internal/recruiters/:userId`, which returns `204` only for an existing active recruiter.
- Keep the existing `COMPANY_JOBS_INTERNAL_TOKEN` for Hiring’s internal calls. Use distinct secrets for the two internal credentials.

A trusted operator with Company & Jobs database access can provision the first owner after verifying that the chosen recruiter represents the company. Run from `micro-services/company-jobs` with the Company & Jobs database and Identity lookup configuration in the environment. Set `COMPANY_ID` and `IDENTITY_USER_ID` to the company ID and recruiter UUID being provisioned.

```sh
npm run bootstrap:company-owner -- "$COMPANY_ID" "$IDENTITY_USER_ID"
```

The command verifies the target with Identity and requires both an existing company with no members and a recruiter without a current membership. Member changes serialize per company. At least one owner is required after provisioning.

## Member management

Send a real Identity access token in the Bearer header. The service derives the acting UUID from the verified JWT and checks for an `OWNER` membership in the requested company. The UUID on a write identifies the target member.

| Method and path | Operation |
| --- | --- |
| `GET /api/company-jobs/companies/:companyId/members` | List company members. |
| `POST /api/company-jobs/companies/:companyId/members` | Add an active Identity recruiter. Accepts an `identityUserId` UUID and a `role` of `OWNER` or `RECRUITER`. |
| `PATCH /api/company-jobs/companies/:companyId/members/:userId` | Set the existing member’s company role. Accepts an object with a single `role` field. |
| `DELETE /api/company-jobs/companies/:companyId/members/:userId` | Remove membership. |

The routes return `401` for missing or invalid authentication, `403` for a valid user role or company role without permission, and `404` for a missing company membership or target. Adding an existing member returns `409` with `{"error":"Recruiter already belongs to this company"}` for the same company or `{"error":"Recruiter already belongs to another company"}` for a different company. Removing or demoting the last owner also returns `409`. Identity lookup failures during a grant or promotion deny the write. A recruiter must leave their current company before an owner can add them to a different one.

## Internal lookup for Hiring

After verifying a recruiter JWT, Hiring passes its subject to `GET /internal/recruiters/:userId/company` with `COMPANY_JOBS_INTERNAL_TOKEN` in the Bearer header. The service returns `200 {"companyId":4}` or `404 {"error":"Company membership not found"}`. This replaces `GET /internal/recruiters/:userId/companies` and its optional job filter.

Hiring uses `GET /internal/companies/:companyId/recruiters/:userId` for the live, company-scoped permission check. A `200` returns `companyId`, `identityUserId`, `role` and `canRecruit`. A missing membership returns `404`. Hiring requires a positive permission and confirms that the job belongs to the resolved company before granting access to its applications.

The response describes current company membership. Hiring’s user authentication remains responsible for Identity claims and account policy. Company & Jobs verifies JWTs locally on the member-management routes, so a change to the acting user’s Identity account can take up to the JWT expiration to affect local verification.

## Recruiter departure

Removing a member deletes their Company & Jobs membership. Hiring's job list, application lists, application and CV access, and status updates use live membership and job ownership checks, so the removed recruiter loses access to that company's resources. The existing assignment stays on the application, and Hiring's status transition logic can still reject changes by a different recruiter based on that assignment. [Membership removal](src/modules/memberships/membership-service.ts) · [Hiring authorization and status transitions](../hiring/src/modules/applications/application-service.ts)

Hiring's internal chat context continues to expose the stored participant IDs and application status. Communication uses these values and the conversation's participants to authorize access. A departed recruiter with a valid Identity token and a matching assignment can still read and send in `SHORTLISTED`, `INTERVIEW`, or `ACCEPTED`, and can read in `REJECTED`. Departure-driven chat revocation and application reassignment are follow-up work. [Hiring chat context](../hiring/src/modules/applications/application-service.ts) · [Communication chat policy](../communication/src/chat-access-policy.ts) · [Conversation authorization](../communication/src/modules/conversations/conversation-service.ts)

## Tests

Run `npm test` with `COMPANY_JOBS_TEST_DATABASE_URL` pointing to a disposable, migrated Company & Jobs database. Run `npm run test:identity-memberships` with that variable and `IDENTITY_TEST_DATABASE_URL` pointing to a separate disposable, migrated Identity database. Install dependencies and generate Prisma clients for both services. The membership suite starts both apps on loopback ports and exercises real Identity registration and login.
