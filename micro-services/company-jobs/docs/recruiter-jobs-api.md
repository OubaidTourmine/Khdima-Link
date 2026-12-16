# Recruiter Jobs API

This contract covers the recruiter job-management routes mounted at `/api/company-jobs/recruiter/jobs`. It does not change or describe the existing public job, company, membership, or `/internal/...` APIs.

## Authentication and company scope

Send an Identity access token:

```http
Authorization: Bearer <access_token>
```

The token is an EdDSA JWT issued by `hireflow-identity` with `role: "RECRUITER"`. `requireIdentityRecruiter` verifies its signature locally using the configured Identity public key, and places the verified UUID subject on the request context. Company scope is then resolved from that user’s unique `CompanyMember` row (`identityUserId`). Both company roles, `OWNER` and `RECRUITER`, may manage jobs.

These routes do not use `x-user-id`, `x-user-role`, or `x-company-id` for authentication or authorization. A client-sent `x-company-id` is ignored; callers cannot choose their company through a header. A valid recruiter with no `CompanyMember` receives `403` with `{"error":"Forbidden"}`.

## Job values and validation

| Field | Accepted values / constraints |
| --- | --- |
| `title` | Required on create; optional on patch. Trimmed string, 1–200 characters. |
| `location` | Required on create; optional on patch. Trimmed string, 1–200 characters. |
| `workMode` | `REMOTE`, `HYBRID`, or `ONSITE`; required on create, optional on patch. Exact uppercase values only. |
| `jobType` | `FULL_TIME`, `PART_TIME`, `CONTRACT`, or `INTERNSHIP`; required on create, optional on patch. Exact uppercase values only. Database default: `FULL_TIME`. |
| `description` | Required on create; optional on patch. Trimmed string, 1–10,000 characters. |
| `responsibilities` | Required on create; optional on patch. Array of 1–100 strings; each trimmed and 1–500 characters. |
| `requirements` | Required on create; optional on patch. Array of 1–100 strings; each trimmed and 1–500 characters. |

Create accepts exactly the seven editable fields above and always stores `status: "DRAFT"`. Patch accepts a non-empty subset of those fields. Unknown fields are rejected, including `status`, `companyId`, `createdAt`, and `updatedAt`; status can only change through lifecycle endpoints.

`JobStatus` values are `DRAFT`, `PUBLISHED`, and `CLOSED`. `jobType`, `createdAt`, and `updatedAt` were added by migration `20261216170559_add_job_type_timestamps_and_status_index`. Timestamps are returned as ISO 8601 strings.

## Endpoints

All routes below require the Bearer authentication above and are scoped to the authenticated recruiter’s CompanyMember company. Shared auth/configuration errors are `401`, `403`, and `503`; JSON requests can also receive `413` or `415`, and unexpected errors return `500`.

| Method and path | Success | Behavior | Route-specific errors |
| --- | --- | --- | --- |
| `POST /api/company-jobs/recruiter/jobs` | `201` | Create a `DRAFT` job. | `400` invalid body/field; no company membership returns `403`. |
| `GET /api/company-jobs/recruiter/jobs` | `200` | List jobs with filters, sorting, and pagination. | `400` invalid query. |
| `GET /api/company-jobs/recruiter/jobs/:jobId` | `200` | Return one company-scoped job. | `400` invalid ID; `404` missing or foreign-company job. |
| `PATCH /api/company-jobs/recruiter/jobs/:jobId` | `200` | Partially update an editable job. | `400` invalid ID/body; `404` missing or foreign-company job; `409` if `CLOSED`. |
| `POST /api/company-jobs/recruiter/jobs/:jobId/publish` | `200` | Transition `DRAFT` → `PUBLISHED`. | `400` invalid ID; `404` missing or foreign-company job; `409` invalid current status. |
| `POST /api/company-jobs/recruiter/jobs/:jobId/close` | `200` | Transition `PUBLISHED` → `CLOSED`. | `400` invalid ID; `404` missing or foreign-company job; `409` invalid current status. |
| `POST /api/company-jobs/recruiter/jobs/:jobId/reopen` | `200` | Transition `CLOSED` → `PUBLISHED`. | `400` invalid ID; `404` missing or foreign-company job; `409` invalid current status. |
| `DELETE /api/company-jobs/recruiter/jobs/:jobId` | `204` | Hard-delete a `DRAFT` job; empty response body. | `400` invalid ID; `404` missing or foreign-company job; `409` if `PUBLISHED` or `CLOSED`. |

