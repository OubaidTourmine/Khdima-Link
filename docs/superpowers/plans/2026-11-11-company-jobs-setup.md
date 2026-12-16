# Company & Jobs technical setup

The user's explicit setup specification is the scope and authorization. Work on
the existing `feature/company-management` branch. Preserve README.md, AGENTS.md,
other services, and Nginx routing. Do not commit or push.

## Design

- Express 5, strict TypeScript with NodeNext ESM, npm lockfile and dev/build/start scripts.
- Preserve health, status, HTML and CSS behavior. Route the existing status endpoint
  through company routes/controller/service. Leave the repository empty of business
  queries; do not fabricate entities, memberships, identity, or authorization.
- Configure Prisma 7 with PostgreSQL, explicit generated-client output and no models.
- Add a dedicated PostgreSQL service and volume to Compose. Supply credentials via
  ignored local environment files; commit examples only. Keep builds credential-free.
- Verify compilation, preserved HTTP contracts, unavailable business endpoints,
  schema validation, database connectivity, Docker configuration and image startup.

## Tasks

- [ ] Add package manifest, lockfile, TypeScript configuration and focused HTTP tests.
- [ ] Implement minimal company layers, app/server split, and Prisma configuration.
- [ ] Update Dockerfile, Compose database setup, ignore rules and environment examples.
- [ ] Run checks and document commands, dependencies, file inventory and remaining work.

## Progress

Inspection confirmed the original HTTP starter and no existing database configuration.
README.md is modified and AGENTS.md untracked before this task; preserve both.
