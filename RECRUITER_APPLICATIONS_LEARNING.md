# KhdimaLink Recruiter Applications learning guide

Study one lesson at a time. Open the listed files first, find each named function, and trace its inputs, return value, and failure paths. Code blocks marked **Source excerpt** quote checked-in or working-tree source, with outer indentation adjusted where helpful. **Illustrative** blocks show example IDs or contract shapes. The guide follows the working tree on `feature/message-api` at merge commit `f06c531`, including the existing uncommitted Communication integration. The verification numbers refer to the run recorded in `PROGRESS.md`.

## Course map

| Lesson | Study topic |
| --- | --- |
| 1 | Service boundaries, Prisma models, keys, and migrations |
| 2 | Express routing, authentication, and request-local identity |
| 3 | Candidate CV upload, published jobs, and application submission |
| 4 | Recruiter jobs, protected Company & Jobs APIs, and grouped counts |
| 5 | Applicant lists, pagination, and application details |
| 6 | CV authorization, file descriptors, and PDF streaming |
| 7 | Status transitions, recruiter assignment, transactions, and conflicts |
| 8 | Chat context, access policy, conversations, and REST history |
| 9 | Socket.IO authorization, persistence, and delivery |
| 10 | Full walkthrough, testing, and current limits |

## Lesson 1 — Service ownership and PostgreSQL

### Learning objective

Follow the keys across the three services and identify which database can enforce each relationship.

### Prerequisites

Know what a table, primary key, and HTTP request are. Read a Prisma model as a list of columns plus rules.

### Files to read

| Exact path | Purpose and connections |
| --- | --- |
| `micro-services/company-jobs/src/server.ts` | Entry point. Imports the default Express app and listens on 3001. |
| `micro-services/company-jobs/src/app.ts` | Default app export. Mounts the public jobs router at `/api/company-jobs/jobs`, the internal router at `/internal/companies`, and the error handler. |
| `micro-services/company-jobs/src/lib/prisma.ts` | Exports `prisma`, a generated `PrismaClient` instance shared by Company & Jobs repositories. Imports `dotenv/config`. |
| `micro-services/hiring/src/server.ts` | Imports `dotenv/config` and the default Express app. Listens on 3002. |
| `micro-services/hiring/src/app.ts` | Default app export. Installs `express.json()` and mounts `/api/cvs`, `/api/applications`, `/api/recruiter`, and `/internal` before its error handler. |
| `micro-services/hiring/src/lib/prisma.ts` | Exports Hiring's shared `prisma` using the generated `PrismaClient`. Entry points and tests set environment configuration. |
| `micro-services/communication/src/server.ts` | Wraps the default Express app with Node's `createServer`, calls `attachChatSocket`, and listens on `127.0.0.1` with `PORT` defaulting to 3003. |
| `micro-services/communication/src/app.ts` | Default app export. Mounts `/api/conversations` and its error handler on the HTTP server also used by Socket.IO. |
| `micro-services/communication/src/lib/prisma.ts` | Exports Communication's shared `prisma` from its generated client and imports `dotenv/config`. |
| `micro-services/company-jobs/prisma/schema.prisma` | `Company`, `Job`, `WorkMode`, and `JobStatus`. |
| `micro-services/hiring/prisma/schema.prisma` | `Application`, `CV`, `ApplicationStatusHistory`, and `ApplicationStatus`. |
| `micro-services/communication/prisma/schema.prisma` | `Conversation` and `Message`. |

### Concepts

```text
Candidate / recruiter --HTTP--> Hiring :3002 ----------> Hiring PostgreSQL
                                   |
                                   | HTTP job lookup / company ownership
                                   v
                              Company & Jobs :3001 ---> Company & Jobs PostgreSQL

Candidate / recruiter --HTTP + Socket.IO--> Communication :3003
                                               |             |
                                 HTTP context  |             +--> Communication PostgreSQL
                                               v
                                          Hiring :3002
```

Company & Jobs decides what a job is, whether it is public, and which company owns it. Hiring decides which submissions exist for the job, which CV they reference, who is assigned, and what the application status is. Communication decides how to store and serve chat after consulting Hiring. Keeping the databases separate lets each service change its own schema and enforce its own rules. Service calls pass IDs and selected facts across the boundary. A local Prisma transaction cannot cover those HTTP calls and the other services' writes.

```text
Company & Jobs DB    Company.id <-- local FK -- Job.companyId
Hiring DB            CV.id <-- local FK -- Application.cvId
Hiring DB            Application.id <-- local FK -- ApplicationStatusHistory.applicationId
Communication DB     Conversation.id <-- local FK -- Message.conversationId

Across services      Hiring.Application.jobId -----> Company & Jobs.Job.id
Across services      Communication.Conversation.applicationId -----> Hiring.Application.id
```

| Model | What to recognize in the schema |
| --- | --- |
| `Company` and `Job` | One company can have many jobs. `Job.companyId` is a local foreign key. Job statuses are `DRAFT`, `PUBLISHED`, and `CLOSED`. The current default is `PUBLISHED`. A job also holds title, description, location, work mode, skills, requirements, and responsibilities. |
| `Application` | Integer primary key. `jobId` is indexed and refers to Company & Jobs by convention. `cvId` is a local FK with restricted deletion of the CV. `recruiterId` is nullable and stores the assigned integer recruiter. New rows default to `UNDER_REVIEW`. The note can hold 2,000 characters. Job title, company name, employment type, and location snapshot fields are nullable and the legacy submission path leaves them unset. |
| `CV` | Integer primary key, unique `storageKey`, display filename, byte size, default flag, and timestamps. Hiring stores PDF bytes on disk and their metadata in PostgreSQL. Several applications may reference one CV. |
| `ApplicationStatusHistory` | Holds application ID, optional previous status, required next status, optional `changedBy` and `note`, and creation time. The local FK cascades on application delete. The index starts with application ID and then creation time. The recruiter transition writes the actor ID as text and leaves history `note` unset. |
| `Conversation` | Its own integer ID and a unique external `applicationId`. It stores required integer `candidateId` and `recruiterId` with separate participant indexes. |
| `Message` | Its own integer ID, local `conversationId` FK with restricted conversation deletion, external integer `senderId`, up to 2,000 characters of text, and timestamp. The history index starts with conversation ID and creation time. |

Both Hiring ownership columns are nullable individually. The database requires exactly one of `candidateId` (legacy integer) and `candidateUserId` (PostgreSQL UUID) on each application and CV. Separate unique keys on candidate/job constrain duplicate applications for each identity representation. They establish no identity mapping between the two representations. The FK from applications to CVs checks existence. The application code checks that the linked CV belongs to the same owner.

### Important code excerpts

**Source excerpt** from Hiring's dual-ownership migration.

```sql
ADD CONSTRAINT "Application_exactly_one_candidate_owner"
    CHECK (("candidateId" IS NULL) <> ("candidateUserId" IS NULL));
```

One null test must be true and the other false. This catches both owners present and both owners absent even for a write made outside Express. Read the migration as well as the schema because this SQL check lives in the migration.

| Exact migration path | Change to trace |
| --- | --- |
| `micro-services/company-jobs/prisma/migrations/20261114224711_init/migration.sql` | Creates Company, Job, and their FK. |
| `micro-services/company-jobs/prisma/migrations/20261117151155_add_job_status/migration.sql` | Adds the job enum and initially defaults to draft. |
| `micro-services/company-jobs/prisma/migrations/20261125184722_add_job_skills_requirements/migration.sql` | Adds arrays and changes the default for new jobs to published. |
| `micro-services/company-jobs/prisma/migrations/20261125194420_add_job_responsibilities/migration.sql` | Adds the responsibilities array. |
| `micro-services/hiring/prisma/migrations/20261120155611_init_cv/migration.sql` | Creates CV metadata with its storage-key uniqueness and candidate index. |
| `micro-services/hiring/prisma/migrations/20261123205600_add_application/migration.sql` | Creates applications with an under-review default, CV FK, job index, and legacy uniqueness. |
| `micro-services/hiring/prisma/migrations/20261209182758_add_application_shortlisting_and_recruiter/migration.sql` | Adds shortlisting and nullable assignment. |
| `micro-services/hiring/prisma/migrations/20261212230000_add_application_status_history/migration.sql` | Adds `SUBMITTED`, job snapshots, the longer note, and history. |
| `micro-services/hiring/prisma/migrations/20261213010000_add_dual_candidate_ownership/migration.sql` | Holds table locks in a transaction, reports ownerless legacy rows before changing the schema, adds UUID columns, relaxes integer nullability, and enforces exclusive ownership and UUID/job uniqueness. |
| `micro-services/communication/prisma/migrations/20261207172744_init_chat/migration.sql` | Creates chat tables, the unique application key, the message FK, and indexes. |

### Execution flow

A server mounts the Express router. The router runs middleware and calls a controller. The controller parses HTTP input and delegates to a service. The service coordinates business rules, repositories, and any HTTP clients. A repository builds a Prisma query. Prisma runs it against that service's PostgreSQL database. The controller then sends a response.

