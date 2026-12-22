*This project has been created as part of the 42 curriculum by wel-mjiy, oakhmouc, acben-ka, outourmi, yel-qori.*

# KhdimaLink

## Description

KhdimaLink is a recruitment platform where candidates and recruiting teams follow the same application from a published vacancy to a hiring decision. Candidates search for jobs, submit a CV and track their progress. Recruiters manage a company, publish jobs, review applications and schedule interviews.

Shortlisting opens a private conversation between the candidate and the assigned recruiter. Other recruiters in the company can review the application, but only the assigned recruiter can join the chat. Both participants can read an existing conversation after rejection.

[Instructions](#instructions) · [Team](#team-information) · [Project management](#project-management) · [Stack](#technical-stack) · [Database](#database-schema) · [Features](#features-list) · [Modules](#modules) · [Contributions](#individual-contributions) · [Resources](#resources)

## Instructions

### 1. Prepare the environment

Run the commands from the repository root. You need Git, a running Docker Engine or Docker Desktop with **Docker Compose v2**, Make and a current version of Chrome. The setup snippet uses Node.js 22 and a Bash-compatible shell. Docker installs the application dependencies and runs the builds.

If you already have a configured root `.env`, keep it and skip to step 2. For a fresh installation, the following command reads [`.env.example`](.env.example), fills in independent passwords and service tokens, and generates the Identity signing keys and 2FA encryption key. It refuses to overwrite an existing `.env`.

```sh
node <<'JS'
const fs = require('fs')
const crypto = require('crypto')
const pair = crypto.generateKeyPairSync('ed25519')
const settings = {
  JWT_PRIVATE_KEY_B64: pair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  JWT_PUBLIC_KEY_B64: pair.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
  TOTP_ENCRYPTION_KEY_B64: crypto.randomBytes(32).toString('base64'),
  GOOGLE_CLIENT_ID: 'local-password-only'
}
if (fs.existsSync('/var/run/docker.sock')) {
  settings.DOCKER_SOCKET_GID = fs.statSync('/var/run/docker.sock').gid
}
const config = fs.readFileSync('.env.example', 'utf8')
  .replace(/^([A-Z0-9_]+)=([^\r\n]*)/gm, (line, key) => {
    if (key in settings) return key + '=' + settings[key]
    if (/_(PASSWORD|TOKEN)$/.test(key)) return key + '=' + crypto.randomBytes(32).toString('hex')
    return line
  })
fs.writeFileSync('.env', config, { flag: 'wx', mode: 0o600 })
JS
```

Keep `.env` private and preserve it with your deployment. PostgreSQL creates the service accounts on its first start. Changing the passwords in the file later does not update existing database accounts.

### 2. Configure optional integrations

You can sign in with an email and password without provider credentials. Compose passes an empty Google client ID to Identity if the setting is blank, which fails [startup validation](micro-services/identity/src/config/env.ts). The setup command supplies a nonempty placeholder for local use.

| Integration | Settings in the root `.env` |
| --- | --- |
| Google | Register `https://localhost:8080` as the app origin. Set `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID` to the same real client ID and set `GOOGLE_CLIENT_SECRET` for Identity. |
| 42 | Set `FORTYTWO_CLIENT_ID` and `FORTYTWO_CLIENT_SECRET`. Register the exact callback in `FORTYTWO_REDIRECT_URI`, by default `https://localhost:8080/micro-services/identity/auth/42/callback`. |
| Membership changes | To send team departures to Hiring in the background, add `MEMBERSHIP_OUTBOX_ENABLED=true` and set `HIRING_MEMBERSHIP_EVENTS_TOKEN` to a new, distinct random token. Compose leaves this worker off by default. |

If you change `FRONTEND_PORT`, update `FRONTEND_URL`, `NOTIFICATION_CORS_ORIGIN` and the provider settings to match. Rebuild with `make up` after changing any `VITE_*` value.

### 3. Build and start

```sh
docker compose config --quiet
make up
make health
```

`make up` runs `docker compose up --build -d`. The [Compose stack](compose.yaml) starts 17 services. The backend containers apply Prisma migrations on startup. Allow time for the first build and check `make health` again while the databases and APIs initialize.

Open [KhdimaLink](https://localhost:8080) in Chrome. Nginx generates a self-signed certificate for localhost, so the browser may show a certificate warning on the first visit. The home page footer links to the [Privacy Policy](https://localhost:8080/privacy-policy) and [Terms of Service](https://localhost:8080/terms).

| Local tool | Address with the example ports | What to check |
| --- | --- | --- |
| Gatus | [Status page](http://localhost:13003) | All five backend health routes respond through Nginx. |
| Grafana | [Dashboards](http://localhost:13001) | Sign in as `admin` with `GRAFANA_ADMIN_PASSWORD` to inspect infrastructure, services and databases. |
| Prometheus | [Targets](http://localhost:19090/targets) | Check the HTTP probes and Telegraf metrics. |
| Adminer | [Database browser](http://localhost:18081) | Choose PostgreSQL and server `khdimalinkdb`. Use the corresponding database credentials. |

### 4. Try a complete application

Use two browser profiles or one normal window and one private window to keep the sessions separate.

1. Register a **recruiter**, create a company and publish a job. The creator becomes the first company owner.
2. Register a **candidate** in the second window. Find the job, attach a small PDF CV and apply. Check that the application appears under **My Applications** and the recruiter receives an alert.
3. As the recruiter, open the applicant's CV and shortlist the candidate. Send a message and reply from the candidate window. Reload to check that the conversation persists.
4. Schedule an interview, then change its time. Check the candidate's **Upcoming** tab and notifications.
5. Mark the interview complete and record a decision. Verify the result in the candidate window. If you choose rejection, the existing conversation becomes read-only.

For the walkthrough, use a PDF smaller than 1 MiB. Hiring accepts up to 5 MiB, but the [Nginx configuration](docker/nginx.conf) raises the upload limit only on `/api/cvs`. The [frontend](front-end/src/candidate/services/applicationService.ts) uses `/micro-services/hiring/api/cvs` by default, so larger uploads may receive HTTP 413 before reaching Hiring.

### Operations and recovery

| Command | Purpose |
| --- | --- |
| `make ps` | List the containers and their state. |
| `docker compose logs --tail=100 identity` | Diagnose a startup failure. Replace `identity` with the affected service. |
| `make restart SERVICE=hiring` | Restart an individual service. |
| `make backup` | Take PostgreSQL and Redis snapshots immediately. |
| `make restore-test` | Test the latest snapshots in isolated containers and volumes. |
| `make stop` | Stop the stack and retain its data. |

**Data loss warning.** The [Makefile](Makefile) runs `docker compose down -v` for `make down`. This deletes the project's named volumes, including database records and uploaded CVs. Use `make stop` for routine shutdown.

The backup workers run at startup and every 24 hours, with about seven days of retention. Back up the `hiring_uploads` volume separately. A database dump contains the CV metadata only. See the [disaster recovery guide](docker/backups/disaster-recovery.md) for restore tests, recovery and rollback.

## Team Information

All five members contributed to development. The Product Owner and Technical Lead responsibilities belong to the same person.

| 42 login | Role | Responsibilities |
| --- | --- | --- |
| `wel-mjiy` | Product Owner, Technical Lead / Architect, Developer | Set product priorities, validate the recruitment workflow, guide architecture and review critical changes across Company & Jobs, Hiring and Communication. |
| `oakhmouc` | Project Manager, Developer | Coordinate work and deadlines, track blockers and align service integrations. Develop Identity, Notification and recruitment APIs. |
| `acben-ka` | Developer | Build the home page, authentication, interviews, messaging, notifications and responsive shared UI. |
| `outourmi` | Developer | Manage deployment, routing, storage, monitoring and recovery. Connect interview screens to the APIs. |
| `yel-qori` | Developer | Build candidate and recruiter workspaces for jobs, applications, profiles, company onboarding and team management. |

## Project Management

We divided work by feature and service. For example, the interview workflow involved a scheduling API, two sets of screens, integration with Hiring and a notification for the candidate. The Product Owner defined the expected outcome, the Project Manager coordinated dependencies and the Technical Lead reviewed how the services exchanged data.

- **GitHub** held the shared repository. We developed on feature branches, reviewed pull requests and combined work on `merged-features`. The [event contracts](micro-services/notification/docs/events.md) gave producers and consumers a common reference.
- **WhatsApp and Discord** were our channels for team updates, planning discussions, meetings and resolving integration problems.
- **Docker Compose and Make** gave everyone the same startup and diagnostic commands. We could reproduce a problem on the combined stack and inspect the service responsible for it.

## Technical Stack

| Layer | Technology | Why we chose it |
| --- | --- | --- |
| Browser | React 19, TypeScript, Vite 8, Tailwind CSS 4 | Candidates and recruiters share forms, navigation and chat components. TypeScript describes API responses and Vite builds the static site. |
| Gateway | Nginx, HTTPS | A single origin serves the React application, forwards requests to the five APIs and handles Socket.IO upgrades. |
| Backend | Node.js 22, Express 5, TypeScript | Each service has its own routes and middleware. Shared language conventions make the JSON and event contracts easier to follow. |
| Identity | Argon2id, `jose`, Zod, `otpauth`, `qrcode.react` | Identity validates requests, hashes passwords and signs access tokens. Other services can verify tokens with a public key. Users can enroll an authenticator by scanning a QR code. |
| Persistence | PostgreSQL 17, Prisma 6 | Transactions keep decisions and history consistent. Unique constraints prevent duplicate applications and conversations. Prisma provides typed queries and versioned migrations. |
| Live updates | Socket.IO 4, RabbitMQ 4 | Socket.IO delivers updates to connected participants. RabbitMQ lets Notification process events independently of the request that created them. REST endpoints provide saved history after reconnects. |
| Operations | Docker Compose, Make, Redis 7.4, Adminer | Compose defines dependencies and storage. Redis uses append-only persistence. Adminer lets developers inspect local PostgreSQL databases. |
| Monitoring | Telegraf, Blackbox Exporter, Prometheus, Grafana, Gatus | Metrics and HTTP probes help distinguish a service outage from a problem with resource usage or monitoring itself. |

## Database Schema

One PostgreSQL server hosts [five service databases with separate accounts](docker/postgres/10-company-db.sh). Foreign keys apply within a database. Across services, an ID is a reference that the receiving service checks through an API or uses in an event.

```mermaid
erDiagram
    User ||--o| CandidateProfile : has
    User ||--o{ OAuthAccount : links
    User ||--o{ RefreshToken : holds
    Company ||--o{ CompanyMember : includes
    Company ||--o{ CompanyInvitation : sends
    Company ||--o{ Job : publishes
    Job ||..o{ Application : attracts
    CV ||--o{ Application : accompanies
    Application ||--o{ ApplicationStatusHistory : records
    Application ||--o{ ApplicationAssignmentHistory : tracks
    Application ||--o| Interview : schedules
    Application ||..o| Conversation : opens
    Conversation ||--o{ Message : contains
    User ||..o{ Notification : receives
```

Solid lines show local relations. Dotted lines show references across databases. The linked Prisma schemas contain all fields and indexes.

| Service | Key models and fields | Relationships and constraints |
| --- | --- | --- |
| [Identity](micro-services/identity/prisma/schema.prisma) | `User` has a UUID string `id`, unique `email` (String), `role` and `status` (enums). | Each user can have one `CandidateProfile` and many `OAuthAccount`, `RefreshToken`, `MfaChallenge` and `MfaRecoveryCode` records. Token hashes are strings and expiration times are DateTime values. |
| [Company & Jobs](micro-services/company-jobs/prisma/schema.prisma) | `Company.id` and `Job.id` are Int. Each job stores `companyId` (Int), `title` (String), `workMode` and `status` (enums). | A company has many jobs, invitations and members, plus an optional `CompanyLogo` with binary content. A unique `CompanyMember.identityUserId` (UUID) limits recruiters to one company. `MembershipDeparture` and `MembershipOutbox` record departures and delivery attempts. |
| [Hiring](micro-services/hiring/prisma/schema.prisma) | `CV` stores a unique `storageKey` (String) and `sizeBytes` (Int). `Application` stores `jobId`, `cvId` (Int), candidate and recruiter UUIDs, and a status enum. | A candidate can reuse a CV across jobs and apply once per job. Each application has status and assignment histories and at most one `Interview`, with `startsAt` (DateTime) and `timezone` (String). `EndedMembership` records received departures. `AssignmentBindingCutover` tracks the assignment migration. |
| [Communication](micro-services/communication/prisma/schema.prisma) | `Conversation.applicationId` (Int) is unique. Participant UUIDs and last-read message IDs identify each person's place in the conversation. | Each `Message` has a `conversationId` (Int), sender UUID, `text` (up to 2,000 characters) and `createdAt` (DateTime). |
| [Notification](micro-services/notification/prisma/schema.prisma) | `Notification` stores `userId` and `sourceEventId` (String), `type` (enum), `data` (JSON), `readAt` (nullable DateTime) and `superseded` (Boolean). | The pair of event ID and recipient ID is unique. A retry can deliver the same event without creating a second alert for that user. |

## Features List

| Feature | What users can do | Contributors |
| --- | --- | --- |
| Home and navigation | Guests choose between finding work and hiring. Signed-in users see role-specific links. The responsive layout includes legal, help and contact pages. | `acben-ka`, `outourmi` |
| Accounts and sessions | Register as a candidate or recruiter, sign in with a password, Google or 42, use Remember Me, refresh a session and sign out. Administrators can list accounts and change role or status through the API. | `oakhmouc`, `acben-ka`, `outourmi` |
| Two-factor authentication | Enroll with a QR code or manual key, confirm a six-digit code, complete a sign-in challenge and disable 2FA. The Identity API also supports single-use recovery codes. | `oakhmouc`, `acben-ka` |
| Candidate profile and CVs | Edit title, phone, location and summary. Upload and reuse up to five active PDF CVs. The Hiring API supports preview, download and deletion, retaining files referenced by existing applications. | `yel-qori`, `wel-mjiy`, `oakhmouc` |
| Company and team | Create or join a company, respond to invitations and view the team. Owners can update the profile, manage members and roles, replace the logo through the API or delete the company. | `wel-mjiy`, `yel-qori`, `acben-ka` |
| Job discovery | Search published jobs by keyword, location and work mode, browse pages and view job requirements and responsibilities. | `wel-mjiy`, `yel-qori` |
| Job management | Create and edit drafts, publish vacancies, close or reopen listings and delete drafts. Recruiters can filter their company's jobs. | `oakhmouc`, `yel-qori`, `wel-mjiy` |
| Applications | Submit a CV and optional note, check previous submissions and follow progress. Recruiters can filter applicants, view or download a CV, shortlist or reject, and manage assignments through the API. | `wel-mjiy`, `yel-qori`, `outourmi` |
| Interviews and decisions | Schedule or edit video and in-person meetings, check upcoming and completed interviews, mark a meeting complete and record acceptance or rejection. | `oakhmouc`, `acben-ka`, `outourmi` |
| Private messages | Exchange live messages, see unread indicators and recover saved messages after reconnecting. Hiring controls access using the assignment and application status. | `wel-mjiy`, `acben-ka` |
| Notifications | Recruiters receive new application alerts. Candidates receive interview schedules and changes. Both receive message alerts grouped by conversation and can mark notifications as read. | `oakhmouc`, `acben-ka`, `yel-qori` |
| Deployment and recovery | Start the stack, monitor service availability and resource use, inspect alerts, back up data and rehearse restoration. | `outourmi` |

## Modules

KhdimaLink's approved plan contains **13 modules worth up to 19 points**. Six major modules contribute 12 planned points. The notification and design system modules bring the base plan to 14. The five remaining minor modules make up the proposed bonus.

**Audit result.** Four modules meet the stated criteria in the reviewed code, four need a live demonstration, four have implementation gaps and monitoring is degraded. The audit does not establish an earned score.

| Module | Subject section | Planned points | Audit finding |
| --- | --- | ---: | --- |
| [Frontend and backend frameworks](#1-frontend-and-backend-frameworks) | IV.1 | 2 | Covered |
| [Real-time features and WebSockets](#2-real-time-features-and-websockets) | IV.1 | 2 | Unverified across clients |
| [Advanced permissions (RBAC)](#3-advanced-permissions) | IV.3 | 2 | Incomplete · user deletion |
| [Organization system](#4-organization-system) | IV.3 | 2 | Unverified membership lifecycle |
| [Backend as microservices](#5-backend-as-microservices) | IV.7 | 2 | Covered |
| [Monitoring with Prometheus and Grafana](#6-monitoring-with-prometheus-and-grafana) | IV.7 | 2 | Degraded · Telegraf down |
| [Notification system](#7-notification-system) | IV.1 | 1 | Incomplete · event coverage |
| [Custom design system](#8-custom-design-system) | IV.1 | 1 | Covered |
| [File upload and management](#9-file-upload-and-management) | IV.1 | 1 bonus | Incomplete · validation and deletion |
| [Advanced search](#10-advanced-search) | IV.1 | 1 bonus | Unverified · sorting exposed through API only |
| [ORM (Prisma)](#11-orm-with-prisma) | IV.1 | 1 bonus | Covered |
| [OAuth 2.0](#12-oauth-20) | IV.3 | 1 bonus | Unverified provider sign-in |
| [Two-factor authentication](#13-two-factor-authentication) | IV.3 | 1 bonus | Incomplete · account coverage |

### Audit scope

The reference is the supplied *ft_transcendence* subject (`b/trandandan.pdf`), chapters IV and VII. Only fully functional modules demonstrated at evaluation count. Bonus credit requires at least 14 validated points and is capped at 5. Health checks, the [Gatus status page](monitoring/status-page/config.yaml), automated backups and [recovery procedures](docker/backups/disaster-recovery.md) are additional features outside the approved calculation.

The review used source revision `ca59c5c`, team notes, Git history and read-only checks of the running local stack on 20 December 2026. Compose configuration validated. The HTTPS home page, JavaScript bundle, public jobs endpoint and five service health routes responded successfully. The audit did not rebuild the running images, create accounts, change data or run integration suites. Links to tests identify existing scenarios.

**Covered** means the stated technical criteria are visible in the implementation. **Unverified** means the code supports the workflow but a decisive demonstration is missing. **Incomplete** identifies a specific implementation gap. **Degraded** identifies an observed runtime failure. Contributors are credited for the parts supported by the team notes or commit history.

### Major modules

#### 1. Frontend and backend frameworks

**Covered.** React 19 renders the candidate and recruiter workspaces from a shared [entry point](front-end/src/main.tsx) and [application component](front-end/src/App.tsx). Express 5 runs the TypeScript APIs on Node.js 22. For example, the [Company & Jobs app](micro-services/company-jobs/src/app.ts) routes requests for published vacancies and recruiter actions. Both framework requirements are met in one combined module.

**Contributors** · `acben-ka` and `yel-qori` built React screens. `wel-mjiy` and `oakhmouc` developed Express services.

#### 2. Real-time features and WebSockets

**Unverified across clients.** [Communication](micro-services/communication/src/chat-socket.ts) saves messages and sends them only to eligible sockets in the application room. [Notification](micro-services/notification/src/realtime/socket.ts) targets each user's room. These Socket.IO 4 channels limit broadcasts to the intended participants. The [chat client](front-end/src/hooks/useChat.ts) handles disconnection, rejoins and merges history by message ID. The [notification client](front-end/src/hooks/useNotifications.ts) refreshes the feed on reconnect.

The code addresses live delivery, connection changes and targeted broadcasting. Demonstrate two simultaneous browser sessions, a disconnect and a missed message arriving exactly once after reconnect. The [socket tests](micro-services/communication/test/chat-socket.test.ts) cover delivery and access changes.

**Contributors** · `wel-mjiy` implemented chat delivery, `oakhmouc` implemented live alerts and `acben-ka` integrated both clients.

#### 3. Advanced permissions

**Incomplete.** [React route guards](front-end/src/components/site/ProtectedRoute.tsx) separate candidate and recruiter views. Express middleware and [company membership routes](micro-services/company-jobs/src/modules/memberships/membership-routes.ts) enforce company roles. The [Identity routes](micro-services/identity/src/modules/auth/auth.routes.ts) support registration, administrator account listing and [role or status updates](micro-services/identity/src/modules/auth/auth.schemas.ts).

The subject explicitly requires user deletion. Identity has no account deletion operation. Suspension preserves the account, and removing a company member only ends the membership.

**Contributors** · `oakhmouc` developed Identity permissions, `wel-mjiy` implemented company authorization, and `acben-ka` and `yel-qori` implemented role-specific navigation and screens.

#### 4. Organization system

**Unverified membership lifecycle.** Companies give recruiters a shared workspace. The Express and Prisma [company service](micro-services/company-jobs/src/modules/company/company.service.ts) creates, reads, edits and soft-deletes companies. Deletion cancels pending invitations and ends memberships. [Invitations](micro-services/company-jobs/src/modules/invitations/invitation-routes.ts) let recruiters join. Owners can change roles or remove members in the [team workspace](front-end/src/recruiter/pages/RecruiterCompanyWorkspace.tsx). Members can [create, view and update company jobs](micro-services/company-jobs/src/modules/jobs/job-routes.ts).

All listed operations have code paths. Demonstrate creation, invitation acceptance, a shared job edit, removal and company deletion with two recruiters. The [membership suite](micro-services/company-jobs/test/integration/memberships.test.ts) includes last-owner protection and deletion.

**Contributors** · `wel-mjiy` built company and team APIs, `yel-qori` built the workspace and `oakhmouc` built recruiter job operations.

#### 5. Backend as microservices

**Covered.** [Compose](compose.yaml) runs five separate Node.js services. Identity owns accounts, Company & Jobs owns employers and vacancies, Hiring owns applications and interviews, Communication owns conversations, and Notification owns alerts. Each has a [separate PostgreSQL database and login](docker/postgres/10-company-db.sh).

The services exchange data through explicit interfaces. For example, [Communication asks Hiring](micro-services/communication/src/clients/hiring-client.ts) over REST who can join a conversation. The [RabbitMQ consumer](micro-services/notification/src/events/consumer.ts) processes alerts asynchronously. All five health routes returned HTTP 200 with status `ok`. These checks establish availability only.

**Contributors** · `wel-mjiy` and `oakhmouc` built the services and interfaces. `outourmi` integrated their containers, routing and storage.

#### 6. Monitoring with Prometheus and Grafana

**Degraded.** [Prometheus](monitoring/prometheus/prometheus.yml) scrapes Blackbox Exporter and [Telegraf](monitoring/telegraf/telegraf.conf) every 15 seconds. Grafana provisions a [Prometheus data source](monitoring/grafana/datasources/prometheus.yml), [three dashboards](monitoring/grafana/dashboards-classic) and [four alert rules](monitoring/grafana/provisioning/alerting/alerting-rules.yml) for service failures, collector failure and missing database metrics. [Compose](compose.yaml) binds Grafana to loopback, sets an administrator password and disables public signup.

All five HTTP probes reported `probe_success=1`. Grafana's health endpoint returned HTTP 200 and anonymous navigation redirected to login. **Telegraf exited with code 1** after Docker denied access to `/var/run/docker.sock`. Prometheus reported the Telegraf target down. Current Docker, host, PostgreSQL and Redis measurements from that collector were unavailable. Dashboard contents after login and alert firing remain unverified.

**Contributor** · `outourmi` configured monitoring, dashboards and alerts.

### Minor modules in the base plan

#### 7. Notification system

**Incomplete.** The [RabbitMQ bindings](micro-services/notification/src/events/rabbitmq.ts) cover new applications, scheduled interviews, updated interviews and sent messages. [Notification routes](micro-services/notification/src/modules/notifications/notification-routes.ts) expose stored alerts, unread counts and read or clear actions. The [React client](front-end/src/hooks/useNotifications.ts) refreshes the feed through Socket.IO and REST.

The subject requires notifications for **all creation, update and deletion actions**. There are no deletion bindings. Job and company changes also lack coverage. The consumer explicitly unbinds application acceptance and rejection events.

**Contributors** · `oakhmouc` implemented the event pipeline and APIs, `acben-ka` built the notification menu and `yel-qori` added clearing.

#### 8. Custom design system

**Covered.** The [Tailwind CSS 4 theme](front-end/src/index.css) defines colors, spacing, type sizes and weights. [Plus Jakarta Sans and Material Symbols](front-end/index.html) provide typography and icons. The shared React controls keep forms, navigation and interview views consistent.

A source check found each of these twelve [UI components](front-end/src/components/ui) used in at least two other TSX files, exceeding the ten-component minimum. They are `BackLink`, `Button`, `FormField`, `GoogleAuthButton`, `HomeButton`, `Icon`, `InterviewCard`, `InterviewEmptyState`, `InterviewTabs`, `Logo`, `SectionEyebrow` and `SocialButton`.

**Contributors** · `acben-ka` built shared and responsive UI components. `yel-qori` used the design system in candidate and recruiter workspaces.

### Proposed bonus modules

#### 9. File upload and management

**Incomplete.** Candidates can reuse a PDF across applications. [Multer and the CV routes](micro-services/hiring/src/modules/cvs/cv-routes.ts) enforce a 5 MiB limit and require a candidate account. The [controller](micro-services/hiring/src/modules/cvs/cv-controller.ts) checks the PDF header. [File storage](micro-services/hiring/src/utils/file-storage.ts) uses generated names in the persistent upload volume. Recruiters can [preview and download](front-end/src/recruiter/pages/RecruiterApplicationDetails.tsx) an applicant's CV through authorized routes. The [company logo validator](micro-services/company-jobs/src/modules/company/company-logo.input.ts) supports PNG, JPEG and WebP images up to 2 MiB.

- **Client validation and progress.** The [profile](front-end/src/candidate/pages/CandidateProfile.tsx) checks PDF extension and size. The [application uploader](front-end/src/candidate/components/ui/CvUploader.tsx) checks only the extension. The [application form](front-end/src/candidate/pages/CandidateJobApply.tsx) displays an upload-in-progress message. The Nginx limit on the default frontend route can reject larger PDFs as described in the walkthrough.
- **Management.** The [CV service](micro-services/hiring/src/modules/cvs/cv-service.ts) deletes unused files and hides CVs still referenced by applications. The candidate UI has no delete control. Owners can [upload or replace a logo](micro-services/company-jobs/src/modules/company/company.routes.ts) through the API. No standalone logo deletion route or browser logo uploader was found.

**Contributors** · `wel-mjiy` built CV storage, recruiter access and logo handling. `oakhmouc` added CV management operations and limits. `yel-qori` built the candidate upload and recruiter review screens.

#### 10. Advanced search

**Unverified with populated results.** The [candidate search](front-end/src/candidate/services/jobsService.ts) filters vacancies by title, location and work mode. The Express [recruiter query validator](micro-services/company-jobs/src/modules/jobs/job-validation.ts) and [Prisma repository](micro-services/company-jobs/src/modules/jobs/job-repository.ts) combine title and status filters, sorting by ID, title or date, and pagination. This lets a recruiter narrow a large company job list and review it in a chosen order.

The API implements all three criteria. The [recruiter UI](front-end/src/recruiter/services/recruiterJobsService.ts) sends filters and pagination but offers no sort selection. Public page and work-mode requests succeeded with zero published jobs. To verify ordering, use a populated recruiter account and compare `sort=title&order=asc` with descending order across pages, as in the [integration test](micro-services/company-jobs/test/recruiter-jobs.integration.test.ts).

**Contributors** · `wel-mjiy` implemented public job filters, `oakhmouc` implemented recruiter queries and `yel-qori` built the search interfaces.

#### 11. ORM with Prisma

**Covered.** All five services use Prisma 6 with PostgreSQL 17. The [database schema](#database-schema) links to each service's models. The [jobs repository](micro-services/company-jobs/src/modules/jobs/job-repository.ts) reads filtered results with Prisma Client. The [application repository](micro-services/hiring/src/modules/applications/application-repository.ts) writes status changes and history in a transaction so the two records stay consistent. The five services contain 37 SQL migration files in total.

**Contributors** · `wel-mjiy` and `oakhmouc` developed models, migrations and queries. `outourmi` provisioned the databases.

#### 12. OAuth 2.0

**Unverified with live providers.** Remote sign-in lets users authenticate with an existing Google or 42 account. The [Google Identity Services button](front-end/src/components/ui/GoogleAuthButton.tsx) requests a code. [Identity exchanges it](micro-services/identity/src/modules/auth/google-code.ts) and [verifies the Google identity](micro-services/identity/src/modules/auth/auth.service.ts) with `jose`. The [42 controller](micro-services/identity/src/modules/auth/oauth.controller.ts) checks callback state and the [42 client](micro-services/identity/src/modules/auth/fortytwo.client.ts) exchanges the code and retrieves the profile.

Both authorization-code paths are present. The subject requires a functioning remote provider. A successful provider callback followed by an authenticated local session was not demonstrated. The [42 tests](micro-services/identity/test/auth-42-oauth.test.ts) substitute a provider client for test scenarios.

**Contributors** · `oakhmouc` built provider authentication, `acben-ka` connected the sign-in screens and `outourmi` integrated Google's code exchange and HTTPS routing.

#### 13. Two-factor authentication

**Incomplete across account types.** The [enrollment dialog](front-end/src/components/site/MfaEnrollmentDialog.tsx) supports QR and manual setup. The [Identity MFA service](micro-services/identity/src/modules/auth/mfa.service.ts) uses [OTPAuth](micro-services/identity/src/modules/auth/totp.ts) for timed codes and supports activation, login challenges, disablement and single-use recovery codes. Password and Google sign-in use the shared challenge decision.

- **Account coverage.** [Enrollment](micro-services/identity/src/modules/auth/auth.service.ts) requires a password or a linked Google identity. A 42-only account lacks either proof. The [42 sign-in service](micro-services/identity/src/modules/auth/oauth.service.ts) issues a session directly without the shared MFA decision.
- **Recovery in the browser.** The [frontend MFA service](front-end/src/services/mfa.ts) retains only the enabled flag from activation, so users do not see the recovery codes. The [challenge form](front-end/src/components/site/MfaChallengeForm.tsx) accepts six digits only. The subject asks for complete 2FA and does not separately specify a recovery-code interface.

**Contributors** · `oakhmouc` implemented Identity's MFA flows. `acben-ka` built the QR, settings and challenge screens.

## Individual Contributions

### wel-mjiy — Product Owner and Technical Lead

Defined the recruitment workflow and built the company, membership, job discovery, application and private chat backends. Implemented CV ownership checks, application status history, recruiter assignment and [Socket.IO authorization](micro-services/communication/src/chat-socket.ts).

Two recruiters can open the same application before either makes a decision. Hiring uses a conditional update and saves the assignment, status and history together. The first shortlist succeeds and a competing stale update receives `409 Conflict`. Communication checks the current assignment before allowing a message.

### oakhmouc — Project Manager and Developer

Coordinated service integration and developed [Identity](micro-services/identity/src/modules/auth) and [Notification](micro-services/notification/src/events). Implemented password and provider sign-in, rotating sessions, 2FA, candidate profiles, recruiter job management, interview APIs and CV management operations.

RabbitMQ can deliver the same event again after a processing failure. The consumer validates the event, retries temporary failures and uses the event and recipient IDs to prevent duplicate notifications. It pushes newly stored alerts to the recipient's socket room.

### acben-ka — Developer

Built the role-aware home page, sign-up and sign-in forms, session handling, 2FA dialogs, candidate and recruiter interview views, chat and notification menu. Adapted the shared navigation and messaging layout for mobile screens.

A connection loss can leave a gap in the message list. The [chat hook](front-end/src/hooks/useChat.ts) rejoins the conversation, fetches saved messages and merges them by ID so live and recovered messages appear only once.

### outourmi — Developer

Integrated the application and infrastructure in [Compose](compose.yaml), configured [Nginx](docker/nginx.conf) and local TLS, provisioned PostgreSQL accounts and volumes, and connected the interview screens to backend APIs. Added monitoring, alerts, backups and recovery tests.

A running database container can still be initializing. Compose checks dependency health before starting dependent services. The shared Make targets, HTTP probes and dashboards help distinguish startup delays from an unavailable API.

### yel-qori — Developer

Built the [candidate](front-end/src/candidate/pages) and [recruiter](front-end/src/recruiter/pages) workspaces for jobs, applications, CV uploads, profiles, invitations and team management. Connected the screens to authenticated APIs and added an application precheck.

A newly registered recruiter may have no company yet. The frontend checks membership and sends that recruiter to company creation or invitation acceptance before opening the recruiting tools.

## Resources

- [React Quick Start](https://react.dev/learn) and [Tailwind CSS](https://tailwindcss.com/docs) cover components, shared state and styling.
- [Express routing](https://expressjs.com/en/guide/routing/) and [Prisma relations](https://www.prisma.io/docs/orm/prisma-schema/data-model/relations) explain the API and data model patterns used by the services.
- [PostgreSQL transactions](https://www.postgresql.org/docs/17/tutorial-transactions.html) explain how related writes can succeed or roll back together.
- [Socket.IO rooms](https://socket.io/docs/v4/rooms/) and [RabbitMQ topics](https://www.rabbitmq.com/tutorials/tutorial-five-javascript) describe the two message delivery mechanisms.
- [Docker Compose](https://docs.docker.com/compose/) covers running a multi-container application. The repository also includes an [interview QA walkthrough](micro-services/hiring/docs/interviews-manual-qa.md) and a [recovery guide](docker/backups/disaster-recovery.md).

### AI use

used AI assistance to inspect frontend requests, troubleshoot API integration and implement the navigation check for recruiters without a company. AI also helped consolidate the team’s contribution notes, check setup instructions, review the 13 planned modules against the subject and source code, and summarize read-only checks of the running services.