Create request:

```json
{
  "title": "Backend Engineer",
  "location": "Casablanca",
  "workMode": "HYBRID",
  "jobType": "FULL_TIME",
  "description": "Build and maintain backend services.",
  "responsibilities": ["Design APIs", "Review code"],
  "requirements": ["TypeScript experience", "PostgreSQL experience"]
}
```

Create, detail, patch, and lifecycle success responses use this recruiter DTO shape (`POST` returns it with `201`; the other successful mutations and detail return it with `200`):

```json
{
  "id": 42,
  "companyId": 7,
  "title": "Backend Engineer",
  "location": "Casablanca",
  "workMode": "HYBRID",
  "jobType": "FULL_TIME",
  "status": "DRAFT",
  "description": "Build and maintain backend services.",
  "responsibilities": ["Design APIs", "Review code"],
  "requirements": ["TypeScript experience", "PostgreSQL experience"],
  "createdAt": "2026-12-16T12:00:00.000Z",
  "updatedAt": "2026-12-16T12:00:00.000Z"
}
```

List response:

```json
{
  "data": [
    {
      "id": 42,
      "title": "Backend Engineer",
      "location": "Casablanca",
      "workMode": "HYBRID",
      "jobType": "FULL_TIME",
      "status": "DRAFT",
      "createdAt": "2026-12-16T12:00:00.000Z",
      "updatedAt": "2026-12-16T12:00:00.000Z"
    }
  ],
  "meta": { "page": 1, "limit": 10, "total": 1, "totalPages": 1 }
}
```

### List query

| Parameter | Rules and default |
| --- | --- |
| `q` | Optional trimmed string, maximum 200 characters; case-insensitive title substring search. |
| `status` | Optional exact value: `DRAFT`, `PUBLISHED`, or `CLOSED`. Omitted means all statuses. |
| `page` | Positive integer; default `1`. |
| `limit` | Positive integer, maximum `50`; default `10`. |
| `sort` | `id`, `title`, `createdAt`, or `updatedAt`; default `updatedAt`. |
| `order` | `asc` or `desc`; default `desc`. |

Sorting by `title`, `createdAt`, or `updatedAt` uses ascending `id` as a tie-breaker. Sorting by `id` uses the requested order. The response `total` is the count after company, status, and search filters; `totalPages` is `0` when there are no matching rows.

## Lifecycle and action rules

| Current status | Edit | Publish | Close | Reopen | Delete |
| --- | --- | --- | --- | --- | --- |
| `DRAFT` | Yes | Yes | No | No | Yes |
| `PUBLISHED` | Yes | No | Yes | No | No |
| `CLOSED` | No | No | No | Yes | No |

Editing a `CLOSED` job returns `409` with `Closed jobs cannot be edited; reopen it first`. An invalid transition returns `409` with `Cannot <action> job from status <current-status>` (for example, `Cannot publish job from status PUBLISHED`). Deleting a `PUBLISHED` or `CLOSED` job returns `409` with `Cannot delete a published or closed job; close it instead of deleting`. Missing and foreign-company job IDs return the same `404` response: `Job not found`.

## Errors

Errors use a JSON envelope:

```json
{ "error": "<message>" }
```

| Status | Meaning |
| --- | --- |
| `400` | Invalid body, unknown field, invalid path ID, or invalid list query. |
| `401` | Missing or invalid Bearer access token; body is `{"error":"Unauthorized"}`. |
| `403` | Token role is not `RECRUITER` (`Recruiter access is required`) or the recruiter has no CompanyMember (`Forbidden`). |
| `404` | Job is missing or belongs to another company (`Job not found`). |
| `409` | Job is in a state that does not allow the requested edit, transition, or delete. |
| `413` | JSON request body exceeds the recruiter router’s 100 KB limit (`Payload too large`). |
| `500` | Unexpected server error (`Internal server error`); the server logs the underlying error. |

The shared middleware can also return `503` with `Recruiter authentication unavailable` when the Identity public key is not configured or valid, and `415` with `unsupported_media_type` for unsupported JSON charset or content encoding. Malformed recruiter JSON returns `400` with `Invalid JSON body`; a JSON body over 100 KB returns `413` with `Payload too large`.