### Common mistakes

- `Job.id`, `Application.id`, and `Conversation.id` are separate IDs. Follow `Application.jobId` and `Conversation.applicationId` to cross services.
- A nullable owner field alone tells only half the story. Read the other owner field and the SQL check together.
- Earlier migrations explain historical defaults. Read the full migration chain for the current default.

### Practice questions

1. Which database prevents a message from pointing to a missing conversation?
2. If an integer job ID appears on an application, how does Hiring check company ownership?
3. What prevents two applications by the same UUID candidate for the same job?
4. What is the distinction between a CV's display filename and its storage key?

## Lesson 2 — Express middleware and authentication

### Learning objective

Trace how the server identifies a caller and passes that identity to the endpoint for authorization.

### Prerequisites

Lesson 1 and basic HTTP headers and status codes.

### Files to read

| Exact path | Purpose, exports, and dependencies |
| --- | --- |
| `micro-services/hiring/src/modules/applications/application-routes.ts` | Imports Express `Router`, controller handlers, and auth middleware. Exports a default candidate router, `recruiterRouter`, and `internalApplicationRouter`. Its local `handleInvalidRouteParameter` handles malformed URI parameters. |
| `micro-services/hiring/src/middleware/mock-auth.ts` | Exports `mockAuth`, `requireDevRecruiter`, and `DevRecruiter`. Uses `createHash`, `timingSafeEqual`, Express types, and `AppError`. Helpers `matchesRecruiterCredential` and `readDevId` validate configured identity. |
| `micro-services/hiring/src/middleware/internal-auth.ts` | Exports `requireInternalService` using Express `RequestHandler` and Node crypto. Protects the internal applications path. |
| `micro-services/company-jobs/src/middleware/internal-auth.ts` | Exports its own `requireInternalService`, protecting the internal company router with a separate service credential. |
| `micro-services/hiring/src/middleware/candidate-auth.ts` | Exports `createRequireCandidate` and `CandidateAuthLocals`. Imports Node `createPublicKey`, `jose`'s `jwtVerify` and `JWTPayload`, and `AppError`. This factory is exercised by tests on a small app. |
| `micro-services/hiring/src/utils/app-error.ts` | Exports `AppError`, an `Error` carrying an HTTP `statusCode`. Services throw it to report expected failures. |
| `micro-services/hiring/src/middleware/error-handler.ts` | Exports `errorHandler`. Maps malformed JSON, Multer size errors, duplicate Application errors, and `AppError` to JSON. Logs unexpected errors and returns a generic 500. |
| `micro-services/company-jobs/src/middleware/error-handler.ts` | Exports `errorHandler`, an Express `ErrorRequestHandler` that logs unexpected errors and responds with generic 500 JSON. |

### Concepts

Authentication establishes who the caller is. Authorization decides what that identity can do, such as viewing an application whose job is owned by the recruiter's company. Express middleware can stop a request by responding or throwing, or call `next()` to pass it along. `res.locals` carries server-set values for the current request. The controller type `Response<unknown, { recruiter: DevRecruiter }>` helps TypeScript check access to those fields. Middleware still needs to establish them at runtime.

- The legacy Hiring candidate `mockAuth` requires `NODE_ENV=development` and sets candidate ID 10. That route uses development mode as its gate and accepts no candidate login credential.
- `requireDevRecruiter` requires development, `HIRING_DEV_RECRUITER_AUTH_ENABLED=true`, and the configured `HIRING_DEV_RECRUITER_TOKEN` as a Bearer credential. It compares fixed-length SHA-256 digests with `timingSafeEqual` and rejects reuse of the Company & Jobs internal token. Missing or incorrect credentials or a disabled development gate return `401` with a Bearer challenge. A matched credential with invalid `HIRING_DEV_RECRUITER_ID` or `HIRING_DEV_RECRUITER_COMPANY_ID` returns `403`. Valid IDs fit PostgreSQL's positive integer range.
- Company & Jobs uses `COMPANY_JOBS_INTERNAL_TOKEN`. Hiring uses `HIRING_INTERNAL_TOKEN` for chat context and rejects it if configured equal to the Hiring recruiter token. Both internal guards set `Cache-Control: no-store`. Blank server configuration gives `503`, and a missing or invalid caller credential gives `401`. Keep all values private.
- The standalone candidate verifier parses a base64 DER SPKI Ed25519 public key and verifies a Bearer JWT using `EdDSA`, issuer `hireflow-identity`, and type `JWT`. It requires `sub`, `role`, `jti`, `iat`, and `exp`, checks the UUID subject, and rejects explicit audiences under the current contract. Valid candidate claims become `res.locals.candidateAuth`. Bad credentials are `401`, a verified other role is `403`, and a syntactically recognized JWT with unusable key configuration is `503`. The current application and CV routes still mount `mockAuth`.

### Important code excerpts

**Source excerpt** from `application-routes.ts` and the end of `requireDevRecruiter`, respectively.

```ts
recruiterRouter.get("/jobs", requireDevRecruiter, listRecruiterJobs);
```

```ts
res.locals.recruiter = { id, companyId };
next();
```

Read the argument order in the router. Once the guard calls `next()`, `listRecruiterJobs` can read the company ID and authorize the company-scoped request using server configuration.

### Execution flow

`GET /api/recruiter/jobs` enters Hiring's app, matches `recruiterRouter`, runs `requireDevRecruiter`, then runs `listRecruiterJobs`. A thrown `AppError` reaches Hiring's error handler. In the protected service-to-service routes, the same sequence starts with the corresponding `requireInternalService` and checks a service identity.

### Common mistakes

- A recruiter in the correct company may still lack permission to advance an application assigned to another recruiter. See Lesson 7.
- A TypeScript type tells the compiler about a value. It adds no runtime validation to a header, JSON body, or type assertion.
- The presence of the UUID verifier in the source does not activate it on a route. Check the actual router registration.

### Practice questions

1. Where does the company ID used by the recruiter jobs controller come from?
2. When does Hiring answer 403 before entering the recruiter controller?
3. What is the lifetime of a value in `res.locals`?
4. Which check is necessary even after a recruiter has presented a valid credential?

## Lesson 3 — Candidate submission and the published job

### Learning objective

Follow the legacy candidate from CV upload to a persisted `UNDER_REVIEW` application.

### Prerequisites

Lessons 1–2, JSON, and the idea of multipart file uploads.

### Files to read

| Exact path | Purpose, exports, and dependencies |
| --- | --- |
| `micro-services/hiring/src/modules/cvs/cv-routes.ts` | Default router. Chains `mockAuth`, Multer memory storage with a 5 MiB `file` field limit, and the CV controller. |
| `micro-services/hiring/src/modules/cvs/cv-controller.ts` | Exports `uploadCv` and `retriveCvs` (source spelling). Uses Express types and calls `saveCv` and `geCvs`. |
| `micro-services/hiring/src/modules/cvs/cv-service.ts` | Exports `saveCv` and `geCvs`. Coordinates filesystem helpers, Prisma repository functions, metadata mapping, and best-effort `unlink` after a failed database insert. `Express.Multer.File` supplies file metadata and buffer types. |
| `micro-services/hiring/src/modules/cvs/cv-repository.ts` | Exports `createCv`, `findCvsByCandidateId`, `findCvByIdAndCandidateId`, and `findCvForApplication`. Imports `prisma` and the generated `Application` type. |
| `micro-services/hiring/src/modules/applications/application-controller.ts` | Uses Express request/response types, the Prisma `ApplicationStatus` enum, `DevRecruiter`, `AppError`, service functions, and the file helper. Exports `createApplication`, `listRecruiterJobs`, `listRecruiterJobApplications`, `showRecruiterApplication`, `viewRecruiterCv`, `downloadRecruiterCv`, `patchRecruiterApplicationStatus`, and `showApplicationChatContext`. |
| `micro-services/hiring/src/modules/applications/application-service.ts` | Exports `submitApplication`, `getRecruiterJobs`, `getRecruiterJobApplications`, `getRecruiterApplication`, `getRecruiterApplicationCv`, `changeRecruiterApplicationStatus`, and `getApplicationChatContext`. Combines application/CV repositories with the jobs client, `AppError`, `DevRecruiter`, and Prisma's status type. |
| `micro-services/hiring/src/modules/applications/application-repository.ts` | Exports `CreateApplicationData`, `createApplication`, `findApplicationById`, `findApplicationChatContext`, `countApplicationsByJobIds`, `findJobApplications`, and `updateApplicationStatus`. Uses shared `prisma` and generated `Application` and `ApplicationStatus` types. |
| `micro-services/hiring/src/clients/jobs-client.ts` | Exports `findPublishedJob`, `listCompanyJobs`, `verifyCompanyJob`, and `CompanyJobsQuery`. Uses fetch and translates errors with `AppError`. Reads `JOBS_SERVICE_URL` at module initialization. |
| `micro-services/hiring/src/utils/file-storage.ts` | Exports `resolvePath`, `saveFile`, `deleteFile`, and `openCvFile`. Uses crypto UUID generation, Node filesystem functions and `FileHandle`, `path`, and `AppError`. |
| `micro-services/company-jobs/src/modules/jobs/job-routes.ts` | Exports a default public router and `internalJobRouter`. Wires Express `Router`, controllers, the internal guard, and `handleInvalidCompanyPath`. |
| `micro-services/company-jobs/src/modules/jobs/job-controller.ts` | Exports `getJobs`, `getJobById`, `getCompanyJobs`, and `getCompanyJobOwnership`. Uses Express types and `WorkMode`. Imports the service's `getJobById` as `getOneJob`. |
| `micro-services/company-jobs/src/modules/jobs/job-service.ts` | Exports `getPaginatedJobs`, `getJobById`, `getPaginatedCompanyJobs`, and `getCompanyJob`. Shapes responses around job repository functions and uses `WorkMode` and `CompanyJobStatusFilter`. |
| `micro-services/company-jobs/src/modules/jobs/job-repository.ts` | Exports `CompanyJobStatusFilter`, `findJobs`, `countJobs`, `findJobById`, `findCompanyJob`, and `findCompanyJobsPage`. Uses shared `prisma`, `Prisma.JobWhereInput`, and generated enums. |

