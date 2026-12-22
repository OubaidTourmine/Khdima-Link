# KhdimaLink API responses

Examples use sample values and the fields emitted by the active service code. Shapes come from the linked handlers, serializers, and test assertions. The browser’s deployed origin, proxy routes, and CORS behavior were not verified. The URLs below use the local service entry points. Replace the origins if the frontend uses a proxy. [Hiring listener](micro-services/hiring/src/server.ts) · [Communication listener](micro-services/communication/src/server.ts)

```sh
IDENTITY_URL=http://localhost:3000  # Run Identity with PORT=3000 for these local examples.
HIRING_URL=http://localhost:3002
COMMUNICATION_URL=http://localhost:3003
COMPANY_JOBS_URL=http://localhost:3001
RECRUITER_JWT='<Identity recruiter access token>'
OWNER_JWT='<Identity recruiter access token for a company owner>'
CHAT_JWT='<Identity candidate or recruiter access token>'
```

## Recruiter account setup

Register and sign in through Identity. Registration creates the recruiter account. Company & Jobs creates the membership when the recruiter creates a company or accepts an invitation.

```sh
curl -i "$IDENTITY_URL/auth/register" \
  -H 'Content-Type: application/json' \
  -d '{"firstName":"Sara","lastName":"Amrani","email":"sara@example.com","password":"example-password-123","role":"RECRUITER"}'

curl -i "$IDENTITY_URL/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"email":"sara@example.com","password":"example-password-123"}'
```

Both routes are public. Registration takes first and last names of 1–100 characters, an email address, a password of 12–128 characters and the Identity role `RECRUITER`. Identity trims names and email and lowercases the email.

```json
{
  "user": {
    "id": "cb926f91-66d6-4dff-9cc1-6ada4a5d8c3a",
    "email": "sara@example.com",
    "role": "RECRUITER",
    "firstName": "Sara",
    "lastName": "Amrani"
  }
}
```

| Identity request | Success | Error responses |
| --- | --- | --- |
| `POST /auth/register` | `201` with the user wrapper above | `400 {"error":"Invalid request body"}`, `409 {"error":"Email already in use"}` |
| `POST /auth/login` | `200 {"accessToken":"<JWT>","user":{...}}` and an HTTP-only `refresh_token` cookie. For MFA accounts, `202 {"mfaRequired":true,"challengeToken":"<token>"}`. | `400 {"error":"Invalid request body"}`, `401 {"error":"Invalid credentials"}` |
| `POST /auth/mfa/challenge` when login returns `202` | Send `{"challengeToken":"<token>","code":"<TOTP or recovery code>"}`. Returns `200` with the same session response and cookie as login. | `400 {"error":"Invalid request body"}`, `401 {"error":"Invalid or expired two-factor challenge"}`, `401 {"error":"Invalid or already used two-factor code"}`, `401 {"error":"Invalid or already used recovery code"}`, or `409 {"error":"Two-factor authentication is not enabled"}` |

Malformed JSON returns `400 {"error":"Malformed JSON"}`. Unexpected Identity errors return `500 {"error":"Internal server error"}`. Set `Authorization: Bearer <accessToken>` on authenticated Company & Jobs requests. After login, call `GET /api/company-jobs/companies/me`. A `404 {"error":"Company membership not found"}` is the state in which the frontend can offer company creation and check the invitation inbox.

## Company creation — `POST /api/company-jobs/companies`

Send a recruiter access token. The service creates the company and the token subject’s `OWNER` membership in one transaction. Company IDs are unique and display names may be shared.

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
    "contactEmail": "jobs@sqli.com"
  }'
```

**201 Created** returns the new company and membership. Omitted `website`, `contactEmail`, `foundedYear`, and `linkedinUrl` fields are returned as `null`. Creation also accepts `"contactEmail":null`. `logoUrl` starts as `null`. The same token can immediately retrieve `{"companyId":42}` from Hiring’s `GET /api/recruiter/company`.

| Field | Request validation |
| --- | --- |
| `name`, `industry`, `country`, `city`, `description` | Required on create. Trimmed nonempty strings up to 150, 100, 100, 100 and 5,000 characters, respectively. |
| `companySize` | Required on create. One of `1-10`, `11-50`, `51-200`, `201-500`, `501-1000`, `1001-5000`, `5001-10000` or `10001+`. |
| `website` | Optional absolute HTTP(S) URL up to 2,048 characters without embedded credentials. |
| `contactEmail` | Optional single email address up to 254 characters after trimming. |
| `foundedYear` | Optional integer from 1800 through the current UTC year. |
| `linkedinUrl` | Optional HTTPS LinkedIn URL with a `/company/<slug>` path on `linkedin.com` or `www.linkedin.com`, no custom port or embedded credentials, and at most 2,048 characters. |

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
    "website": null,
    "contactEmail": "jobs@sqli.com",
    "foundedYear": null,
    "linkedinUrl": null,
    "logoUrl": null
  },
  "membership": {
    "companyId": 42,
    "identityUserId": "cb926f91-66d6-4dff-9cc1-6ada4a5d8c3a",
    "role": "OWNER"
  }
}
```

| HTTP | Example body | Condition |
| --- | --- | --- |
| 400 | `{"error":"name must be a non-empty string of at most 150 characters"}` | Missing required field, invalid value, or unsupported field such as an owner ID or role. Malformed JSON returns `{"error":"invalid_json"}`. |
| 401 | `{"error":"Unauthorized"}` | Missing or invalid Bearer token. Includes `WWW-Authenticate: Bearer`. |
| 403 | `{"error":"Recruiter access is required"}` | Verified user role other than recruiter. |
| 409 | `{"error":"Recruiter already belongs to another company"}` | The recruiter already has a membership in either role, including a concurrent request that assigned one. |
| 413 | `{"error":"payload_too_large"}` | JSON exceeds the 100 KB body limit. |
| 415 | `{"error":"unsupported_media_type"}` | Unsupported JSON charset or content encoding. |
| 500 | `{"error":"Internal server error"}` | Unexpected internal failure. |
| 503 | `{"error":"Recruiter authentication unavailable"}` | JWT-shaped Bearer token supplied while Company & Jobs lacks a usable verification key. |

## Company profiles

### Public profile — `GET /api/company-jobs/companies/:id`

```sh
curl -i "$COMPANY_JOBS_URL/api/company-jobs/companies/42"
```

**200 OK** returns the public profile, including `logoUrl` when uploaded. This route is public. `contactEmail` is available in the authenticated company profile. Legacy profile values and unset optional fields may be `null`.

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
    "foundedYear": 1990,
    "linkedinUrl": null,
    "logoUrl": "/api/company-jobs/companies/42/logo"
  }
}
```

### My company profile — `GET /api/company-jobs/companies/me`

```sh
curl -i "$COMPANY_JOBS_URL/api/company-jobs/companies/me" \
  -H "Authorization: Bearer $RECRUITER_JWT"
```

**200 OK** returns `{"company":{...},"membership":{"role":"OWNER"}}`. The company has the public fields and `contactEmail` as a string or `null`. A regular company member receives `"role":"RECRUITER"`. Save the quoted `Membership-ETag` response header for company deletion or voluntary departure.

### Edit my company profile — `PATCH /api/company-jobs/companies/me`

```sh
curl -i -X PATCH "$COMPANY_JOBS_URL/api/company-jobs/companies/me" \
  -H "Authorization: Bearer $RECRUITER_JWT" \
  -H 'Content-Type: application/json' \
  -d '{"city":"Casablanca","website":null,"contactEmail":"careers@sqli.com"}'
