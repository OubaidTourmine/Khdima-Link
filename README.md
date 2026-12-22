# KhdimaLink — Project Context & Development Guide

> **Purpose of this README:** Give Codex (or another coding assistant) enough context to work on KhdimaLink without repeatedly asking for the project's goals, architecture, and business rules.
>
> **Current focus:** Begin the **Company Management** domain within KhdimaLink, one concept and one implementation step at a time.
>
> **Important:** This document describes both **agreed product decisions** and **planned work**. It is **not proof that a feature has already been implemented**. Inspect the repository before editing or reporting what exists.

## 1. What is KhdimaLink?

KhdimaLink (previously called **HireFlow**) is a recruitment and professional networking platform. It connects candidates and recruiters through jobs, applications, company profiles, hiring workflows, and communication.

### Human account types

- **Candidate:** Maintains a profile/CV, finds jobs, applies for positions, tracks applications, and can connect with other candidates. Candidate-to-candidate chat becomes available after a connection is accepted.
- **Recruiter:** A human user who can join or create a company and carry out hiring activities for that company, according to their company membership role.
- **Admin:** A human user with platform-administration responsibilities; the precise permissions and features are not fully specified yet.

**A company is NOT a fourth login/account type.** A company is an organization/entity with a profile. Recruiters are the humans who sign in and act on behalf of companies.

### Candidate application timeline

An application belongs to a candidate and a job, and progresses within **one application record/timeline**:

`Under Review -> Interview -> Accepted | Rejected`

Applications use a CV and may contain an optional candidate message. Do not implement each status as a separate application.

## 2. Company Management: agreed business model

This is the domain we want to begin implementing.

- A recruiter first has a **human identity/account**, managed by the **Identity/Auth** domain or service.
- The recruiter may **create a company**. The first recruiter who creates it becomes its **Owner**.
- A company may have multiple recruiters/members.
- Company roles are **per-company membership roles**, not necessarily global user-account roles.
- Minimum roles:
  - **Owner:** Can manage company information, team membership, and member roles; can also carry out recruitment work.
  - **Recruiter:** Can perform hiring-related work for their company, but **cannot manage other members' roles by default**.
- A recruiter may be associated with a company via a company membership; company permissions must be checked against that membership.
- Do not create a separate email/password or JWT login for a company.

### Recommended initial domain entities

These are **proposed starting models** for the Company Management design; confirm field details and constraints against the existing code before implementing.

**Company**

- `id` — company identifier
- `name` — organization name
- `description` / `website` / `location` — optional profile data as needed
- timestamps (`createdAt`, `updatedAt`) if useful

**CompanyMember**

- `id` — membership identifier, or an appropriate composite key
- `companyId` — references a company
- `userId` — references the human recruiter identity
- `role` — at least `OWNER` or `RECRUITER`
- timestamps if useful

The relationship is: **one Company has many CompanyMembers**. Each membership associates one recruiter identity with one company and defines their permission in that company.

Whether one recruiter can belong to multiple companies is a **design decision to confirm**, not an assumption to hard-code. If allowed, consider a uniqueness constraint on `(companyId, userId)`.

If Identity and Company Management use separate databases, `userId` is an external identity reference, **not automatically a PostgreSQL foreign key to the Identity database**. Decide how identity validity is checked across service boundaries.

### Important creation invariant

Creating a company should create **both**:

1. The `Company` record.
2. A `CompanyMember` record assigning the creator the `OWNER` role.

When persisted in a single relational database, treat these as **one atomic transaction**: either both succeed or neither succeeds. Avoid creating a company with no initial Owner due to a partial failure.

### Authorization rules to preserve

- Only authenticated, eligible recruiter accounts should be able to create or operate on companies, subject to the eventual Identity/Auth contract.
- Only an authorized company member should be able to access protected company operations.
- `OWNER` can manage members and roles; `RECRUITER` cannot change members' roles unless the policy is explicitly expanded.
- Never trust an incoming `role`, `companyId`, or `userId` in an HTTP request as proof of authorization.
- Permissions are checked for the **specific company**, not only via a global role on the signed-in user.
- Avoid letting the last Owner accidentally be removed or demoted without a defined ownership-transfer policy. This policy still needs explicit design.

## 3. Planned backend architecture

The established approach is **layered architecture** with module-based organization:

```text
HTTP Request
    |
    v
Router -> Middleware -> Controller -> Service -> Repository -> Database
```

Responsibilities:

- **Router:** Registers HTTP methods and endpoint paths, e.g. `POST /companies`.
- **Middleware:** Reusable request parsing, authentication, validation, and error handling.
- **Controller:** Extracts/validates transport-level request information; invokes services; maps outcomes to HTTP responses. Does not write database queries.
- **Service:** Owns business rules and use-case orchestration. Should not depend on Express `req` / `res` objects.
- **Repository:** Owns data-access operations and persistence details. A Service should not need to know Prisma or SQL syntax directly.
- **Database:** Enforces persistence, constraints, relationships, and transactions.