### Concepts

`async` functions return promises. `await` resumes a function when its dependency finishes, so a database or HTTP wait yields execution to other work. A rejected promise must be caught where it can be handled or allowed to reach the framework's error handler. Express 5 forwards rejected route-handler promises to its error flow. Notice that `saveCv` awaits the file write before trying the row insert. Deleting the new file after a database error is cleanup across two resources. It provides no shared transaction between filesystem and database.

### Important code excerpts

**Source excerpt** from `submitApplication`.

```ts
const cvOfCandidant = await findCvByIdAndCandidateId(cvId , candidateId)
```

**Source excerpt** from Company & Jobs' `findJobById`.

```ts
where : {
    id ,
    status : JobStatus.PUBLISHED
},
```

The first lookup enforces ownership of the submitted CV. The second runs in the other service and gives content visibility to the candidate path. The app repository passes the accepted data to `prisma.application.create`. PostgreSQL fills the status default.

### Execution flow and endpoint reference

- **`POST /api/cvs` on Hiring.** Legacy candidate development gate. Send multipart `file`. `uploadCv` checks that the file exists and starts with `%PDF-`. `saveCv` calls `resolvePath` and `saveFile` to write to `uploads/cvs` using a generated key and exclusive file creation, then calls `createCv`. Success is `201 { id, filename, sizeBytes, updatedAt, isDefault }`. Missing file or a wrong prefix is `400`, size above the limit is `413`, and unexpected storage errors are `500`. An upload checks a signature prefix, so that check alone does not validate a whole PDF.
- **`GET /api/cvs` on Hiring.** Same candidate gate and no input parameters. `retriveCvs` calls `geCvs` → `findCvsByCandidateId`. The `200` body is an array of `{ id, filename, sizeBytes, isDefault }`, newest first. Either legacy CV route returns `401` outside development.
- **`GET /api/company-jobs/jobs` on Company & Jobs.** Public. Optional `page` (default 1), `limit` (default 10, max 100), `search`, `location`, and `workMode` (`REMOTE`, `HYBRID`, `ONSITE`). `getJobs` → `getPaginatedJobs` → `countJobs` and `findJobs`. Returns `200 { page, limit, skip, total, totalPages, jobs }` with published jobs ordered by ID. Each item has `id, title, description, location, workMode, companyName, skills, requirements, responsibilities`. Invalid paging or work mode produces `400`.
- **`GET /api/company-jobs/jobs/:id` on Company & Jobs.** Public. Positive PostgreSQL integer job ID. Controller `getJobById` → service `getJobById` → `findJobById`. Success is a single object with the same keys as a public list item. Current detail source fills `responsibilities` from `job.requirements`, while the list uses `job.responsibilities`. The lookup checks published status. Invalid ID yields `400`, and missing or unpublished jobs yield `404`.
- **`POST /api/applications` on Hiring.** Legacy candidate development gate. Send JSON `{ jobId, cvId, applicationNote? }`. The IDs must be positive integers and the optional note is a string up to 2,000 characters. `createApplication` reads the server-set candidate ID and calls `submitApplication` → `findCvByIdAndCandidateId` → `findPublishedJob` → repository `createApplication`. Success is `201 { id, jobId, status, createdAt }` with `UNDER_REVIEW`. The new row has a null recruiter. Malformed JSON and ordinary validation errors give `400`. Outside development gives `401`. Missing or unowned CVs and unavailable job IDs give `404`. Duplicate submissions produce Prisma `P2002`, mapped to `409`. The public job client's fetch failure gives `503` and unexpected upstream HTTP status gives `502`.

`findPublishedJob` has a five-second abort signal and reads the public detail endpoint with no internal Bearer header. Its successful response is parsed as JSON. The protected jobs client has stricter schema validation, discussed in Lesson 4.

### Common mistakes

- Supply numeric JSON IDs in the application body. A URL parameter arrives as a string and is parsed in a different layer.
- Use the application's returned `id` later for status and chat. The CV upload ID identifies a CV.
- A recruiter can inspect an application for an owned closed job. Candidate submission checks the published-job route.

### Practice questions

1. Which function removes a just-written file if CV row creation fails?
2. Where is `UNDER_REVIEW` set for a normal candidate submission?
3. What two independent resources must a valid application reference before it can be inserted?
4. How does the duplicate constraint help if two valid submissions arrive together?

## Lesson 4 — Recruiter jobs and application counts

### Learning objective

Trace one page of jobs from Company & Jobs and see how Hiring adds application counts with one grouped query.

### Prerequisites

Lessons 1–3 and basic familiarity with arrays, maps, and query strings.

### Files to read

- `micro-services/hiring/src/modules/applications/application-routes.ts`, `micro-services/hiring/src/middleware/mock-auth.ts`, and `micro-services/hiring/src/modules/applications/application-controller.ts` for the guard and `listRecruiterJobs`.
- `micro-services/hiring/src/modules/applications/application-service.ts` and `micro-services/hiring/src/modules/applications/application-repository.ts` for `getRecruiterJobs` and `countApplicationsByJobIds`.
- `micro-services/hiring/src/clients/jobs-client.ts` for `getInternalJobs`, `listCompanyJobs`, `parseCompanyJobsPage`, `parseCompanyJob`, and `verifyCompanyJob`.
- `micro-services/company-jobs/src/modules/jobs/job-routes.ts`, `micro-services/company-jobs/src/middleware/internal-auth.ts`, and `micro-services/company-jobs/src/modules/jobs/job-controller.ts` for routing, the service guard, and both internal handlers.
- `micro-services/company-jobs/src/modules/jobs/job-service.ts` and `micro-services/company-jobs/src/modules/jobs/job-repository.ts` for page shaping, ownership lookup, and SQL filters.

### Concepts

A Prisma `where` object describes which rows may qualify. `findUnique()` starts from a unique key and can add another condition. `count()` gives an aggregate for matching rows. `groupBy()` computes an aggregate per key and returns one result per present group. The database does the counting.

Protected title search escapes PostgreSQL LIKE wildcard characters and uses a case-insensitive substring match. The company lookup, counts, and page are read under `RepeatableRead` in `findCompanyJobsPage`. They see one local database snapshot. Hiring's separate count query may observe application activity that happened after Company & Jobs read its page.

If `P` jobs come back and Hiring gets `G` count groups, its map creation and decoration cost roughly `O(P + G)` in JavaScript and store `O(G)` map entries. The group query covers all requested job IDs together. Database cost depends on matching rows and the PostgreSQL plan. Deep offset pages can require walking past many rows. The early page check avoids offset calculation when the count already proves the page is empty.

### Important code excerpts

**Source excerpt** from Hiring's `countApplicationsByJobIds`.

```ts
return prisma.application.groupBy({
    by: ["jobId"],
    where: { jobId: { in: jobIds } },
    _count: { _all: true },
});
```

**Source excerpt** from Company & Jobs' `findCompanyJob`.

```ts
return prisma.job.findUnique({
    where: { id: jobId, companyId },
    select: { id: true, companyId: true },
});
```

The service uses the first query for counts across all application statuses. An empty job page returns an empty grouping immediately. A page job without a group gets zero via `countsByJobId.get(job.id) ?? 0`. The second query proves that the job identified by its primary key also has the expected company ID.

### Execution flow and endpoint reference