```

**200 OK** returns the same authenticated profile shape with the updated `company` and `"membership":{"role":"OWNER"}`. Use `country` and `city` for the location fields. Supply at least one editable field. Omitted fields retain their values. Send `null` to clear `website`, `contactEmail`, `foundedYear`, or `linkedinUrl`. `contactEmail` accepts a single address up to 254 characters after trimming. Use the logo upload route for image bytes. [Validation and legacy profiles](micro-services/company-jobs/README.md#company-profiles)

| HTTP | Example body | Condition |
| --- | --- | --- |
| 400 | `{"error":"Invalid company ID"}` | The public ID is outside the positive 32-bit integer range or contains invalid characters. |
| 400 | `{"error":"Company update must include at least one profile field"}` | The patch is empty. Malformed JSON returns `{"error":"invalid_json"}`. |
| 401 | `{"error":"Unauthorized"}` | Missing or invalid Bearer token on a `/me` route. |
| 403 | `{"error":"Recruiter access is required"}` | The verified user is not a recruiter. |
| 403 | `{"error":"Company owner access is required"}` | The recruiter is a member but no longer an owner, or has never held the owner role. |
| 404 | `{"error":"Company not found"}` | The public company ID does not exist. |
| 404 | `{"error":"Company membership not found"}` | The recruiter has no membership for the request, including a membership removed before the profile edit takes the lock. |

The existing Company & Jobs authentication, JSON parser, and internal error responses also apply to the relevant profile routes. [Company creation error table](#company-creation--post-apicompany-jobscompanies)

### Company logo

Deploy Company & Jobs migration `20261218120000_add_company_contact_and_logo` before using the updated profile API. Existing companies start with a null contact email and no logo.

| Request | Auth and inputs | Success |
| --- | --- | --- |
| `PUT /api/company-jobs/companies/me/logo` | Current `OWNER` with a recruiter JWT. Send the file bytes as the request body and set `Content-Type` to `image/png`, `image/jpeg`, or `image/webp`. Maximum 2 MiB (2,097,152 bytes). | `200 {"logoUrl":"/api/company-jobs/companies/42/logo"}` for either the first upload or a replacement. |
| `GET /api/company-jobs/companies/:id/logo` | Public. Positive 32-bit company ID. | `200` with the image bytes, stored `Content-Type`, `X-Content-Type-Options: nosniff`, `Cache-Control: public, no-cache`, and `ETag`. A matching `If-None-Match` returns `304` with no body. |

| HTTP | Response |
| --- | --- |
| 400 | `{"error":"Company logo body is required"}` for an empty upload or `{"error":"Invalid company ID"}` for an invalid read path. |
| 401 | `{"error":"Unauthorized"}` and `WWW-Authenticate: Bearer` for a missing or invalid upload token. |
| 403 | `{"error":"Recruiter access is required"}` for another Identity role or `{"error":"Company owner access is required"}` for a regular member. |
| 404 | `{"error":"Company membership not found"}` on an upload without membership or `{"error":"Company logo not found"}` on a read without a stored logo. |
| 413 | `{"error":"payload_too_large"}` from the service. A reverse proxy can issue its own `413` response. |
| 415 | `{"error":"Company logo must use image/png, image/jpeg, or image/webp"}`, `{"error":"Company logo bytes do not match the declared image type"}`, or `{"error":"unsupported_media_type"}` for an unsupported content encoding. |
| 500 | `{"error":"Internal server error"}` on unexpected failure. |
| 503 | `{"error":"Recruiter authentication unavailable"}` when token verification is unavailable. |

Pass a browser `File` directly to `fetch`. Set `companyJobsBase` to the Company & Jobs origin or its same-origin proxy prefix, without a trailing slash. The Compose frontend uses `/micro-services/company-jobs` as that prefix and sets a 2 MiB request-body limit there. [Proxy configuration](docker/nginx.conf) · [NGINX request-body limit](https://nginx.org/en/docs/http/ngx_http_core_module.html#client_max_body_size)

```js
const saved = await fetch(`${companyJobsBase}/api/company-jobs/companies/me/logo`, {
  method: "PUT",
  headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": file.type },
  body: file,
});
if (!saved.ok) throw new Error(`Logo upload failed (${saved.status})`);
const { logoUrl } = await saved.json();
logoImage.src = `${companyJobsBase}${logoUrl}?v=${Date.now()}`;
```

## Team Management

Listing members, changing roles, and removing members require an Identity recruiter access token in `Authorization: Bearer $OWNER_JWT` and current `OWNER` membership in the company. Use the ID from `GET /api/company-jobs/companies/me` for `:companyId`. The only company roles are `OWNER` and `RECRUITER`.

### List team members

```sh
curl -i "$COMPANY_JOBS_URL/api/company-jobs/companies/42/members" \
  -H "Authorization: Bearer $OWNER_JWT"
```

**200 OK**

```json
{
  "members": [
    {
      "companyId": 42,
      "identityUserId": "cb926f91-66d6-4dff-9cc1-6ada4a5d8c3a",
      "firstName": "Sara",
      "lastName": "Amrani",
      "email": "sara@company.com",
      "role": "OWNER",
      "isCurrentUser": true,
      "isProtected": true,
      "membershipTag": "\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\""
    },
    {
      "companyId": 42,
      "identityUserId": "85d912eb-d9cf-493f-a49d-0548be7c7b51",
      "firstName": "Mohamed",
      "lastName": "Ali",
      "email": "mohamed@company.com",
      "role": "RECRUITER",
      "isCurrentUser": false,
      "isProtected": false,
      "membershipTag": "\"BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB\""
    }
  ]
}
```

`isProtected` identifies the sole current owner. `isCurrentUser` identifies the caller. Missing Identity records return `null` for `firstName`, `lastName`, and `email`. Emails are returned only by this owner-authorized list. Responses use `Cache-Control: no-store`.

### Change a role or remove a member

Set `MEMBER_TAG` to the target member’s `membershipTag`, including its quotes. Send that value as `If-Match` for both actions. The server accepts older callers that omit the header.

```sh
curl -i -X PATCH "$COMPANY_JOBS_URL/api/company-jobs/companies/42/members/$MEMBER_ID" \
  -H "Authorization: Bearer $OWNER_JWT" \
  -H "If-Match: $MEMBER_TAG" \
  -H 'Content-Type: application/json' \
  -d '{"role":"OWNER"}'

curl -i -X DELETE "$COMPANY_JOBS_URL/api/company-jobs/companies/42/members/$MEMBER_ID" \
  -H "Authorization: Bearer $OWNER_JWT" \
  -H "If-Match: $MEMBER_TAG"
```

Changing a role returns **200 OK** with `{"companyId":42,"identityUserId":"85d912eb-d9cf-493f-a49d-0548be7c7b51","role":"OWNER"}`. Removal takes no body and returns **204 No Content**. Invite a recruiter with `POST /api/company-jobs/companies/me/invitations` and follow the [invitation contract](#recruiter-invitations).

| HTTP | Example body | Condition |
| --- | --- | --- |
| 400 | `{"error":"Invalid membership precondition"}` | Malformed `If-Match`. Invalid input can also return `Invalid company ID`, `Invalid Identity user ID`, `Invalid company role`, `Invalid membership request body`, or `Malformed membership request` in the same error wrapper. |
| 401 | `{"error":"Unauthorized"}` | Missing or invalid access token. |
| 403 | `{"error":"Company owner access is required"}` | A member of this company lacks owner permissions. A non-recruiter receives `{"error":"Recruiter access is required"}`. |
| 404 | `{"error":"Company membership not found"}` | The membership is missing or outside the caller's company. A missing company can return `{"error":"Company not found"}`. |
| 409 | `{"error":"The company must retain at least one owner"}` | Removing or demoting the last owner. Invitation conflicts use the invitation contract. |
| 412 | `{"error":"Membership has changed"}` | The tag refers to a previous membership instance. Reload the list before retrying. |
| 413 | `{"error":"Membership request is too large"}` | Role update JSON exceeds 100 KB. |
| 503 | `{"error":"Identity recruiter lookup unavailable"}` | Identity lookup failed while retrieving the table or verifying a promotion. |

A promotion can return `404 {"error":"Recruiter not found"}` when Identity reports that the target is ineligible. Shared authentication and service errors apply. [Company creation error table](#company-creation--post-apicompany-jobscompanies)

## Recruiter invitations

Use an owner’s recruiter token to create or list invitations for their company. The creation body contains one `email` field for an existing active recruiter. The address is trimmed and lowercased. Use the recipient’s recruiter token to list, accept, or decline their invitations. Any current owner of the inviting company can cancel a pending invitation.

```sh
curl -i "$COMPANY_JOBS_URL/api/company-jobs/companies/me/invitations" \
  -H "Authorization: Bearer $OWNER_JWT" \
  -H 'Content-Type: application/json' \
  -d '{"email":"recruiter@example.com"}'

curl -i -X PATCH "$COMPANY_JOBS_URL/api/company-jobs/invitations/$INVITATION_ID/accept" \
  -H "Authorization: Bearer $RECRUITER_JWT"
```

The creation response is `201 Created`. It contains only invitation metadata.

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

| Route | Success response |
| --- | --- |
| `GET /api/company-jobs/companies/me/invitations` | `200 {"invitations":[...]}` with the owner’s company invitations. |
| `GET /api/company-jobs/invitations/me` | `200 {"invitations":[...]}` with the recipient’s invitations. |
| `PATCH /api/company-jobs/invitations/:id/accept` | `200 {"invitation":{...}}` with status `ACCEPTED`. Creates the recipient’s `RECRUITER` membership and closes their competing pending invitations. |
| `PATCH /api/company-jobs/invitations/:id/decline` | `200 {"invitation":{...}}` with status `DECLINED`. |
| `PATCH /api/company-jobs/invitations/:id/cancel` | `200 {"invitation":{...}}` with status `CANCELLED`. |

Actions take no body and use the invitation UUID in the path. The action time appears in `respondedAt`. Natural expiration leaves `respondedAt` null. Listings are newest first and include invitation history by default. Append `?status=PENDING` to either list route to get only unexpired pending invitations. An empty list is `200 {"invitations":[]}`.

```sh
curl -i "$COMPANY_JOBS_URL/api/company-jobs/companies/me/invitations?status=PENDING" \
  -H "Authorization: Bearer $OWNER_JWT"

