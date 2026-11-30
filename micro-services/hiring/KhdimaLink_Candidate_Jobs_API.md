# KhdimaLink — Candidate Jobs API Contract

**Scope:** Candidate **Jobs** screens only: job list, job details, and the **Apply Now** form. This document does **not** cover the separate **My Applications**, recruiter job management, interviews, messaging, or candidate profile screens.

**Last updated:** November 23, 2026  
**Development base URLs:**
- Company & Jobs service: `http://localhost:<company-jobs-port>` (use the actual configured port)
- Hiring service: `http://localhost:3000`

> **Status legend:** **Implemented** = endpoint code developed in our project; **Pending** = planned contract, not yet implemented; **Optional** = only needed if the frontend feature is enabled. These statuses are based on our development work, not a live deployed API verification. Response payloads for the Company & Jobs service are **illustrative** until checked against its actual controller/DTO.

## 1. API overview

| Screen / frontend action | Method | Endpoint | Service | Status |
|---|---|---|---|---|
| Jobs page: load published jobs | `GET` | `/api/company-jobs/jobs` | Company & Jobs | **Implemented** |
| Jobs page: search/filter/page | `GET` | `/api/company-jobs/jobs` with query parameters | Company & Jobs | **Implemented** |
| Job details page: load one job | `GET` | `/api/company-jobs/jobs/:id` | Company & Jobs | **Implemented** |
| Apply Now form: list candidate CVs | `GET` | `/api/cvs` | Hiring | **Implemented** |
| Apply Now form: upload a new CV | `POST` | `/api/cvs` | Hiring | **Implemented** |
| Apply Now form: submit application | `POST` | `/api/applications` | Hiring | **Pending — next core API** |
| Job details: save/bookmark job | `POST` | `/api/saved-jobs/:jobId` | To be assigned | **Optional / Pending** |
| Job details: remove bookmark | `DELETE` | `/api/saved-jobs/:jobId` | To be assigned | **Optional / Pending** |
| Jobs page: list bookmarks | `GET` | `/api/saved-jobs` | To be assigned | **Optional / Pending** |

**Not part of this scope:** `GET /api/applications/me` is for the separate **My Applications** page.

---

## 2. Job listing — `GET /api/company-jobs/jobs`

**Used by:** Jobs list screen, search field, location/work-mode filters, pagination.

Example request (query-key spelling must be confirmed with your existing Jobs route):

```http
GET /api/company-jobs/jobs?search=frontend&location=Remote&workMode=REMOTE&page=1&limit=10
```

**Expected behavior:** Return **published** jobs only, with filtered/paginated results. The exact JSON shape (for example `{ jobs, total, page, limit }` vs another pagination wrapper) must match your existing backend; don't assume the example below is the current response:

```json
{
  "jobs": [
    {
      "id": 12,
      "title": "Senior Frontend Engineer",
      "companyName": "Example Company",
      "location": "Remote",
      "workMode": "REMOTE"
    }
  ],
  "total": 1,
  "page": 1,
  "limit": 10
}
```

**Frontend:** Use returned IDs to navigate to `/jobs/:id` in the frontend. Do not invent job fields that aren't in the real backend response.

## 3. Job details — `GET /api/company-jobs/jobs/:id`

**Used by:** Job details screen; loads title, company, employment type, description, responsibilities, requirements, salary when available, and whether the job is accepting applications.

```http
GET /api/company-jobs/jobs/12
```

**Expected:** `200 OK` and the job payload in the current Company & Jobs service format. `404 Not Found` when the job is absent or not publicly viewable.

**Frontend:** The **Apply Now** button navigates to the Apply Now form for this job ID. Sharing a job URL can be done in the browser without a backend endpoint.

## 4. Candidate's saved CVs — `GET /api/cvs`

**Used by:** The **Your CV** selector inside the Apply Now form.

```http
GET /api/cvs
```

**Implemented response** (`200 OK`; example values):

```json
[
  {
    "id": 3,
    "filename": "backend_cv.pdf",
    "sizeBytes": 245760,
    "isDefault": false
  },
  {
    "id": 1,
    "filename": "resume.pdf",
    "sizeBytes": 183000,
    "isDefault": false
  }
]
```

If no CVs exist, return `200 OK` with `[]`.

**Security:** The backend gets the candidate ID from authentication (currently the development-only `mockAuth` sets ID `10`); the frontend must **not** send a `candidateId` to select whose CVs to fetch.