| Endpoint | Input and authentication | Function chain and successful response | Common errors |
| --- | --- | --- | --- |
| Hiring `GET /api/recruiter/jobs` | Development recruiter Bearer credential. Optional `search` up to 200 characters, `status=all\|active\|closed`, `page=1`, `limit=10` with max 100. Rejects unknown keys, repeated/non-string inputs for these fields, and NUL in search. Company comes from `res.locals.recruiter`. | `requireDevRecruiter` → `listRecruiterJobs` → `getRecruiterJobs` → `listCompanyJobs` then `countApplicationsByJobIds`. `200 { jobs, counts, pagination }`. Each job has `id, companyId, title, location, workMode, status, applicationCount`. Counts and pagination come from upstream. | `400` input, `401` or `403` recruiter guard, `404` missing company, and `502`, `503`, or `504` for upstream failures. |
| Company & Jobs `GET /internal/companies/:companyId/jobs` | `COMPANY_JOBS_INTERNAL_TOKEN` as Bearer, positive integer company ID, same four filters and defaults. | `requireInternalService` → `getCompanyJobs` → `getPaginatedCompanyJobs` → `findCompanyJobsPage`. `200 { jobs, counts: { all, active, closed }, pagination: { page, limit, total } }`. Job keys are the same without Hiring's application count. | `400` malformed input, `401` bad credential, `503` absent server secret, `404` missing company, `500` unexpected failure. An existing empty company gets an empty page. |
| Company & Jobs `GET /internal/companies/:companyId/jobs/:jobId` | Same service guard. Both IDs are positive PostgreSQL integers. The handler reads the two path IDs. | `requireInternalService` → `getCompanyJobOwnership` → `getCompanyJob` → `findCompanyJob`. `200 { id, companyId }`. Any owned job status qualifies. | `400` invalid IDs, `401` bad credentials, `503` absent server secret, `404` for foreign and missing jobs alike, `500` unexpected failure. |

`all` includes draft jobs, `active` selects published jobs, and `closed` selects closed jobs. Counts apply to the whole company-and-search scope. The selected status controls the row list and `pagination.total`. Internal pages order by job ID ascending.

**Source excerpt** from Hiring's `getInternalJobs`.

```ts
const response = await fetch(`${baseUrl}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: "manual",
    signal,
});
```

`listCompanyJobs` encodes each filter with `URLSearchParams`. The shared fetch helper uses a five-second signal through body parsing and avoids following redirects. It translates upstream authorization rejection, unexpected responses, or invalid JSON into `502`, connection/configuration problems or upstream service-unavailable into `503`, timeout into `504`, and upstream missing resources into `404`. The page parser checks counts, requested pagination, expected page length, unique IDs, status, work mode, and company on every row. `verifyCompanyJob` checks the returned job ID and company ID. Treat JSON boundary values as `unknown` until checked.

### Common mistakes

- `counts.active` is a job count. `jobs[i].applicationCount` is an application count for one job.
- An upstream 200 still requires validation. A page with a job from another company is rejected.
- The public job client checks publication. The protected ownership API accepts owned jobs in all statuses.

### Practice questions

1. Why do jobs without applications still appear with `applicationCount: 0`?
2. Where does the requested company ID come from in the internal jobs URL?
3. How many application grouping queries does Hiring need for a nonempty page of 20 jobs?
4. Which count becomes `pagination.total` for `status=closed`?

## Lesson 5 — Applicant lists and application details

### Learning objective

Read a company-scoped applicant page and explain the difference between a row count, status totals, and one application's CV metadata.

### Prerequisites

Lessons 2 and 4, plus the Hiring models from Lesson 1.

### Files to read

- `micro-services/hiring/src/modules/applications/application-routes.ts` for both recruiter GET routes.
- `micro-services/hiring/src/modules/applications/application-controller.ts` for `parsePositiveInteger`, `listRecruiterJobApplications`, and `showRecruiterApplication`.
- `micro-services/hiring/src/modules/applications/application-service.ts` for `getRecruiterJobApplications`, `findAuthorizedApplication`, and `getRecruiterApplication`.
- `micro-services/hiring/src/modules/applications/application-repository.ts` for `findJobApplications` and `findApplicationById`.
- `micro-services/hiring/src/clients/jobs-client.ts` for `verifyCompanyJob`.
- `micro-services/hiring/src/modules/cvs/cv-repository.ts` for `findCvForApplication`.

### Concepts

In the list route, Hiring can check ownership using the job ID from the URL before querying any applications. In the details route, Hiring first reads the application because it needs the stored job ID. `findAuthorizedApplication` checks that job and normalizes a missing/foreign job to the same `404 Application not found` used for a missing application. The authorization boundary is company ownership. Recruiter assignment applies to specific actions in Lesson 7.

`findMany()` produces rows. `select` controls which columns are returned. `count()` can use the same `where` as the page so pagination matches. The grouping uses `{ jobId }` alone so tab counts remain stable across filters within that response. The query reads through one `RepeatableRead` transaction. `createdAt DESC, id DESC` orders equal timestamps deterministically. Very large page numbers can return empty without computing an unsafe offset.

### Important code excerpts

**Source excerpt** from `findJobApplications`.

```ts
const where = { jobId, ...(status === undefined ? {} : { status }) };