curl -i "$COMPANY_JOBS_URL/api/company-jobs/invitations/me?status=PENDING" \
  -H "Authorization: Bearer $RECRUITER_JWT"
```

| HTTP | Example body | Condition |
| --- | --- | --- |
| 400 | `{"error":"Invalid recruiter email"}` | Invalid email. A malformed body or ID can return `{"error":"Invitation request must include only email"}` or `{"error":"Invalid invitation ID"}`. |
| 400 | `{"error":"Invitation status filter must be PENDING"}` | Any other value or multiple values for `status`. |
| 401 | `{"error":"Unauthorized"}` | Missing or invalid recruiter access token. |
| 403 | `{"error":"Company owner access is required"}` | The caller is a member of the inviting company without owner access. A verified non-recruiter receives `{"error":"Recruiter access is required"}`. |
| 404 | `{"error":"Invitation not found"}` | The invitation is missing or outside the caller’s scope. A company list or creation without membership returns `{"error":"Company membership not found"}`. Acceptance can return `{"error":"Recruiter not found"}` if the recipient is no longer eligible. |
| 409 | `{"error":"Invitation could not be created"}` | Unavailable recipient, existing membership, or duplicate pending invitation. |
| 409 | `{"error":"Invitation is no longer pending"}` | The invitation has already been accepted, declined, or cancelled. |
| 409 | `{"error":"Recruiter already belongs to a company"}` | An otherwise pending acceptance conflicts with an existing membership. |
| 410 | `{"error":"Invitation has expired"}` | The seven-day invitation lifetime elapsed. |
| 503 | `{"error":"Identity recruiter lookup unavailable"}` | Company & Jobs could not check Identity eligibility. |

The invite form submits an email and the recipient finds the invitation in the authenticated inbox. Invitation records in both views contain the metadata shown above. Delivery is through the inbox. Shared authentication, JSON parser, and service errors apply. [Company creation error table](#company-creation--post-apicompany-jobscompanies)

### Browser example

Set `companyJobsBase` to the Company & Jobs origin or same-origin proxy prefix, and use the access token returned by Identity. A new recruiter can use the company profile request to choose between Company Management and onboarding.

```js
const api = `${companyJobsBase}/api/company-jobs`;
const auth = { Authorization: `Bearer ${accessToken}` };
const profile = await fetch(`${api}/companies/me`, { headers: auth });

if (profile.ok) {
  const { company, membership } = await profile.json();
  renderCompany(company, { canManage: membership.role === "OWNER" });
} else if (profile.status === 404) {
  const inbox = await fetch(`${api}/invitations/me?status=PENDING`, { headers: auth });
  if (!inbox.ok) throw new Error(`Could not load invitations (${inbox.status})`);
  renderOnboarding((await inbox.json()).invitations);
} else {
  throw new Error(`Could not load company (${profile.status})`);
}