Potential module layout (adapt to the repo; don't generate a competing structure without looking):

```text
src/
  app.ts
  server.ts
  modules/
    company/
      company.routes.ts
      company.controller.ts
      company.service.ts
      company.repository.ts
      company.types.ts
      # DTOs/schemas/errors may be added when actually needed
```

The precise folder names and file conventions should follow the existing repository.

### Service boundaries (longer-term architecture)

Product areas include:

- **Identity/Auth:** Human accounts, login/authentication, identity-related credentials/tokens.
- **Company & Jobs:** Company profiles, memberships, job posts, and company hiring permissions.
- **Hiring:** Applications and interview workflow.
- **Communication:** Candidate connections and messaging.
- **Notifications:** Notification delivery.

Some parts may eventually be separated into microservices. **Do not assume all these services have already been built or deployed.** Prioritize clean domain boundaries without inventing unnecessary distributed infrastructure.

## 4. Technology direction

**Planned / preferred stack** (verify the repo's actual dependencies and versions):

- **Language/runtime:** TypeScript on Node.js.
- **HTTP framework:** Express.
- **Database:** PostgreSQL.
- **ORM/data tooling:** Prisma, once its setup and concepts have been studied.
- **Authentication:** JWT-based identity flow, to be integrated with the Identity/Auth service when its contract is defined.
- **Tooling:** Git/GitHub, Docker when appropriate.
- **Later/optional:** WebSockets, RabbitMQ, service-to-service communication and an API gateway if the design actually needs them.

Use compatible versions and configuration for the repository; do not guess package versions or mix incompatible Prisma tutorials/configurations.

## 5. Current learning and implementation status

**What the developer has learned and practiced:**

- Node.js and Express basics: `express()`, `app.use()`, `app.listen()`, request/response objects, `express.json()`.
- Middleware, `next()`, middleware order, Express `Router()`, route parameters (`:id` and `req.params`), query strings and request bodies.
- TypeScript types versus runtime values, including `import type`.
- Layer responsibilities: Router, Controller, Service, Repository.
- An isolated learning project called **AuthLab**, with demo endpoints and a temporary in-memory users array, to practice those layers.
- Database basics: tables, schema, primary keys, foreign keys, unique constraints, indexes and the conceptual role of PostgreSQL versus Prisma.

**Not yet established as completed in KhdimaLink:**

- PostgreSQL-backed Company Management implementation.
- Prisma models/migrations and real company persistence.
- Finalized Identity/Auth integration and JWT verification contract.
- Real registration/login/refresh-token production flow.
- Company member invitations, ownership transfer, and full RBAC enforcement.

Check the actual repository state before making any claims about completed code. The developer has previously explored these concepts, but discussed plans are not the same as implemented code.

## 6. Suggested order for implementing Company Management

For the deployed membership and recruiter departure workflow, see the [Company & Jobs API and deployment guide](micro-services/company-jobs/README.md#recruiter-departure).

Proceed incrementally. A reasonable sequence is:

1. **Inspect the repo** and summarize what already exists; identify the current framework, TypeScript config, package manager, database setup, and module conventions.
2. **Confirm the domain model**: Company, CompanyMember, owner/recruiter permissions, and user identity references. Clarify any unresolved policies.
3. **Design a minimal API contract**, starting with creating a company and reading a company profile.
4. **Implement Router -> Controller -> Service** with clear interfaces and no invented authentication shortcuts. Use a temporary repository only if the user explicitly wants to postpone PostgreSQL.
5. **Learn and configure PostgreSQL + Prisma** in the existing project, introducing actual database constraints and migrations.
6. **Implement the Repository and a transaction** for company creation plus Owner membership.
7. **Integrate validated identity information** from Auth; enforce per-company authorization for owner/recruiter operations.
8. **Add membership operations, tests, and error handling**, then proceed to job management.

Suggested endpoints for *discussion*, **not confirmed implemented routes**:

```text
POST   /companies                  Create a company and become Owner
GET    /companies/:companyId       Read company profile
PATCH  /companies/:companyId       Update company profile (authorized)
GET    /companies/:companyId/members
POST   /companies/:companyId/members     Add/invite member (policy TBD)
PATCH  /companies/:companyId/members/:memberId/role
DELETE /companies/:companyId/members/:memberId
```

Before implementing invitation or removal endpoints, confirm invitation acceptance, role-change authority, and last-Owner rules.

## 7. How Codex should collaborate with the developer

The developer is learning backend engineering deeply and wants to understand the code, not just receive an entire generated project.

**Working style:**

1. **Teach one concept at a time.** Explain *why* each layer or design rule exists before adding it.
2. Explain the **runtime request path and execution flow**. The developer knows C/C++, systems programming, Linux, networking, and has built a non-blocking HTTP server, so use these analogies where helpful.
3. When presenting code, explain nontrivial lines, TypeScript types, data flow, error paths, and what executes at startup versus request time.
4. Prefer small, reviewable steps and occasional exercises. When the developer wants to implement something, provide guidance and let them write the code rather than immediately doing everything for them.
5. **Inspect existing files before editing.** Reuse existing naming conventions, scripts, folder structure, and dependencies.
6. State explicitly which parts are **implemented**, **proposed**, or **not yet decided**.
7. Avoid inventing finished features or claiming tests passed without running them.
8. Do not add unnecessary libraries, microservices, auth shortcuts, or broad refactors without explaining why and getting agreement where design choices are unresolved.
9. Keep code secure: validate untrusted input; do not commit secrets; do not trust user-supplied role information; avoid exposing password hashes or credentials in responses/logs.
10. If asked for a complete solution or implementation, do it; otherwise, default to **guided learning + small increments**.

## 8. First task for Codex

> Read this README and inspect the actual repository. Tell me (1) which Company Management files and infrastructure already exist, (2) which project decisions are still unresolved, and (3) the smallest useful first step for creating the Company Management domain. **Do not generate a full service or change files until I ask.** Start by explaining the Company–CompanyMember relationship and how the Owner role should be assigned on company creation.

---

**Project name:** KhdimaLink (formerly HireFlow)  
**Current development focus:** Company Management in the Company & Jobs domain  
**Preferred collaboration:** Deep explanations, incremental implementation, architecture first, no assumption that planned features are already finished.