return prisma.$transaction(async db => {
    const total = await db.application.count({ where });
    const statusCounts = await db.application.groupBy({
        by: ["status"],
        where: { jobId },
        _count: { _all: true },
    });
```

This is the opening of the transaction. Continue reading the source for the page query and the isolation argument. The conditional spread adds a status equality only when the caller selected one.

**Source excerpt** from `findCvForApplication`.

```ts
return prisma.cV.findUnique({
    where: { id: cvId, candidateId, candidateUserId },
    select: { id: true, filename: true, sizeBytes: true, storageKey: true },
});
```

The unique CV ID locates the record, and both owner fields must match the application. The details service returns only the display metadata. The private key selected by the repository serves the file route in Lesson 6.

### Execution flow and endpoint reference

- **`GET /api/recruiter/jobs/:jobId/applications` on Hiring.** Development recruiter Bearer guard. Positive PostgreSQL integer job ID. Optional `status` defaults to `all`. Supported named filters are `UNDER_REVIEW`, `SHORTLISTED`, `INTERVIEW`, `ACCEPTED`, and `REJECTED`. The explicit `SUBMITTED` filter is rejected. Rows in that state can still be counted and returned by `all`. Optional `page=1` and `limit=10` with max 100. Unknown query keys give `400`. `listRecruiterJobApplications` → `getRecruiterJobApplications` → `verifyCompanyJob` → `findJobApplications`. Success is `200 { jobId, applications, counts, pagination }`. Items have `id, candidateId, jobId, status, recruiterId, cvId, createdAt`. Counts have `all, underReview, shortlisted, interview, accepted, rejected`. Pagination has `page, limit, total`, where total uses the current filter. `all` can exceed the sum of the named counts if there are submitted rows. An empty owned job returns a valid empty list. Invalid input is `400`, the guard can give `401` or `403`, a foreign/missing job is `404`, and upstream errors can give `502`, `503`, or `504`.
- **`GET /api/recruiter/applications/:applicationId` on Hiring.** Same guard and a positive PostgreSQL integer application ID. The handler reads the path ID. `showRecruiterApplication` → `getRecruiterApplication` → `findAuthorizedApplication` → `findApplicationById` and `verifyCompanyJob`, then `findCvForApplication`. Success is `200 { application, cv }`. Application fields are `id, candidateId, jobId, cvId, status, recruiterId, createdAt, applicationNote`. `cv` is `{ id, filename, sizeBytes }` or `null` when no matching owned CV can be found. The UUID candidate field stays internal, and `candidateId` is null for a UUID-owned row. Invalid ID is `400`, auth errors are `401` or `403`, foreign/missing applications share `404`, and upstream failures can give `502`, `503`, or `504`.

### Common mistakes

- `counts.all` describes the job's full collection even while `pagination.total` describes only the selected filter.
- A CV foreign key and a CV owner check solve different problems. The latter explains why a valid application can display null CV metadata.
- Applicant rows expose integer candidate IDs or null. Their DTO has no candidate name field.

### Practice questions

1. Why does the list route check ownership before querying applications, while the details route reads an application first?
2. With six applications and two shortlisted, what should a shortlist filter report for `counts.all` and `pagination.total`?
3. What prevents paging ties when multiple applications share a timestamp?
4. What is the API outcome for a known application whose job belongs to another company?

## Lesson 6 — Read a PDF from an authorized file descriptor

### Learning objective

Trace authorization from the application to the CV metadata and understand how the actual file is opened and streamed.

### Prerequisites

Lesson 5 and the distinction between a pathname, file bytes, and an HTTP header.

### Files to read

- `micro-services/hiring/src/modules/applications/application-routes.ts` for the inline and download routes.
- `micro-services/hiring/src/modules/applications/application-controller.ts` for `viewRecruiterCv`, `downloadRecruiterCv`, and the shared `sendRecruiterCv`. It imports `win32` and the promise version of `pipeline`.
- `micro-services/hiring/src/modules/applications/application-service.ts` for `getRecruiterApplicationCv` and `findAuthorizedApplication`.
- `micro-services/hiring/src/modules/cvs/cv-repository.ts` for the matched-owner `findCvForApplication`.
- `micro-services/hiring/src/utils/file-storage.ts` for `openCvFile` and `FileHandle`.

### Concepts

A file descriptor is an OS handle to an open file or directory. The code opens each child using the preceding directory's descriptor via Linux `/proc/self/fd`. This keeps the lookup tied to the directory that was already opened. Opening directory components with `O_DIRECTORY | O_NOFOLLOW` requires real directories. The file itself is opened read-only with `O_NOFOLLOW | O_NONBLOCK`. The code checks the final descriptor's type and link count, then reads the first five bytes from it to check the PDF signature. The stream comes from that same descriptor, starting at byte 0. `finally` closes the parent handles. The stream manages the successful file handle, and the error path closes it explicitly.

A stream moves chunks and can slow down when the receiver cannot accept them yet. `pipeline(stream, res)` connects the file stream to the HTTP response and returns a promise. The handler destroys the response on a stream or connection failure. An interrupted download may have already sent headers and bytes.

### Important code excerpts

**Source excerpt** from `openCvFile`.

```ts
uploads = await open(uploadsDirectory, directoryFlags);
directory = await open(`/proc/self/fd/${uploads.fd}/${cvDirectory}`, directoryFlags);
file = await open(`/proc/self/fd/${directory.fd}/${storageKey}`, fileFlags);
const stat = await file.stat();
if (!stat.isFile() || stat.nlink !== 1) throw new AppError(404, "CV not found");
```

`storageKey` has already passed a strict UUID-shaped PDF-name check. The display filename only influences an HTTP header. The controller takes its basename, replaces disallowed characters, strips leading spaces/dots, bounds its length, and makes sure it has a PDF extension.

### Execution flow and endpoint reference

Both paths require the Hiring development recruiter Bearer credential and a positive PostgreSQL integer application ID.

| Endpoint | Controller and response |
| --- | --- |
| `GET /api/recruiter/applications/:applicationId/cv` | `viewRecruiterCv` calls `sendRecruiterCv` with `inline`. Returns `200` PDF bytes with `Content-Disposition: inline; filename="…"`. |
| `GET /api/recruiter/applications/:applicationId/cv/download` | `downloadRecruiterCv` calls the same function with `attachment`. Returns `200` PDF bytes with `Content-Disposition: attachment; filename="…"`. |

`sendRecruiterCv` → `getRecruiterApplicationCv` → `findAuthorizedApplication` and `findCvForApplication` → `openCvFile` → `pipeline`. The response sets `Content-Type: application/pdf`, length from the opened file, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store`. Bad IDs give `400`, auth errors give `401` or `403`, and a foreign application gives the same `404` as a missing one. An unmatched CV, invalid key, missing file, refused links, or wrong PDF prefix gives a safe CV `404`. Unexpected file errors and unsupported platforms give `500`. Upstream job-check failures can give `502`, `503`, or `504` before serving any file content.

### Common mistakes

- The recruiter selects an application ID. The server obtains the linked CV ID and key itself.
- Opening a descriptor and later reopening a path would introduce a new lookup. This code streams the descriptor it checked.
- The PDF prefix and headers address format and delivery concerns. The source implements no full document validation or malware scanning.

### Practice questions

1. At which step is the application's company checked, and when is the file first opened?
2. Why does `Content-Length` come from `file.stat()`?
3. Which function is shared by inline viewing and download?
4. What are the different roles of the storage key and display filename?

## Lesson 7 — Shortlisting, assignment, and atomic status history

### Learning objective

Explain how the recruiter status endpoint validates a transition, resolves a concurrent conflict, and records the winning change.

### Prerequisites

Lessons 2 and 5 and the primary key and transaction concepts from Lesson 1.

### Files to read

- `micro-services/hiring/src/modules/applications/application-routes.ts` for the PATCH registration.
- `micro-services/hiring/src/modules/applications/application-controller.ts` for `patchRecruiterApplicationStatus`.
- `micro-services/hiring/src/modules/applications/application-service.ts` for `findAuthorizedApplication`, `RecruiterStatus`, `allowedSourceStatuses`, and `changeRecruiterApplicationStatus`.
- `micro-services/hiring/src/modules/applications/application-repository.ts` for `updateApplicationStatus`.
- `micro-services/hiring/prisma/schema.prisma` and `micro-services/hiring/test/recruiter-jobs.test.ts` for the history model, concurrency, and rollback.

### Concepts

A state transition has a starting state, a proposed next state, and permission conditions. Here `RecruiterStatus` is a TypeScript union for the allowed destinations. `allowedSourceStatuses` is a runtime map. The controller validates the JSON before calling the service, so a type annotation never grants permission.

| Destination | Allowed current status | Assignment rule |
| --- | --- | --- |
| `SHORTLISTED` | `UNDER_REVIEW` | Assign the acting recruiter when unassigned. Preserve an assignment already held by that recruiter. |
| `INTERVIEW` | `SHORTLISTED` | Requires the assigned recruiter and preserves the assignment. |
| `ACCEPTED` | `INTERVIEW` | Requires the assigned recruiter and preserves the assignment. |
| `REJECTED` | `UNDER_REVIEW`, `SHORTLISTED`, or `INTERVIEW` | Preserve the assignment, including null when rejecting directly from under review. After shortlisting or interview, require the assigned recruiter. |

`ACCEPTED` and `REJECTED` are terminal in this endpoint. No transition starts at `SUBMITTED`. Company ownership is checked first. When a different recruiter already holds the assignment, the code returns `403` for an attempt to advance to `INTERVIEW` or `ACCEPTED`, and `409` for a shortlist or reject attempt. A transition with an invalid starting status or missing required assignment gives `409`.

### Important code excerpts

**Source excerpt** from `changeRecruiterApplicationStatus`.

```ts
const assignment = status === "SHORTLISTED" && current.recruiterId === null ? recruiter.id : undefined;
const application = await updateApplicationStatus(current, status, recruiter.id, assignment);
if (!application) throw new AppError(409, "Application changed before it could be updated");
return { application };
```

**Source excerpt** from the options to `updateManyAndReturn` in `updateApplicationStatus`.

```ts
where: {
    id: current.id,
    jobId: current.jobId,
    status: current.status,
    recruiterId: current.recruiterId,
},
data: { status, ...(recruiterId === undefined ? {} : { recruiterId }) },
```

This is a conditional update. Matching the key and the values read earlier makes the write conditional on the state the service authorized. `updateManyAndReturn` returns zero or one row here because the predicate includes the primary key. An empty result leaves history untouched. On success the same `prisma.$transaction(async tx => …)` uses `tx.applicationStatusHistory.create` before returning. If that insert rejects, PostgreSQL rolls back the status and recruiter assignment as part of the same transaction. A successful history entry records `applicationId`, `fromStatus`, `toStatus`, and `changedBy: String(actorId)`. Legacy submission lets the application default apply and writes no initial history row.

```text
Request A reads UNDER_REVIEW, unassigned
Request B reads UNDER_REVIEW, unassigned
A matches the predicate, writes SHORTLISTED + assignment + history, commits
B's old predicate matches zero rows after A commits
B receives 409 and writes no history
```

### Execution flow and endpoint reference

**`PATCH /api/recruiter/applications/:applicationId/status` on Hiring.** Development recruiter Bearer credential, positive PostgreSQL integer application ID, and a JSON object with exactly one key, `status`. Allowed values are `SHORTLISTED`, `INTERVIEW`, `ACCEPTED`, and `REJECTED`. `requireDevRecruiter` → `patchRecruiterApplicationStatus` → `changeRecruiterApplicationStatus` → `findAuthorizedApplication` → `findApplicationById` and `verifyCompanyJob` → `updateApplicationStatus` → application update and history insert. Success is `200 { application: { id, candidateId, jobId, status, recruiterId } }`. No history is included in this response.

The endpoint can return `400` for body or path errors, `401` or `403` from the guard, `404` for missing or foreign applications, `403` for advancement by the wrong recruiter, and `409` for transition, assignment, or stale-state conflicts described above. Upstream job-check failures can give `502`, `503`, or `504`. An unexpected transaction failure gives `500`.

### Common mistakes

- The client cannot supply the recruiter ID in the PATCH body. The assignment uses the authenticated actor.
- Starting the allowed transition in memory does not reserve the row. The update predicate settles competing writes.
- The write transaction covers the local state and history. The prior remote job-ownership request is outside it.
- An HTTP 409 can represent an invalid transition or a lost race. Examine the error response and the current stored state.

### Practice questions

1. What happens to an unassigned `UNDER_REVIEW` row when it is rejected?
2. Why would a repository update using only `where: { id }` be insufficient here?
3. What is written if two recruiters race to shortlist the same application?
4. What happens to the assignment if the history insert fails?

## Lesson 8 — Live chat context, policy, and REST reads

### Learning objective

Trace a status and two participant IDs from Hiring to a Communication authorization decision.

### Prerequisites

Lessons 2, 5, and 7.

### Files to read

| Exact path | Purpose, exports, and dependencies |
| --- | --- |
| `micro-services/hiring/src/modules/applications/application-routes.ts` | Mounts `requireInternalService` on the internal applications router before `showApplicationChatContext`. |
| `micro-services/hiring/src/modules/applications/application-controller.ts` | `showApplicationChatContext` validates the path ID and calls the service. |
| `micro-services/hiring/src/modules/applications/application-service.ts` | `getApplicationChatContext` maps the stored columns and rejects UUID ownership for this contract. |
| `micro-services/hiring/src/modules/applications/application-repository.ts` | `findApplicationChatContext` selects the four fields used to construct the response. |
| `micro-services/communication/src/clients/hiring-client.ts` | Exports `findApplicationChatContext`. Imports `isValidId`, `ApplicationChatContext`, and `ApplicationStatus`. The local `isApplicationStatus` validates the enum at runtime. |
| `micro-services/communication/src/chat-access-policy.ts` | Exports the union and object types `ApplicationStatus`, `ApplicationChatContext`, `ChatActor`, and `ChatAction`, plus `isValidId` and `canAccessChat`. Shared by the HTTP client, REST services, and Socket.IO. |
| `micro-services/communication/src/development-context-provider.ts` | Exports `resolveMockActor`. Uses `ChatActor` and development environment checks to map the two local demo credentials to candidate 10 and recruiter 20. Returns a copy of the actor. |
| `micro-services/communication/src/middleware/mock-auth.ts` | Exports `mockAuth`. Uses Express types and `resolveMockActor` to set `res.locals.actor` from a Bearer credential. |
| `micro-services/communication/src/middleware/error-handler.ts` | Exports `errorHandler` as an Express `ErrorRequestHandler`. Returns generic 500 JSON, or delegates if the headers are sent. |
| `micro-services/communication/src/modules/conversations/conversation-routes.ts` | Default router. Chains `mockAuth` with the controller for both GET endpoints. |
| `micro-services/communication/src/modules/conversations/conversation-controller.ts` | Exports `getConversations` and `getConversationMessages`. Typed Express locals carry `ChatActor`. |
| `micro-services/communication/src/modules/conversations/conversation-service.ts` | Exports `hasMatchingParticipants`, `getConversation`, `listConversations`, and `listConversationMessages`. The local `canReadConversation` uses stored membership, fresh context, and the shared policy. Uses a `Participants` type derived with `Pick`. |
| `micro-services/communication/src/modules/conversations/conversation-repository.ts` | Exports `findConversationById`, `findConversationByApplicationId`, `findConversationsByParticipant`, and `createConversation`. Uses `prisma` and local `CreateConversationData`. |
| `micro-services/communication/src/modules/messages/message-repository.ts` | Exports `createMessage` and `findLatestMessagesByConversationId`. Uses `prisma` and local `CreateMessageData`. |

### Concepts

A service response is runtime data. The return type `Promise<ApplicationChatContext | undefined>` tells a caller to handle missing context. `isValidId(id: unknown): id is number` is a type guard. It checks a value and helps the TypeScript compiler narrow the type afterward. The client refuses redirects, uses `cache: "no-store"`, and has a two-second abort signal. It requires the returned application ID to equal the validated requested ID, a positive PostgreSQL integer candidate, a positive integer or explicit null recruiter, and a recognized status. Errors, malformed bodies, non-success responses, timeouts, and missing configuration yield `undefined`. Identity remains development-only, while these application facts come from the real Hiring endpoint.

**Why shortlisting unlocks chat.** `UNDER_REVIEW` fails the action policy even for the candidate who applied. Hiring's successful shortlist writes `SHORTLISTED` and assigns a recruiter. The next fresh context request lets `canAccessChat` match the authenticated role and ID to its respective field and grant both actions. An authorized join can then upsert a conversation. There is no shortlist push or background creation in this flow.

| Hiring status | Read or join an existing matching conversation | Send | Create on an authorized join |
| --- | --- | --- | --- |
| `SUBMITTED`, `UNDER_REVIEW` | Denied | Denied | Denied |
| `SHORTLISTED`, `INTERVIEW`, `ACCEPTED` | Allowed for matching actors | Allowed for matching actors after joining | Allowed when recruiter ID is assigned |
| `REJECTED` | Allowed for matching actors | Denied | Denied |

An outsider fails in every status. The policy rejects identical candidate/recruiter IDs and checks the candidate field for a candidate role and the recruiter field for a recruiter role. `getConversation` also compares stored participants. When Hiring clears the recruiter ID, the candidate may still use an existing matching conversation according to status. No recruiter is authorized and no new conversation can be created in that state. With a different non-null recruiter ID, the stored participant check denies use of the old conversation, including candidate access to that row. There is no automatic rebind.

### Important code excerpts

**Source excerpt** from the client response guard.

```ts
if (returnedId !== applicationId || !isValidId(candidateId) ||
    (recruiterId !== null && !isValidId(recruiterId)) || !isApplicationStatus(status)) {
    return undefined;
}
```

**Source excerpt** from `createConversation`.

```ts
return prisma.conversation.upsert({
    where: { applicationId },
    create: { applicationId, candidateId, recruiterId },
    // Reuse the existing row if another join creates it first.
    update: { applicationId },
});
```

The unique application ID makes simultaneous first joins target the same row. The update branch keeps existing participants. The caller checks their consistency against Hiring.

### Execution flow and endpoint reference

- **Hiring `GET /internal/applications/:applicationId/chat-context`.** Internal Bearer with `HIRING_INTERNAL_TOKEN`. Positive PostgreSQL integer application ID. `requireInternalService` → `showApplicationChatContext` → `getApplicationChatContext` → Hiring repository `findApplicationChatContext` → `prisma.application.findUnique`. Returns `200 { applicationId, candidateId, recruiterId, status }`. Invalid ID gives `400`, bad credential gives `401`, missing application gives `404`, UUID ownership gives `501`, and a blank service token gives `503`. The route reads current values and sends no-store headers.
- **Communication `GET /api/conversations`.** Development Bearer identity under `NODE_ENV=development` and `MOCK_AUTH_ENABLED=true`. The handler uses no filter or paging parameters. `mockAuth` → `getConversations` → `listConversations` → `findConversationsByParticipant` → `canReadConversation` for each row. Returns `200 { conversations: [...] }` in ascending conversation ID order. Each item has `id, applicationId, candidateId, recruiterId, latestMessage`. The preview is `{ id, senderId, text, createdAt }` or null. Failing context checks omit rows, so downtime can return an empty or partial list. Invalid credential gives `401`, and an unexpected database error gives `500`.
- **Communication `GET /api/conversations/:id/messages`.** Same guard and positive decimal conversation ID. `getConversationMessages` → `listConversationMessages` → `findConversationById` → `canReadConversation` → `findLatestMessagesByConversationId`. Returns `200 { messages: [...] }`. Each item has `id, senderId, text, createdAt` with dates serialized as ISO strings. The query selects the latest 50 ordered by descending timestamp and ID, then reverses them for oldest-to-newest display. There are no history paging parameters. Malformed or unsafe ID gives `400`. The repository treats a valid positive JavaScript integer beyond PostgreSQL's range as missing. A missing or inaccessible conversation gives `404`, including when Hiring is unavailable. Invalid auth gives `401`, and unexpected database failures give `500`.

### Common mistakes

- Use the application ID for context and the socket room. REST message history takes the conversation row's own ID.
- REST reads existing rows. The first authorized socket join is where creation can happen.
- `REJECTED` preserves authorized reads after chat has existed. It never opens a conversation by itself.

### Practice questions

1. What validation makes a valid-looking response for a different application unusable?
2. Why does a null recruiter ID prevent new conversation creation?
3. How do history and conversation list respond differently when context is unavailable?
4. Which layer stops a newly reassigned recruiter from reading a conversation stored for the previous one?

## Lesson 9 — Socket.IO rooms, message persistence, and delivery

### Learning objective

Trace a single message from a socket's handshake to the database and then to each authorized recipient.

### Prerequisites

Lesson 8 and basic JavaScript callbacks and promises.

### Files to read

| Exact path | Purpose, exports, and dependencies |
| --- | --- |
| `micro-services/communication/src/chat-socket.ts` | Exports `attachChatSocket`, `ChatClientEvents`, and `ChatServerEvents`. Uses Node's HTTP server type, Socket.IO `Server`, the client and policy helpers, conversation helpers, and `saveMessage`. Local types describe receipts and acknowledgments. `getApplicationId` validates untrusted payloads. |
| `micro-services/communication/src/modules/messages/message-service.ts` | Exports `saveMessage`. Uses `ChatActor`, `ApplicationChatContext`, `canAccessChat`, `getConversation`, and `createMessage`. |
| `micro-services/communication/src/modules/messages/message-repository.ts` | `createMessage` writes the row using the database conversation ID, sender ID, and text. |
| `micro-services/communication/src/modules/conversations/conversation-service.ts` | Read `getConversation` and `hasMatchingParticipants` in the join, send, and delivery paths. |
| `micro-services/communication/src/development-context-provider.ts` | `resolveMockActor` supplies the authenticated identity at handshake. |
| `micro-services/communication/src/client.ts` | Local CLI entry point with no exports. Uses `readline`, `socket.io-client`, and the shared event interfaces. Its local `sendMessage` waits for an acknowledgment. It automatically attempts to join on connect and prints incoming `chat:message` payloads. |

### Concepts

An interface describes a TypeScript contract. The generic `Server` uses separate interfaces for what clients can emit and what the server can emit. `socket.data.actor` carries a server-set identity across events for that socket. Payload parameters still arrive as `unknown` because an actual client can send arbitrary input.

A Socket.IO room groups live connections. The server joins the connection to `conversation:${applicationId}`. That membership helps locate recipients. Hiring checks are still required for sending and receiving. A client acknowledgment is a callback result for the request. `chat:message` is a separate event. The client's five-second acknowledgment timer reports a timeout to the client and does not cancel server-side work.

### Important code excerpts

**Source excerpt** from `chat-socket.ts`.

```ts
export interface ChatClientEvents {
    "conversation:join": (data: unknown, ack: JoinAck) => void;
    "chat:send": (data: unknown, ack: SendAck) => void;
}
```

**Source excerpt** from `saveMessage`.

```ts
const conversation = await getConversation(application);
if (!conversation) return null;

const message = await createMessage({ conversationId: conversation.id, senderId: actor.userId, text });
return { conversation, message };
```

**Source excerpt** from the send handler's delivery loop.

```ts
const recipients = await io.in(room).fetchSockets();
const current = await findApplicationChatContext(applicationId);
if (current && hasMatchingParticipants(conversation, current)) {
    const event = { ...receipt, applicationId, senderId: message.senderId, text: message.text };
    for (const recipient of recipients) {
        if (recipient.rooms.has(room) && canAccessChat(recipient.data.actor, current, "READ")) {
            recipient.emit("chat:message", event);
        }
    }
}
```

The database-generated message ID and creation date populate the receipt. There is one fresh post-save HTTP lookup for the recipient group, followed by an individual authorization decision using each recipient's authenticated actor. Iterating the room is `O(R)` for `R` socket connections. Multiple connections for one participant can each get the event.

### Execution flow and event reference

| Step or event | Input and result | Server execution |
| --- | --- | --- |
| Handshake | `auth.credential` under enabled development mode. Bad or absent auth causes a connection error with `Authentication failed`. | `attachChatSocket` uses `io.use` → `resolveMockActor` → stores `socket.data.actor`. |
| `conversation:join` | Payload `{ applicationId }` and acknowledgment. Success `{ ok: true }`. Denial `{ ok: false, error }`. | Parse a positive PostgreSQL integer ID. Fetch Hiring context. Check `READ`. Call `getConversation(application, actor)`, where creation additionally requires an assigned recruiter and `SEND`. Check stored participants and join the room. |
| `chat:send` | Payload `{ applicationId, text }` and acknowledgment. Text must be a nonblank string of at most 2,000 Unicode code points, measured with `Array.from`. Success `{ ok: true, id, createdAt }`. The original text is persisted. | Re-fetch Hiring and check `SEND`. Require membership in the exact room. `saveMessage` checks again against the passed snapshot, loads an existing conversation without creating one, and calls `createMessage` with the authenticated sender ID. |
| `chat:message` | Server-to-client event `{ id, createdAt, applicationId, senderId, text }`. | After the insert succeeds, the server fetches room members, loads fresh Hiring context, checks stored participants against it, then checks room membership and `READ` for each recipient before emitting. The sender may also receive the event. |

Common join errors are `Invalid application ID`, `Chat access denied`, `Conversation not found`, and `Could not join conversation`. Sends can also return `Invalid message`, `Join conversation first`, and `Could not save message`. Events without a callable acknowledgment are ignored. The handlers read the application ID and text from the client. Identity and status come from the authenticated socket and Hiring.

If Hiring is down before a join or send can be authorized, the operation is denied. If it becomes unavailable after persistence, the fresh lookup fails and live delivery is skipped. A success acknowledgment means the message was saved. Later history may show it when read access is available again. An already joined socket whose rights are revoked can remain in the room, but its next send fails and its actor fails the delivery check. If the application is now rejected, sends checked against that state fail. A message saved while sends were still authorized can pass the later delivery check when the recipient still has read permission.

### Common mistakes

- Room membership and live authorization answer different questions. Remaining in a room does not preserve access.
- Installing the `chat:message` listener after sending may miss an event. In tests register it first.
- An acknowledgment timeout leaves delivery/persistence uncertain. There is no client request ID for deduplication.
- Checks use snapshots. Status or assignment can change between a successful check and a local write, REST response, or socket emission. There is no cross-service atomic transaction, and emitted events cannot be recalled.

### Practice questions

1. Which function chooses the `senderId` used for persistence?
2. What is the difference between the pre-save context and the context used for delivery?
3. How can a client receive a success acknowledgment while nobody receives a live event?
4. What happens to a previously joined recruiter whose assignment is cleared?
5. Why does this design reduce revocation races while still leaving a check-to-use window?

## Lesson 10 — Trace the entire workflow, then read the evidence

### Learning objective

Follow one application from submission through a successful chat message and identify the tests and limits for each part.

### Prerequisites

Lessons 1–9 and the difference between a unit test, an integration test, and a manual deployment check.

### Files to read

| Exact path | Test or reference scope |
| --- | --- |
| `micro-services/hiring/test/candidate-auth.test.ts` | Middleware integration with a small Express app and ephemeral Ed25519 keys. Checks claims, signature, issuer, algorithm, role, audience handling, expiry, and separation from legacy mock auth. Uses no PostgreSQL. |
| `micro-services/hiring/test/applications.test.ts` | Hiring repository and endpoint integration using PostgreSQL. Tests grouped counts, applicant paging, legacy submission, dual ownership and uniqueness, and protected chat context. In the candidate submission case it uses `t.mock.method` on fetch for the upstream published job while sending a real HTTP request to Hiring. |
| `micro-services/hiring/test/recruiter-jobs.test.ts` | Recruiter endpoints with live Hiring and PostgreSQL, and a controllable local HTTP server representing Company & Jobs. Covers auth, ownership, filtering, upstream response/error handling, CV headers and exact bytes, denial of unsafe paths and links, transitions, concurrency, and history rollback. Uses temporary CV storage. |
| `micro-services/company-jobs/test/company-jobs.test.ts` | Real Express routes and a separate PostgreSQL database. Covers internal token behavior, company scoping, job ownership, search and pagination, stable public endpoints, and unchanged database state after reads. |
| `micro-services/communication/test/chat-access-policy.test.ts` | Unit tests for the status matrix, both participant roles, outsiders, invalid IDs, and malformed contexts. |
| `micro-services/communication/test/development-context-provider.test.ts` | Unit tests for development gating, fixed actor mappings, rejected client-supplied actors, and copied return values. |
| `micro-services/communication/test/hiring-client.test.ts` | HTTP client integration with a local Hiring stub. Covers authenticated lookup, nullable recruiter, bad context, unsupported identity shape, and an unavailable upstream. |
| `micro-services/communication/test/conversation-list.test.ts` | Real REST route and PostgreSQL with Hiring stub. Covers authentication, filtering list rows and previews, read-only behavior, and generic database failures. |
| `micro-services/communication/test/conversation-messages.test.ts` | Real REST and PostgreSQL with Hiring stub. Covers authorized chronological history, limit 50, 400/401/404, rejected reads, and hiding history on failed context validation. |
| `micro-services/communication/test/chat-socket.test.ts` | Real Socket.IO connections and PostgreSQL with Hiring stub. Covers both message directions, forged actor and sender claims, room isolation, concurrent/repeated joins, rejected sends, length limits, rejected inserts, persistence across restart, revocation, and downtime before send or delivery. |
| `micro-services/communication/test/helpers/hiring-stub.ts` | Exports `createHiringStub`. Starts an ephemeral HTTP server, checks a test Bearer header, provides controlled status responses, and supports overrides and shutdown. |
| `micro-services/communication/test/helpers/test-database.ts` | Exports `createTestDatabase`. Creates a temporary schema in a local disposable database, deploys the chat migration there, checks the active schema, and drops it during cleanup. Uses `PrismaClient`, `execFile`, and `promisify`. |
| `micro-services/communication/test/integration/shortlist-chat.test.ts` | Real apps from all three services, separate disposable databases, and ephemeral HTTP ports. Verifies real submission, locked joins, status and recruiter persistence after actual PATCH, one conversation, candidate message persistence at delivery, recruiter history and later sends, and UUID chat denial. It inserts a CV metadata fixture. Candidate upload and recruiter PDF reads are covered in the Hiring suite. |
| `micro-services/hiring/package.json`, `micro-services/company-jobs/package.json`, `micro-services/communication/package.json` | Development and build commands. Hiring and Company & Jobs define `npm test`. Communication tests use Node's test runner directly. |
| `PROGRESS.md` and `micro-services/communication/PROGRESS.md` | Historical verification and manual run notes. The root's latest shortlist section and current source supersede older Communication notes about missing Hiring capabilities. |

### Concepts

Unit tests call a small piece of logic such as `canAccessChat` without a server or a database. The HTTP stub still exercises real request construction and parsing. A three-service test exercises the actual HTTP endpoints and database boundaries, using fixture identities and local servers.

**Source excerpt** from the three-service test.

```ts
assert.deepEqual(await Promise.all([join(candidate), join(recruiter)]), [{ ok: true }, { ok: true }]);
assert.equal(await communicationPrisma.conversation.count(), 1);
```

Both join promises start before the test awaits the group. `Promise.all` returns the results in input order and rejects if a promise rejects. The database assertion checks that two successful joins still resulted in one conversation. Later in the test, a `chat:message` listener passes its database read through `then(resolve, reject)` so an assertion failure rejects the waiting promise.

For the Hiring shortlist race, the local ownership server holds both responses until both requests have read the same unassigned row. The suite asserts one `200`, one stale-update `409`, the winning assignment, and one history row. A similar test races acceptance against rejection from `INTERVIEW`. The rollback test arranges for a history insert on its disposable fixture to fail and observes the unchanged application. Socket regressions deliberately change a Hiring response or stop the stub at different points and check both rows and delivery. These tests distinguish a denied send from a saved message whose delivery was suppressed.

### Important code excerpt

**Source excerpt** from the Hiring concurrency test.

```ts
const responses = await Promise.all([first, second]);
assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
```

The test controls when both writes become possible. Simultaneously starting two arbitrary HTTP requests alone would leave it uncertain whether both saw the same initial state.

### Execution flow — one application from start to finish

File shortcuts in this table are the exact basenames under the named service. Their full paths appear in Lessons 3–9.

| Step | Request and concrete functions |
| --- | --- |
| 1. Candidate submits | Hiring's `application-routes.ts` runs legacy `mockAuth` then controller `createApplication`. The service's `submitApplication` uses `findCvByIdAndCandidateId` and jobs client's `findPublishedJob`. Company & Jobs' `job-controller.ts` → `job-service.ts` → `job-repository.ts` runs `getJobById` → `getJobById` → `findJobById`. |
| 2. Hiring stores `UNDER_REVIEW` | Hiring's `application-repository.ts` `createApplication` inserts with Prisma. PostgreSQL supplies the `UNDER_REVIEW` default. The controller returns the application ID. The stored recruiter is null. |
| 3. Recruiter opens an applicant page | `requireDevRecruiter` → `listRecruiterJobApplications` → `getRecruiterJobApplications` → `verifyCompanyJob` → `findJobApplications`. Company & Jobs' `getCompanyJobOwnership` → `getCompanyJob` → `findCompanyJob` checks the company-specific job before Hiring reads the page. |
| 4. Recruiter opens details | `showRecruiterApplication` → `getRecruiterApplication` → `findAuthorizedApplication` → `findApplicationById` and `verifyCompanyJob`, then `findCvForApplication` for the safe metadata. |
| 5. Recruiter views the CV | `viewRecruiterCv` → `sendRecruiterCv` → `getRecruiterApplicationCv`. The same authorization and owner checks run again. `openCvFile` opens the verified file and `pipeline` streams bytes. |
| 6. Recruiter shortlists | `patchRecruiterApplicationStatus` → `changeRecruiterApplicationStatus` checks authorization and allowable transitions. `updateApplicationStatus` conditionally writes `SHORTLISTED` and the assignee and inserts history in one transaction. |
| 7. Both join chat | Communication's `attachChatSocket` handles `conversation:join` after `resolveMockActor` at handshake. Communication's `findApplicationChatContext` calls Hiring's `showApplicationChatContext` → `getApplicationChatContext` → Hiring's repository `findApplicationChatContext`. `canAccessChat` now grants the matching participants read and send. `getConversation` → `findConversationByApplicationId` and, on first authorized access, `createConversation` upserts one row. |
| 8. A message is saved | `attachChatSocket` handles `chat:send`, re-fetches context, checks `SEND` and room membership, and calls `saveMessage` → `getConversation` → `createMessage`. The saved row ties the authenticated sender to the local conversation. |
| 9. Authorized sockets receive it | The send handler fetches room members, reads fresh Hiring context, checks `hasMatchingParticipants` and individual `canAccessChat(..., "READ")`, emits `chat:message` to allowed sockets, and acknowledges the sender. `getConversationMessages` can subsequently serve the saved message after a new access check. |

### Reproducing the test setup

Use separate local UTF-8 disposable PostgreSQL databases. Generate each service's client and apply the existing migrations to its disposable target. Hiring and Company & Jobs suites expect migrated databases. The Communication helper migrates a temporary schema using the database specified by `DATABASE_URL`. Database variables below are names for local test targets. The commands assume the correct directory and installed project dependencies.

| From service directory | Test environment and command |
| --- | --- |
| `micro-services/hiring` | Set `HIRING_TEST_DATABASE_URL` to disposable Hiring. Run `npm test`. |
| `micro-services/company-jobs` | Set `COMPANY_JOBS_TEST_DATABASE_URL` to disposable Company & Jobs. Run `npm test`. |
| `micro-services/communication` | Set `DATABASE_URL` to disposable local Communication. Run `node --import tsx --test test/*.test.ts`. |
| `micro-services/communication` for three services | Set `DATABASE_URL`, `CHAT_INTEGRATION_HIRING_DATABASE_URL`, and `CHAT_INTEGRATION_JOBS_DATABASE_URL` to three distinct local databases. Run `node --import tsx --test test/integration/shortlist-chat.test.ts`. The test sets ephemeral service credentials itself. |

The full isolated verification recorded in the root progress log passed 87 Hiring tests, 74 Communication tests, 16 Company & Jobs tests, and 1 three-service test. That is 178 passed and zero failed on that run. TypeScript passed for Company & Jobs, Communication, and Hiring with declaration emission disabled. This documentation pass inspected the tests and did not rerun them.

### Current limitations

- The test used ephemeral localhost listeners and disposable PostgreSQL. Manual verification on ports 3001, 3002, and 3003 still needs the shared internal tokens, development recruiter mapping, and a published job in the mapped company. The manual procedure is recorded in the latest shortlist section of `PROGRESS.md`.
- Hiring's default TypeScript check reports six pre-existing generated Prisma `TS4094` errors. The recorded check with `--noEmit --declaration false --declarationMap false` passed.
- Recruiter authentication in Hiring resolves one development credential to configured IDs. Communication resolves two fixed development actors. Hiring's candidate submission and CV routes also use a development identity. Real Identity authentication and company membership resolution still require integration.
- UUID owner columns and constraints exist in Hiring. The verified candidate middleware is standalone in this checkout, the candidate routes still use integer ownership, and the chat-context contract returns `501` for UUID-owned applications. The Communication participant and sender fields remain integers.
- Candidate Applications branch reconciliation is outstanding. The root progress record tracks the integer job ID contract, verified identity propagation, treatment of legacy owners, and the transition from `SUBMITTED` to `UNDER_REVIEW`. Current legacy submission goes directly to `UNDER_REVIEW`. The recruiter PATCH route does not implement the missing transition.
- PDF viewing uses the Linux `/proc/self/fd` mechanism and local storage. The code checks a PDF header and file properties. It implements no full PDF parser or scanner.
- The chat conversation list has no paging and checks candidate rows sequentially with up to one Hiring request per row. History is capped at the latest 50. The code provides no automatic replay, message idempotency key, or conversation rebinding after recruiter changes.
- Hiring's ownership check and Communication's authorization checks cross service boundaries. As in Lessons 7 and 9, local transactions and fresh checks limit races. They cannot make distributed authorization and its next use atomic.

### Common mistakes

- The three-service test exercises the real apps through HTTP. It uses seeded records and development configuration, so the fixed-port setup still needs manual verification.
- Read the latest root progress entry when an earlier per-service note describes a feature as pending.
- A test that replaces an upstream service with a stub proves behavior under controlled inputs. Follow the corresponding real-service test to study the actual upstream implementation.

### Practice questions

1. Which test demonstrates that a real Hiring status PATCH unlocks real Communication chat?
2. How do the recruiter tests ensure that two shortlist requests actually compete using the same initial state?
3. Which test layer proves the CV file response headers, and why can the three-service test pass without a real CV upload?
4. What remains to be wired before a verified UUID candidate can submit and chat under the same identity?
5. Trace the application ID, conversation ID, and message ID through the final four workflow steps.