// Run from the recipient's accept button. Use "decline" for the decline button.
async function respondToInvitation(id, action) {
  const response = await fetch(`${api}/invitations/${encodeURIComponent(id)}/${action}`, {
    method: "PATCH",
    headers: auth,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result.invitation;
}
```

Refresh the inbox after either response. After acceptance, reload `/companies/me` to obtain the company and membership role. Owners can refresh `/companies/me/invitations?status=PENDING` after sending or cancelling an invitation. Use `POST /companies/me/invitations` with `{"email":"recruiter@example.com"}` and a JSON content type for the invite form. These paths are relative to `api` in the example.

## Company deletion

`DELETE /api/company-jobs/companies/me` requires an Identity recruiter access token and current `OWNER` membership. The server resolves the company from that membership. A sole owner can use this endpoint. Send no request body and include the quoted `Membership-ETag` from the company profile in `If-Match`. Keep that exact tag for retries of the same confirmation.

```sh
curl -i "$COMPANY_JOBS_URL/api/company-jobs/companies/me" \
  -H "Authorization: Bearer $OWNER_JWT"

# Set MEMBERSHIP_ETAG to the full Membership-ETag header value, including its quotes.
curl -i -X DELETE "$COMPANY_JOBS_URL/api/company-jobs/companies/me" \
  -H "Authorization: Bearer $OWNER_JWT" \
  -H "If-Match: $MEMBERSHIP_ETAG"
```

```http
HTTP/1.1 204 No Content
Cache-Control: no-store
```

| HTTP | Body and condition |
| --- | --- |
| 400 | `{"error":"Invalid membership precondition"}` when an owner sends a malformed `If-Match`, including `*`. |
| 401 | `{"error":"Unauthorized"}` for missing or invalid authorization. Includes `WWW-Authenticate: Bearer`. |
| 403 | `{"error":"Recruiter access is required"}` for a verified non-recruiter. |
| 403 | `{"error":"Company owner access is required"}` for a regular company member. |
| 404 | `{"error":"Company membership not found"}` when the caller has no current membership or it ends during the request. A retry after successful deletion gets this response while the caller has no company. |
| 412 | `{"error":"Membership has changed"}` when an owner's tag refers to a previous membership. A delayed retry cannot delete a newly joined or created company. |
| 428 | `{"error":"Membership If-Match header is required"}` when an owner omits the header. |
| 500 | `{"error":"Internal server error"}` on an unexpected failure. Refresh the company profile to determine whether to retry. |
| 503 | `{"error":"Recruiter authentication unavailable"}` when a JWT-shaped credential is supplied and the server cannot verify tokens. |

Deletion sets the company's `deletedAt`, ends every membership, cancels pending invitations, and records the membership departure events in one database transaction. Acceptance of an invitation cancelled by deletion returns `409 {"error":"Invitation is no longer pending"}`. Public reads of the profile, logo, and jobs return `404` and the jobs are omitted from search and counts. A new application to a deleted company's job returns `404 {"error":"Job not found or not available"}` once Hiring has validated the candidate's CV.

Hiring and Communication revoke access using live authorization checks, including on previously connected sockets. The outbox still delivers each `MembershipEnded` event for assignment reconciliation. Candidates can continue to read their own application and conversation history. CVs, messages, and status history are preserved. Recruiter Identity accounts remain active and their existing valid tokens can be used to create or join a different company.

After a `204`, clear the cached company, team, recruiter jobs, and application data. Leave the old company's chat views and redirect the recruiter to the account setup screen with their current Identity session. On a retry that returns `404`, refresh `GET /api/company-jobs/companies/me` and show account setup if it still returns `404`. On `412`, reload the company and ask for a new confirmation before any deletion.

Apply Company & Jobs migration `20261218130000_add_company_deleted_at` before deploying the updated services. It adds a nullable timestamp and keeps existing companies active. Deploy the updated access checks with deletion. Requests authorized before deletion can still be in flight across the separate service databases.

## Recruiter departure

`DELETE /api/company-jobs/companies/me/membership` uses the recruiter token and the quoted `Membership-ETag` header previously returned by `GET /api/company-jobs/companies/me`.

```sh
curl -i -X DELETE "$COMPANY_JOBS_URL/api/company-jobs/companies/me/membership" \
  -H "Authorization: Bearer $RECRUITER_JWT" \
  -H "If-Match: $MEMBERSHIP_ETAG"
```

| HTTP | Response |
| --- | --- |
| 204 | Empty body. The specified membership ended or the caller has no current membership. |
| 400 | `{"error":"Invalid membership precondition"}` for a malformed tag. |
| 401 | `{"error":"Unauthorized"}` for a missing or invalid recruiter token. |
| 403 | `{"error":"Recruiter access is required"}` for a verified non-recruiter. |
| 409 | `{"error":"The company must retain at least one owner"}`. |
| 412 | `{"error":"Membership has changed"}` for a stale tag when a later membership exists. |
| 428 | `{"error":"Membership If-Match header is required"}`. |

Owners can still remove members with `DELETE /api/company-jobs/companies/:companyId/members/:userId`. For conditional removal, send the target member's quoted `membershipTag` from the owner-only list as `If-Match`. Both operations revoke recruiter access on subsequent authorization checks, including on already-connected sockets. Candidates retain readable history and their cursor. Sending pauses when no eligible recruiter is assigned. [Deployment and cutover](micro-services/company-jobs/README.md#deployment-and-historical-assignments)

## Company & Jobs endpoint inventory

Paths below are relative to the Company & Jobs service origin. Express also handles `HEAD` for `GET` routes. The audit covered the mounted routers, application code, infrastructure, tests, scripts, and documentation across the repository. The checked-in frontend is a static service launcher, so Company Management consumers outside this repository could not be inspected.

| Method and path | Disposition and caller |
| --- | --- |
| `GET /health` | Retained. Compose health check and NGINX health proxy. |
| `GET /api/company-jobs/jobs` | Retained. Published job browsing contract and regression tests. |
| `GET /api/company-jobs/jobs/:id` | Retained. Published job detail and Hiring candidate application submission. |
| `POST /api/company-jobs/companies` | Retained and extended with `contactEmail`. Recruiter onboarding and Hiring integration tests. |
| `GET /api/company-jobs/companies/:id` | Retained. Documented public company profile and regression tests. Confirm external frontend usage before any future removal. |
| `GET /api/company-jobs/companies/me` | Retained and extended. Company Management profile and membership tag lookup. |
| `PATCH /api/company-jobs/companies/me` | Retained and extended. Owner profile editing. |
| `DELETE /api/company-jobs/companies/me` | Added. Owner soft-deletes the current company and revokes all memberships. Requires `If-Match`. |
| `PUT /api/company-jobs/companies/me/logo` | Added. Owner logo upload and replacement. |
| `GET /api/company-jobs/companies/:id/logo` | Added. Browser logo display. |
| `POST /api/company-jobs/companies/me/invitations` | Retained. Owner invitation form; calls Identity recruiter email lookup. |
| `GET /api/company-jobs/companies/me/invitations` | Retained with a pending filter. Owner invitation list. |
| `GET /api/company-jobs/invitations/me` | Retained with a pending filter. Recipient inbox. |
| `PATCH /api/company-jobs/invitations/:id/accept` | Retained. Recipient joins the company; calls Identity eligibility lookup. |
| `PATCH /api/company-jobs/invitations/:id/decline` | Retained. Recipient declines. |
| `PATCH /api/company-jobs/invitations/:id/cancel` | Retained. Owner cancels. Covered by the documented team workflow and tests. Confirm external frontend usage before any future removal. |
| `GET /api/company-jobs/companies/:companyId/members` | Retained. Owner team table; calls Identity for member profiles. |
| `PATCH /api/company-jobs/companies/:companyId/members/:userId` | Retained. Role management; checks Identity eligibility for promotions. |
| `DELETE /api/company-jobs/companies/:companyId/members/:userId` | Retained. Owner removes a member and queues a departure event for Hiring. |
| `DELETE /api/company-jobs/companies/me/membership` | Retained. Voluntary departure, access revocation, and Hiring reassignment. |
| `POST /api/company-jobs/companies/:companyId/members` | Removed with its rejection-only controller. It previously returned `405` and had no working membership operation or runtime caller. The invitation route handles recruiter consent. The removed path returns `404 {"error":"not_found"}` for valid JSON requests. |
| `GET /internal/companies/:companyId/jobs` | Retained. Hiring recruiter jobs list. |
| `GET /internal/companies/:companyId/jobs/:jobId` | Retained. Hiring company-scoped job ownership. |
| `GET /internal/companies/:companyId/recruiters/:userId` | Retained. Hiring live membership checks, including chat access and assignment checks. |
| `GET /internal/recruiters/:userId/company` | Retained. Hiring single-company discovery. Historical plural references refer to a route already removed before this audit. |
| `POST /internal/jobs/summaries` | Retained. Communication conversation metadata. |
| `GET /api/company-jobs/status` | Removed with its controller and service. The only caller was a scaffold regression test. Compose and NGINX use `/health`. Returns `404 {"error":"not_found"}`. |

The Company & Jobs internal routes use `Authorization: Bearer <COMPANY_JOBS_INTERNAL_TOKEN>`. A missing or wrong request credential returns `401 {"error":"Unauthorized"}` with `WWW-Authenticate: Bearer`. A missing server credential returns `503 {"error":"Internal service unavailable"}`. Unexpected failures return `500 {"error":"Internal server error"}`.

| Preserved health, catalog, and internal routes | Request and response |
| --- | --- |
| `GET /health` | Public. `200 {"status":"ok","service":"company-jobs"}`, with the configured service name. |
| `GET /api/company-jobs/jobs` | Public. Optional `page` (default 1), `limit` (default 10, max 100), `search`, `location`, and `workMode` (`REMOTE`, `HYBRID`, `ONSITE`). `200` with `page`, `limit`, `skip`, `total`, `totalPages`, and `jobs`. Invalid pagination or work mode returns `400`. |
| `GET /api/company-jobs/jobs/:id` | Public. `200` with a job object, `400 {"error":"Invalid job ID"}` or `404 {"error":"Job not found"}`. Public job fields are `id`, `title`, `description`, `location`, `workMode`, `companyName`, `skills`, `requirements`, and `responsibilities`. |
| `GET /internal/companies/:companyId/jobs` | Optional `page` (default 1), `limit` (default 10, max 100), `status` (`all`, `active`, `closed`), and `search` (title, max 200 characters). `200 {"jobs":[{"id":41,"companyId":42,"title":"Engineer","location":"Rabat","workMode":"HYBRID","status":"PUBLISHED"}],"counts":{"all":1,"active":1,"closed":0},"pagination":{"page":1,"limit":10,"total":1}}`, `400` for invalid ID or query, or `404 {"error":"Company not found"}`. |
| `GET /internal/companies/:companyId/jobs/:jobId` | `200 {"id":41,"companyId":42}`, `400 {"error":"Invalid company or job ID"}`, or `404 {"error":"Job not found"}` for a missing job or one outside the company. |
| `GET /internal/companies/:companyId/recruiters/:userId` | `200` with `companyId`, `identityUserId`, `role`, `membershipId`, `eligibleForAssignmentBackfill`, and `canRecruit`. `400` for an invalid ID or `404 {"error":"Company membership not found"}`. |
| `GET /internal/recruiters/:userId/company` | `200 {"companyId":42}`, `400` for an invalid UUID, or `404 {"error":"Company membership not found"}`. |
| `POST /internal/jobs/summaries` | JSON `{"jobIds":[41]}`, 1–1,000 positive job IDs, 50 KB limit. `200 {"jobs":[{"id":41,"title":"Engineer","company":{"id":42,"name":"SQLI"}}]}`. Historical metadata stays available to Communication. Hiring sends `"activeCompaniesOnly":true` when authorizing legacy recruiter chat. This omits jobs whose company is deleted. Unknown IDs are omitted. Invalid IDs return `400 {"error":"Invalid jobIds"}`. A non-boolean filter returns `400 {"error":"Invalid activeCompaniesOnly"}`. Shared Company & Jobs JSON parser errors apply. |

## Application reassignment

### List applications awaiting reassignment

```sh
curl -i "$HIRING_URL/api/recruiter/applications/unassigned?page=1&limit=10&status=SHORTLISTED" \
  -H "Authorization: Bearer $OWNER_JWT"
```

`200 OK` returns `{"applications":[{"id":87,"jobId":2102,"status":"SHORTLISTED","assignmentState":"AWAITING_REASSIGNMENT","assignmentVersion":2,"createdAt":"2026-12-15T12:00:00.000Z"}],"pagination":{"page":1,"limit":10,"total":1}}`. Filters include `jobId` and recruitment status `SHORTLISTED` or `INTERVIEW`. The company owner sees their company's verified queue. Applications awaiting an initial shortlist, closed applications, and assignments with unverified company ownership stay outside this queue.

### Reassign an application

```sh
curl -i -X PATCH "$HIRING_URL/api/recruiter/applications/87/assignment" \
  -H "Authorization: Bearer $OWNER_JWT" \
  -H 'Content-Type: application/json' \
  -d '{"recruiterUserId":"cb926f91-66d6-4dff-9cc1-6ada4a5d8c3a","expectedVersion":2}'
```

`200 OK` returns `{"application":{"id":87,"recruiterUserId":"cb926f91-66d6-4dff-9cc1-6ada4a5d8c3a","status":"SHORTLISTED","assignmentState":"ASSIGNED","assignmentVersion":3}}`. Owners may assign themselves. The assignment is bound to the replacement's current membership instance.

| HTTP | Condition |
| --- | --- |
| 400 | Invalid ID, filter, recruiter UUID, or expected version. |
| 401 | Missing or invalid Identity access token. |
| 403 | Verified caller lacks the recruiter or company owner role. |
| 404 | No current company membership, missing application, or application outside the caller's company. |
| 409 | Stale version, application outside the reassignment queue, or unavailable replacement membership. |

Hiring rechecks the owner's role and membership instance after validating the replacement. If the owner has already been demoted or removed, the write is denied. An ended membership event processed before the local transaction also blocks the write. Company & Jobs and Hiring use separate databases, so concurrent departures are reconciled by the event and live access checks.

### Internal departure delivery

Company & Jobs calls Hiring's `POST /internal/membership-events` with the dedicated Bearer credential. The body contains the outbox event `id`, `type: "MembershipEnded"`, and `payload` with `membershipId`, `companyId`, `identityUserId`, `actorUserId`, `role`, and `departedAt`. Hiring returns `204` after committing the event and assignment changes, including on identical redelivery. Conflicting IDs or payloads return `409` for operator review. [Worker configuration and recovery](micro-services/company-jobs/README.md#departure-delivery-and-reassignment)

Reassignment keeps the existing conversation and read cursors. Candidates can read existing history. Sending stays paused and the replacement cannot access the conversation until the chat handoff is implemented. An eligible original assignee retains existing `ACCEPTED` chat behavior and `REJECTED` read-only behavior.

## 1. Recruiter → My Applications

Use an Identity access token with role `RECRUITER` for each request. The sample job ID is `2102`, the application ID is `87`, and the company ID is `4`. Send resource IDs as decimal integers in URL paths and query parameters. Job, application, and company IDs range from 1 to 2,147,483,647. Hiring resolves recruiter identity and access to the job on the server. [Mounted recruiter routes](micro-services/hiring/src/app.ts) · [Recruiter routes](micro-services/hiring/src/modules/applications/application-routes.ts) · [Authorization service](micro-services/hiring/src/modules/applications/application-service.ts)

### Shared recruiter errors

Each recruiter route below can return these exact JSON bodies in addition to its route-specific errors. Company & Jobs responses are translated by Hiring.

| HTTP | Body | Condition |
| --- | --- | --- |
| 401 | `{"error":"Unauthorized"}` | Missing, malformed, expired, or invalid bearer. Includes `WWW-Authenticate: Bearer`. |
| 403 | `{"error":"Forbidden"}` | Verified token with a role other than `RECRUITER`. |
| 503 | `{"error":"Recruiter authentication unavailable"}` | JWT-shaped bearer supplied while Hiring has no usable public key. |
| 503 | `{"error":"Jobs service is not configured"}` | Missing Company & Jobs URL or internal credential. |
| 503 | `{"error":"Jobs service is temporarily unavailable"}` | Company & Jobs returns 503 or the request fails before the deadline. |
| 502 | `{"error":"Jobs service rejected the internal credential"}` | Company & Jobs returns 401 or 403 to Hiring. |
| 502 | `{"error":"Jobs service returned an unexpected response"}` | Unexpected upstream status, including a redirect. |
| 502 | `{"error":"Jobs service returned invalid data"}` | Upstream JSON or response fields fail validation. |
| 504 | `{"error":"Jobs service request timed out"}` | The call or response body exceeds the upstream deadline. |
| 500 | `{"error":"Internal server error"}` | Unexpected exception, for example a database failure. |

Hiring also has a global JSON parser. When it receives malformed JSON with a JSON content type, it returns `400 {"error":"Invalid JSON body"}` before route authentication. Send GET requests without a body. The recruiter middleware sets `Cache-Control: no-store`, with a stricter header on successful CV streams. Framework and proxy errors outside the documented handlers have no verified response shape here. [JWT verifier](micro-services/hiring/src/middleware/identity-auth.ts) · [Recruiter middleware](micro-services/hiring/src/middleware/recruiter-auth.ts) · [Jobs client](micro-services/hiring/src/clients/jobs-client.ts) · [Error handler](micro-services/hiring/src/middleware/error-handler.ts) · [Tests](micro-services/hiring/test/recruiter-jobs.test.ts)

### 1. List recruiter jobs — `GET /api/recruiter/jobs`

```sh
curl -i --get "$HIRING_URL/api/recruiter/jobs" \
  -H "Authorization: Bearer $RECRUITER_JWT" \
  --data-urlencode 'search=Backend' \
  --data-urlencode 'status=active' \
  --data-urlencode 'page=1' \
  --data-urlencode 'limit=10'
```

| Query | Accepted input |
| --- | --- |
| `search` | Optional single string, maximum 200 characters, trimmed by Hiring. Default empty. NUL characters are rejected. |
| `status` | `all` (default), `active` (published jobs), or `closed`. `all` includes drafts. |
| `page` | Decimal integer from 1 to `Number.MAX_SAFE_INTEGER`. Default `1`. |
| `limit` | Decimal integer from 1 to 100. Default `10`. |

Hiring resolves the company from the verified recruiter UUID. Supplying the removed `companyId` query parameter returns `400 {"error":"Unknown query parameter"}`.

**200 OK**

```json
{
  "jobs": [
    {
      "id": 2102,
      "companyId": 4,
      "title": "Backend Developer",
      "location": "Casablanca",
      "workMode": "HYBRID",
      "status": "PUBLISHED",
      "applicationCount": 2
    }
  ],
  "counts": { "all": 3, "active": 1, "closed": 1 },
  "pagination": { "page": 1, "limit": 10, "total": 1 }
}
```

`workMode` is `REMOTE`, `HYBRID`, or `ONSITE`. Job `status` is `DRAFT`, `PUBLISHED`, or `CLOSED`. Counts cover the company jobs matching the search before the status filter. `pagination.total` reflects the selected status. An empty page has `jobs: []` and retains the matching totals. There is no `totalPages` field.

| HTTP | Body |
| --- | --- |
| 400 | `{"error":"Unknown query parameter"}` |
| 400 | `{"error":"Invalid search parameter"}` |
| 400 | `{"error":"Invalid status parameter"}` |
| 400 | `{"error":"Invalid page parameter"}` |
| 400 | `{"error":"Invalid limit parameter"}` |
| 404 | `{"error":"Company membership not found"}` |
| 404 | `{"error":"Company not found"}` |

Also see [shared recruiter errors](#shared-recruiter-errors). [Controller](micro-services/hiring/src/modules/applications/application-controller.ts#L35) · [Jobs response parser](micro-services/hiring/src/clients/jobs-client.ts#L65) · [Counts and pagination](micro-services/company-jobs/src/modules/jobs/job-repository.ts#L15) · [Tests](micro-services/hiring/test/recruiter-jobs.test.ts)

### 2. List applications for a job — `GET /api/recruiter/jobs/:jobId/applications`

```sh
curl -i --get "$HIRING_URL/api/recruiter/jobs/2102/applications" \
  -H "Authorization: Bearer $RECRUITER_JWT" \
  --data-urlencode 'status=all' \
  --data-urlencode 'page=1' \
  --data-urlencode 'limit=10'
```

Path `jobId` is required. The optional `status` filter is `all` (default), `UNDER_REVIEW`, `SHORTLISTED`, `INTERVIEW`, `ACCEPTED`, or `REJECTED`. A legacy `SUBMITTED` row is visible under `all` and `status=SUBMITTED` is rejected. `page` defaults to `1` and allows up to `Number.MAX_SAFE_INTEGER`. `limit` defaults to `10` and allows up to `100`. Hiring resolves the company from the verified recruiter UUID and checks that the job belongs to it. The allowed query keys are `status`, `page`, and `limit`.

**200 OK**

```json
{
  "jobId": 2102,
  "applications": [
    {
      "id": 87,
      "candidateId": null,
      "jobId": 2102,
      "status": "UNDER_REVIEW",
      "recruiterId": null,
      "recruiterUserId": null,
      "cvId": 12,
      "createdAt": "2026-12-14T14:00:00.000Z"
    }
  ],
  "counts": { "all": 1, "underReview": 1, "shortlisted": 0, "interview": 0, "accepted": 0, "rejected": 0 },
  "pagination": { "page": 1, "limit": 10, "total": 1 }
}
```

Rows are newest first by `createdAt`, then by descending `id`. Counts cover the entire job. `all` includes legacy `SUBMITTED` rows and there is no separate `submitted` count. `pagination.total` reflects the status filter. An out-of-range page returns `applications: []`. `candidateId` and `recruiterId` are legacy numbers or `null`. A real recruiter assignment is a UUID string in `recruiterUserId`. This response has no candidate UUID field.

| HTTP | Body |
| --- | --- |
| 400 | `{"error":"Invalid jobId parameter"}` |
| 400 | `{"error":"Unknown query parameter"}` |
| 400 | `{"error":"Invalid status parameter"}` |
| 400 | `{"error":"Invalid page parameter"}` |
| 400 | `{"error":"Invalid limit parameter"}` |
| 404 | `{"error":"Job not found"}` for an unknown or out-of-scope job, or when the recruiter has no company. |
| 404 | `{"error":"Company membership not found"}` if the final recruiting-permission check fails. |

Also see [shared recruiter errors](#shared-recruiter-errors). [Controller](micro-services/hiring/src/modules/applications/application-controller.ts#L62) · [Application serializer](micro-services/hiring/src/modules/applications/application-service.ts#L63) · [Repository](micro-services/hiring/src/modules/applications/application-repository.ts#L98) · [Tests](micro-services/hiring/test/recruiter-jobs.test.ts)

### 3. Get application details — `GET /api/recruiter/applications/:applicationId`

```sh
curl -i "$HIRING_URL/api/recruiter/applications/87" \
  -H "Authorization: Bearer $RECRUITER_JWT"
```

Path `applicationId` is required. No query parameters or body are needed. The handler uses only the path ID and the verified recruiter identity.

**200 OK**

```json
{
  "application": {
    "id": 87,
    "candidateId": null,
    "jobId": 2102,
    "cvId": 12,
    "status": "UNDER_REVIEW",
    "recruiterId": null,
    "recruiterUserId": null,
    "createdAt": "2026-12-14T14:00:00.000Z",
    "applicationNote": "I would like to apply."
  },
  "cv": { "id": 12, "filename": "backend_cv.pdf", "sizeBytes": 245760 }
}
```

`applicationNote` is a string or `null`. When no CV row matches the application’s CV and owner fields, the route returns the same application with `"cv": null`. A missing PDF on disk is checked when requesting a stream. The detail JSON contains neither a download URL nor a storage key.

| HTTP | Body |
| --- | --- |
| 400 | `{"error":"Invalid applicationId parameter"}` |
| 404 | `{"error":"Application not found"}` for an unknown application or a 404 during job or membership lookup. |

Also see [shared recruiter errors](#shared-recruiter-errors). [Controller](micro-services/hiring/src/modules/applications/application-controller.ts#L81) · [Authorization and detail serializer](micro-services/hiring/src/modules/applications/application-service.ts) · [Selected fields](micro-services/hiring/src/modules/applications/application-repository.ts#L28) · [Tests](micro-services/hiring/test/recruiter-jobs.test.ts)

### 4. View CV inline — `GET /api/recruiter/applications/:applicationId/cv`

```sh
curl -sS -D - -o cv-inline.pdf "$HIRING_URL/api/recruiter/applications/87/cv" \
  -H "Authorization: Bearer $RECRUITER_JWT"
```

Path `applicationId` is required. No query or body is needed.

```http
HTTP/1.1 200 OK
Content-Type: application/pdf
Content-Disposition: inline; filename="backend_cv.pdf"
Content-Length: 245760
X-Content-Type-Options: nosniff
Cache-Control: private, no-store
```

The body contains raw PDF bytes. The filename is sanitized and has a `.pdf` suffix. The length comes from the stored file, in bytes. Use authenticated `fetch` and read a successful response as a `Blob` for an inline preview. A plain iframe URL cannot add an Authorization header.

| HTTP | Body |
| --- | --- |
| 400 | `{"error":"Invalid applicationId parameter"}` |
| 404 | `{"error":"Application not found"}` |
| 404 | `{"error":"CV not found"}` for a missing or mismatched CV row, missing or unsafe file, or invalid PDF header. |
| 500 | `{"error":"Could not read CV"}` for storage read failures other than the conditions mapped to 404, or when the service runs on an unsupported host OS for this handler. |

Also see [shared recruiter errors](#shared-recruiter-errors). If streaming fails after the PDF response starts, the controller destroys the response. A complete JSON error body is unverified in that case. [Inline controller](micro-services/hiring/src/modules/applications/application-controller.ts#L103) · [Storage checks](micro-services/hiring/src/utils/file-storage.ts#L30) · [Tests](micro-services/hiring/test/recruiter-jobs.test.ts)

### 5. Download CV — `GET /api/recruiter/applications/:applicationId/cv/download`

```sh
curl -sS -D - -o backend_cv.pdf "$HIRING_URL/api/recruiter/applications/87/cv/download" \
  -H "Authorization: Bearer $RECRUITER_JWT"
```

Path `applicationId` is required. No query or body is needed.

```http
HTTP/1.1 200 OK
Content-Type: application/pdf
Content-Disposition: attachment; filename="backend_cv.pdf"
Content-Length: 245760
X-Content-Type-Options: nosniff
Cache-Control: private, no-store
```

The body contains raw PDF bytes. With authenticated `fetch`, check the status before calling `response.blob()` and use the downloaded blob for the save action. The attachment filename comes from the sanitized original filename. Whether browser JavaScript can read `Content-Disposition` cross-origin depends on deployment header exposure and is unverified here.

| HTTP | Body |
| --- | --- |
| 400 | `{"error":"Invalid applicationId parameter"}` |
| 404 | `{"error":"Application not found"}` |
| 404 | `{"error":"CV not found"}` |
| 500 | `{"error":"Could not read CV"}` |

Also see [shared recruiter errors](#shared-recruiter-errors). Storage and stream failures follow the inline CV handling in section 4. [Download controller](micro-services/hiring/src/modules/applications/application-controller.ts#L134) · [Shared authorization](micro-services/hiring/src/modules/applications/application-service.ts) · [Tests](micro-services/hiring/test/recruiter-jobs.test.ts#L681)

### 6. Shortlist or change status — `PATCH /api/recruiter/applications/:applicationId/status`

```sh
curl -i -X PATCH "$HIRING_URL/api/recruiter/applications/87/status" \
  -H "Authorization: Bearer $RECRUITER_JWT" \
  -H 'Content-Type: application/json' \
  --data '{"status":"SHORTLISTED"}'
```

Path `applicationId` is required. Send an object with exactly one property, `status`. The supported target values are `SHORTLISTED`, `INTERVIEW`, `ACCEPTED`, and `REJECTED`. No query parameters are needed.

**200 OK**

```json
{
  "application": {
    "id": 87,
    "candidateId": null,
    "jobId": 2102,
    "status": "SHORTLISTED",
    "recruiterId": null,
    "recruiterUserId": "b6534a0f-130f-49d0-8ab4-5e44baecbd22"
  }
}
```

This is the status-update response. A successful first shortlist binds the recruiter UUID. `UNDER_REVIEW → SHORTLISTED → INTERVIEW → ACCEPTED` are the allowed forward transitions. Rejection is allowed from `UNDER_REVIEW`, `SHORTLISTED`, or `INTERVIEW` subject to assignment rules. Rejection directly from `UNDER_REVIEW` can leave the recruiter unassigned. Terminal decisions and repeated transitions are rejected.

| HTTP | Body | Condition |
| --- | --- | --- |
| 400 | `{"error":"Invalid JSON body"}` | Malformed JSON. |
| 400 | `{"error":"Invalid applicationId parameter"}` | Invalid path ID. |
| 400 | `{"error":"Request body must contain only status"}` | Missing field, wrong body shape, or extra field. |
| 400 | `{"error":"Invalid status"}` | Unsupported target value or type. |
| 404 | `{"error":"Application not found"}` | Unknown or out-of-scope application. |
| 403 | `{"error":"Application is assigned to another recruiter"}` | Attempt to advance to interview or acceptance with a different or legacy assignee. |
| 409 | `{"error":"Application is assigned to another recruiter"}` | Attempt to shortlist or reject with a different or legacy assignee. |
| 409 | `{"error":"Application status transition is not allowed"}` | Invalid transition or missing required assignment. |
| 409 | `{"error":"Application changed before it could be updated"}` | The optimistic update lost a race. Refresh the detail before retrying. |

Also see [shared recruiter errors](#shared-recruiter-errors). [Validator](micro-services/hiring/src/modules/applications/application-controller.ts#L88) · [Transitions and assignment](micro-services/hiring/src/modules/applications/application-service.ts#L127) · [Update serializer](micro-services/hiring/src/modules/applications/application-repository.ts#L54) · [Tests](micro-services/hiring/test/recruiter-jobs.test.ts#L926)

### Recruiter company — `GET /api/recruiter/company`

This endpoint replaces `GET /api/recruiter/companies`. It resolves a single company reference for the verified recruiter. Both `OWNER` and `RECRUITER` memberships qualify.

```sh
curl -i "$HIRING_URL/api/recruiter/company" \
  -H "Authorization: Bearer $RECRUITER_JWT"
```

No path parameters, query parameters, or body are needed.

**200 OK** returns `{"companyId":4}`. A recruiter without a company receives **404 Not Found** with `{"error":"Company membership not found"}`.

Also see [shared recruiter errors](#shared-recruiter-errors). [Recruiter route](micro-services/hiring/src/modules/applications/application-routes.ts) · [Company lookup](micro-services/company-jobs/src/modules/memberships/membership-service.ts) · [Integration tests](micro-services/hiring/test/integration/identity-shortlist.test.ts)

New recruiters gain membership by accepting an invitation. This lookup resolves the new membership immediately after acceptance. [Recruiter invitations](#recruiter-invitations)

Removing a membership revokes Hiring access to the former company's jobs, applications and CVs. An application bound to the ended membership can no longer authorize recruiter chat access or assignment-based status changes. [Recruiter departure behavior](micro-services/company-jobs/README.md#recruiter-departure)

## 2. Messaging

REST and Socket.IO accept Identity access tokens for candidates and recruiters. Conversation, application, and message IDs are numbers. For real Identity conversations, `candidateId`, `recruiterId`, and `senderId` in messaging responses are UUID **strings** even though the field names end in `Id`. Existing integer identities are available only through the opt-in legacy development path and retain numeric participant and sender IDs. Use the verified JWT for the actor. [Chat authentication](micro-services/communication/src/middleware/chat-auth.ts) · [Conversation serializer](micro-services/communication/src/modules/conversations/conversation-service.ts) · [Message serializer](micro-services/communication/src/modules/messages/message-repository.ts#L13)

### List conversations — `GET /api/conversations`

```sh
curl -i "$COMMUNICATION_URL/api/conversations" \
  -H "Authorization: Bearer $CHAT_JWT"
```

No path parameters, query parameters, body, or pagination. Only existing conversations that pass the current Hiring participant and read-permission checks are returned. This route does not create conversations. Results are ordered by conversation ID ascending.

**200 OK**

```json
{
  "conversations": [
    {
      "id": 19,
      "applicationId": 87,
      "candidateId": "1c08d4ff-86a7-4e75-8d67-3787cea1989b",
      "recruiterId": "b6534a0f-130f-49d0-8ab4-5e44baecbd22",
      "otherParticipant": { "firstName": "Samira", "lastName": "Amrani" },
      "company": { "id": 12, "name": "Atlas Labs" },
      "job": { "id": 41, "title": "Backend Engineer" },
      "unreadCount": 1,
      "latestMessage": {
        "id": 502,
        "senderId": "b6534a0f-130f-49d0-8ab4-5e44baecbd22",
        "text": "Thanks for applying.",
        "createdAt": "2026-12-14T14:06:00.000Z"
      }
    }
  ]
}
```

`otherParticipant` refers to the assigned recruiter for a candidate and to the candidate for a recruiter. It contains only `firstName` and `lastName`. Names are nullable for legacy integer actors, an unassigned recruiter, and unavailable or missing Identity records. The application always supplies `job.id`. A missing or unavailable job summary returns `job.title: null` and `company: null`. The job supplies its own company and historical conversations can display closed jobs.

`latestMessage` uses the newest `createdAt`, breaking ties by highest message ID. An empty conversation returns `latestMessage: null` and `unreadCount: 0`. The unread count includes incoming messages after the authenticated actor’s read cursor. Conversations with missing, unsupported, or inaccessible Hiring contexts are omitted. If Hiring cannot serve the authorization lookup, the endpoint returns 503.

| HTTP | Body | Condition |
| --- | --- | --- |
| 401 | `{"error":"Authentication failed"}` | Missing or invalid token, unsupported role, or unusable public key with no accepted credential. Includes `WWW-Authenticate: Bearer`. |
| 500 | `{"error":"Internal server error"}` | Unexpected exception, for example a database query failure. |
| 503 | `{"error":"Chat authorization unavailable"}` | Hiring authorization is unavailable or its batch response is invalid. |

[App mount](micro-services/communication/src/app.ts) · [Routes](micro-services/communication/src/modules/conversations/conversation-routes.ts) · [Controller](micro-services/communication/src/modules/conversations/conversation-controller.ts#L5) · [Queries](micro-services/communication/src/modules/conversations/conversation-repository.ts) · [Error handler](micro-services/communication/src/middleware/error-handler.ts) · [Tests](micro-services/communication/test/conversation-list.test.ts)

### Count unread conversations — `GET /api/conversations/unread-count`

Send the same bearer token as for the conversation list. This endpoint takes no parameters or body. It returns `200 OK` with `{"unreadConversations":2}`. Each readable conversation with at least one unread incoming message contributes one to the count. Empty conversations and conversations containing only messages sent by the caller contribute zero. If none qualify, the count is zero. Errors use the same 401, 500, and 503 responses as the list.

### Mark messages as read — `PATCH /api/conversations/:id/read`

Send a bearer token and a JSON object containing only a positive integer `lastReadMessageId` within PostgreSQL’s integer range.

```sh
curl -i -X PATCH "$COMMUNICATION_URL/api/conversations/19/read" \
  -H "Authorization: Bearer $CHAT_JWT" \
  -H "Content-Type: application/json" \
  -d '{"lastReadMessageId":502}'
```

The endpoint returns `200 OK` with `{"lastReadMessageId":502}`. The value is the caller’s effective cursor. Messages are ordered by `createdAt` and then by ID, so a repeated or older target returns the current cursor. A message sent by the caller can be used as the boundary. Only incoming messages count toward unread totals. Reading history by GET does not update the cursor. Both participants can still mark messages as read on a rejected application.

| HTTP | Body | Condition |
| --- | --- | --- |
| 400 | `{"error":"Invalid conversation ID"}` | Invalid path identifier. |
| 400 | `{"error":"Invalid lastReadMessageId"}` | Missing or invalid message ID, or an unexpected body field. |
| 400 | `{"error":"Invalid JSON body"}` | Malformed JSON. |
| 401 | `{"error":"Authentication failed"}` | Missing or invalid credentials. Includes `WWW-Authenticate: Bearer`. |
| 404 | `{"error":"Conversation not found"}` | Missing or inaccessible conversation. |
| 404 | `{"error":"Message not found"}` | The target does not belong to the accessible conversation. |
| 413 | `{"error":"Request body too large"}` | JSON body exceeds 1 KB. |
| 415 | `{"error":"Unsupported media type"}` | Unsupported JSON charset or content encoding. |
| 500 | `{"error":"Internal server error"}` | Unexpected server error. |
| 503 | `{"error":"Chat authorization unavailable"}` | The caller matches a stored participant, but Hiring authorization is unavailable. |

### Read-state migration and internal dependencies

The Communication migration adds nullable `candidateLastReadMessageId` and `recruiterLastReadMessageId` columns to `Conversation`. It preserves existing conversations and messages and leaves both cursors unset. All existing incoming messages therefore start unread for each participant. The migration adds ID as a tie-breaker in the conversation message index. Sends and read updates share a per-conversation database lock so messages committed after the target stay beyond that target in history order. [Communication migration](micro-services/communication/prisma/migrations/20261215130000_add_conversation_read_cursors/migration.sql)

The following service endpoints use internal bearer credentials. Each accepts up to 1,000 IDs and omits IDs with no matching record. Communication requests names and job summaries only for conversations that Hiring has authorized. The unread badge requires only Hiring.

| Endpoint | Request | Response |
| --- | --- | --- |
| Hiring `POST /internal/applications/chat-contexts` | `{"applicationIds":[87]}` | `{"contexts":[...]}` with application ID, job ID, status, and either UUID or legacy participant fields. Uses `HIRING_SERVICE_URL` and `HIRING_INTERNAL_TOKEN`. |
| Identity `POST /internal/users/display-names` | `{"userIds":["<uuid>"]}` | `{"users":[{"id":"<uuid>","firstName":"Samira","lastName":"Amrani"}]}`. Uses `IDENTITY_SERVICE_URL` and `IDENTITY_DISPLAY_NAMES_TOKEN`. |
| Company & Jobs `POST /internal/jobs/summaries` | `{"jobIds":[41]}` | `{"jobs":[{"id":41,"title":"Backend Engineer","company":{"id":12,"name":"Atlas Labs"}}]}`. Uses `JOBS_SERVICE_URL` and `COMPANY_JOBS_INTERNAL_TOKEN`. |

Communication’s existing unauthenticated `GET /health` returns `200 {"status":"ok","service":"communication"}`. The Docker image binds to `0.0.0.0:3000` and Compose uses this endpoint for its health check.

Deploy the read-state migration and the upstream batch endpoints before enabling the updated Communication API. In Compose, Communication uses `http://identity:3000` for participant names. Identity’s compiled API serves `GET /health`, `/auth`, and its internal service endpoints on that address. [Compose database and credential configuration](micro-services/identity/README.md#docker-compose)

### Read history — `GET /api/conversations/:id/messages`

```sh
curl -i "$COMMUNICATION_URL/api/conversations/19/messages" \
  -H "Authorization: Bearer $CHAT_JWT"
```

Path `id` is the **conversation ID** from the list response. Send a positive decimal integer. There are no query parameters, request body, or pagination fields. The server returns up to the 50 newest messages, ordered oldest to newest within that window. Message IDs resolve timestamp ties.

**200 OK**

```json
{
  "messages": [
    {
      "id": 501,
      "senderId": "1c08d4ff-86a7-4e75-8d67-3787cea1989b",
      "text": "Hello from the candidate.",
      "createdAt": "2026-12-14T14:05:00.000Z"
    },
    {
      "id": 502,
      "senderId": "b6534a0f-130f-49d0-8ab4-5e44baecbd22",
      "text": "Thanks for applying.",
      "createdAt": "2026-12-14T14:06:00.000Z"
    }
  ]
}
```

An existing, readable conversation with no messages returns `{"messages":[]}`.

| HTTP | Body | Condition |
| --- | --- | --- |
| 400 | `{"error":"Invalid conversation ID"}` | Non-decimal input, zero, negative, or above `Number.MAX_SAFE_INTEGER`. |
| 401 | `{"error":"Authentication failed"}` | Missing or invalid token, unsupported role, or unusable public key with no accepted credential. Includes `WWW-Authenticate: Bearer`. |
| 404 | `{"error":"Conversation not found"}` | Missing conversation, inaccessible participant, unreadable application status, stale participant mismatch, or Hiring context unavailable or invalid. Safe integer IDs above 2,147,483,647 also return 404. |
| 500 | `{"error":"Internal server error"}` | Unexpected server exception. The global handler also covers malformed percent escapes that prevent Express from decoding the path ID. The latter shape is inferred from the handler and was not confirmed by the history tests. |

[Routes](micro-services/communication/src/modules/conversations/conversation-routes.ts) · [Validation](micro-services/communication/src/modules/conversations/conversation-controller.ts#L10) · [Read policy and service](micro-services/communication/src/modules/conversations/conversation-service.ts) · [History query](micro-services/communication/src/modules/messages/message-repository.ts#L28) · [Hiring client](micro-services/communication/src/clients/hiring-client.ts) · [Error handler](micro-services/communication/src/middleware/error-handler.ts) · [Tests](micro-services/communication/test/conversation-messages.test.ts)

### Socket.IO handshake and frontend example

Use the Socket.IO v4 client and the Communication origin. The server uses the default namespace and Socket.IO path `/socket.io/`. Supply the JWT as `auth.token`. The server also accepts `auth.credential` when `auth.token` is undefined. The handshake binds the actor using the verified token. On denial, the client receives a `connect_error` with `error.message === "Authentication failed"`. This is a Socket.IO error, with no app-defined HTTP status or JSON error body. [Handshake implementation](micro-services/communication/src/chat-socket.ts#L42) · [Socket.IO client auth](https://socket.io/docs/v4/client-options/#auth) · [Socket.IO acknowledgements](https://socket.io/docs/v4/emitting-events/#acknowledgements)

```js
import { io } from "socket.io-client";

export function connectConversation({ baseUrl, accessToken, applicationId, onMessage, onError }) {
  const socket = io(baseUrl, {
    path: "/socket.io/",
    autoConnect: false,
    auth: { token: accessToken }
  });

  const room = { applicationId }; // JSON number, for example 87

  async function join() {
    return socket.timeout(5000).emitWithAck("conversation:join", room);
  }

  async function send(text) {
    return socket.timeout(5000).emitWithAck("chat:send", { applicationId, text });
  }

  socket.on("chat:message", onMessage);
  socket.on("connect_error", error => onError(error.message));
  socket.on("connect", async () => {
    try {
      const ack = await join(); // Rejoin after any reconnect.
      if (!ack.ok) onError(ack.error);
    } catch (error) {
      onError(error.message); // Client-side acknowledgement timeout or transport error.
    }
  });
  socket.connect();

  // Call send when the user submits a message. Check ack.ok.
  return { socket, join, send };
}
```

The 5-second timeout comes from the client example. It is separate from the server’s acknowledgements. If the token expires, get a fresh Identity access token and reconnect with it. An existing socket’s token expiration is checked during authorization and does not produce a dedicated expiration event. [Chat policy](micro-services/communication/src/chat-access-policy.ts) · [Real-token integration](micro-services/communication/test/integration/shortlist-chat.test.ts)

### `conversation:join` — client → server

Send the **application ID**, as a JSON integer from 1 to 2,147,483,647. Include an acknowledgement callback or use `emitWithAck`. A successful join may create the conversation if the assigned recruiter exists and the application currently allows sending. The acknowledgement does not include the conversation ID. Use the REST list to obtain that ID for history.

Request and successful acknowledgement:

```json
{"applicationId":87}
```

```json
{"ok":true}
```

| Failure acknowledgement | Condition |
| --- | --- |
| `{"ok":false,"error":"Invalid application ID"}` | Missing ID, string ID, or integer outside the supported range. |
| `{"ok":false,"error":"Chat access denied"}` | Current Hiring context is absent or inaccessible, the actor is not the current participant for that role, chat is locked, or the connected actor’s JWT expired. |
| `{"ok":false,"error":"Conversation not found"}` | Stored participants conflict with the application, or no existing conversation can be joined and one cannot be created in the current state. |
| `{"ok":false,"error":"Could not join conversation"}` | Conversation lookup, creation, or room join throws. |

Without an acknowledgement callback the handler returns without processing the event. [Join handler](micro-services/communication/src/chat-socket.ts#L61) · [Conversation lookup and creation](micro-services/communication/src/modules/conversations/conversation-service.ts#L41) · [Tests](micro-services/communication/test/chat-socket.test.ts)

### `chat:send` — client → server

Send `applicationId` as the same JSON number and `text` as a string with at least one non-whitespace character and at most 2,000 Unicode code points. The server saves the original text. The socket must already have joined that application. Hiring is consulted on each send. The server derives sender identity from the socket’s verified actor.

Request and successful acknowledgement:

```json
{"applicationId":87,"text":"Thanks for applying."}
```

```json
{"ok":true,"id":502,"createdAt":"2026-12-14T14:06:00.000Z"}
```

| Failure acknowledgement | Condition |
| --- | --- |
| `{"ok":false,"error":"Invalid application ID"}` | Missing ID, string ID, or integer outside the supported range. |
| `{"ok":false,"error":"Invalid message"}` | Missing, non-string, whitespace-only, or overlong text. |
| `{"ok":false,"error":"Chat access denied"}` | Current authorization denies sending, including rejection, stale assignment, missing Hiring context, or an expired connected actor. |
| `{"ok":false,"error":"Join conversation first"}` | Authorization allows sending but this socket has not joined the target application room. |
| `{"ok":false,"error":"Conversation not found"}` | The conversation is missing or its stored participants fail the current match at save time. |
| `{"ok":false,"error":"Could not save message"}` | The save path throws, for example when the database rejects the insert. |

Without an acknowledgement callback the handler returns without processing the event. The success acknowledgement identifies the persisted message. It does not guarantee that every socket received it. The server checks Hiring again before emitting and can suppress delivery if access changes. A transport failure has no verified server acknowledgement shape. [Send handler](micro-services/communication/src/chat-socket.ts#L90) · [Message service](micro-services/communication/src/modules/messages/message-service.ts) · [Tests](micro-services/communication/test/chat-socket.test.ts)

### `chat:message` — server → client

The server emits this to eligible sockets in the joined room, including the sender when still eligible. There is no client acknowledgement for this event.

```json
{
  "id": 502,
  "createdAt": "2026-12-14T14:06:00.000Z",
  "applicationId": 87,
  "senderId": "b6534a0f-130f-49d0-8ab4-5e44baecbd22",
  "text": "Thanks for applying."
}
```

`id` is the persisted numeric message ID. Use it to merge REST history, incoming events, and any optimistic message associated with the send acknowledgement. `senderId` is the UUID string in real-token conversations and a number on the legacy development path. The server sends no `chat:message` error payload. After reconnecting, rejoin and read REST history for missed messages. [Delivery handler](micro-services/communication/src/chat-socket.ts#L126) · [Message serializer](micro-services/communication/src/modules/messages/message-repository.ts#L13) · [Delivery tests](micro-services/communication/test/chat-socket.test.ts#L101)

### Existing conversation after rejection

| Operation | Result for a current participant |
| --- | --- |
| `GET /api/conversations` | `200` with the conversation and latest message in the usual shape. |
| `GET /api/conversations/:id/messages` | `200` with the existing messages in the usual shape. |
| `conversation:join` | `{"ok":true}` for the existing conversation. |
| `chat:send` | `{"ok":false,"error":"Chat access denied"}`, including on an already-joined socket. |

There is no rejection push event or read-only flag in chat acknowledgements or REST bodies. A frontend that already knows the application is `REJECTED` can disable its composer immediately. Otherwise, show the send error and refresh application status. The same error has other causes, so its text alone does not establish rejection. `SUBMITTED` and `UNDER_REVIEW` block chat. `SHORTLISTED`, `INTERVIEW`, and `ACCEPTED` permit both reads and sends for authorized participants. A rejected application without a conversation cannot create one via join. [Read/write policy](micro-services/communication/src/chat-access-policy.ts#L32) · [Conversation creation](micro-services/communication/src/modules/conversations/conversation-service.ts#L41) · [Rejection integration assertions](micro-services/communication/test/integration/shortlist-chat.test.ts#L290)