**UI note:** `isDefault` currently exists as a database field, but your upload endpoint sets it to `false`. Displaying a reliable "Default" badge needs additional default-CV behavior; don't pretend it is already implemented.

## 5. Upload a new CV — `POST /api/cvs`

**Used by:** The **Upload New CV** control in the Apply Now form.

**Content type:** `multipart/form-data`, form field **`file`** (not `cv`, not JSON).

```bash
curl -i -X POST http://localhost:3000/api/cvs \
  -F "file=@/path/to/cv.pdf"
```

**Implemented response** (`201 Created`; example values):

```json
{
  "id": 4,
  "filename": "cv.pdf",
  "sizeBytes": 245760,
  "updatedAt": "2026-11-23T14:00:00.000Z",
  "isDefault": false
}
```

**Frontend behavior:** Add the returned CV to the selector and select its `id` for submission. The actual PDF data should **not** be sent again when submitting the application; submit the saved `cvId` instead.

**Current implementation constraints:**
- PDF only (basic `%PDF-` header validation).
- Maximum **5 MiB** (`5 * 1024 * 1024` bytes).
- `400` if missing/not a PDF, `413` if too large.
- The UI mockup currently mentions **PDF/DOCX up to 10 MB**. This **does not match the backend**. Update the UI to **PDF, max 5 MB**, or explicitly enhance the backend to support DOCX/10 MB later.

## 6. Submit an application — `POST /api/applications` (**PENDING**)

**Used by:** The yellow **Submit Application** button. This is the remaining **required backend endpoint** for the basic Candidate Jobs flow.

**Proposed JSON request:**

```http
POST /api/applications
Content-Type: application/json
```

```json
{
  "jobId": 12,
  "cvId": 4,
  "applicationNote": "I'm excited about this role and would love to contribute."
}
```

| Field | Type | Required? | Meaning |
|---|---|---|---|
| `jobId` | positive integer | Yes | Job from the details page |
| `cvId` | positive integer | Yes | Selected saved CV returned by `/api/cvs` |
| `applicationNote` | string | No | Candidate message; propose max **600 characters** to match your UI |

**Proposed success response** (`201 Created`):

```json
{
  "id": 87,
  "jobId": 12,
  "cvId": 4,
  "status": "UNDER_REVIEW"
}
```

**Backend must check before creating:**
1. Candidate is authenticated; use the authenticated candidate ID, **not** an ID in the request body.
2. Job exists and is `PUBLISHED` / accepting applications (verify with Company & Jobs).
3. The specified CV belongs to this candidate.
4. Candidate has not already submitted an application for the same job (enforce this with a database uniqueness constraint as well as application logic).
5. Store the application's selected CV safely as part of the application lifecycle, so future CV changes/deletion do not invalidate the submitted application.

**Proposed error cases:** `400` invalid input, `401` unauthenticated (once real JWT exists), `403` CV not owned by candidate, `404` job or CV not found, `409` already applied / applications closed (choose exact semantics consistently), `500` internal error; downstream Jobs-service failures need a defined handling strategy.

**Important:** No application record is created merely by opening the Apply Now form or choosing a CV. Only submitting this endpoint creates the application.

---

## 7. Optional UI features (not required for the basic Jobs flow)

### Bookmark icon

If the bookmark button in your screenshot must work across devices, you need persisted saved jobs. **Proposed API**, not yet designed or implemented:

```http
POST   /api/saved-jobs/:jobId
DELETE /api/saved-jobs/:jobId
GET    /api/saved-jobs
```

Ownership must come from authentication. The owning microservice and exact DTOs still need a decision.

### Role match percentage

The `96% Role Match` badge is **not** currently backed by a verified matching API. Treat it as future functionality, not a real calculated backend value. Don't hardcode a fake score in production.

### Share button

Can copy the public job URL or use browser share functionality; **no separate backend API needed** for basic sharing.

---

## 8. Frontend sequence

```text
Jobs list screen
  └─ GET /api/company-jobs/jobs?...
       └─ Candidate opens job
            └─ GET /api/company-jobs/jobs/:id
                 └─ Candidate clicks Apply Now
                      ├─ GET /api/cvs
                      ├─ (Optional) POST /api/cvs [multipart file]
                      └─ POST /api/applications [jobId, cvId, applicationNote]
                           └─ On 201: show success and navigate to My Applications
```

**Definition of done for the basic Candidate Jobs section:** The first five endpoints above are implemented and tested; in particular, `POST /api/applications` succeeds and handles invalid job IDs, someone else's CV, and duplicate applications. Bookmarks and role matching are separate optional work.
