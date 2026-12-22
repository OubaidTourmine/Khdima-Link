# Identity Auth Service

This directory contains the HireFlow identity service. It is an Express and TypeScript API that registers users, checks passwords, issues signed access tokens, rotates refresh tokens, and returns the current user for authenticated requests. PostgreSQL stores user and refresh-token records through Prisma.

## How a request moves through the service

`src/server.ts` imports the Express app and validated environment configuration, then listens on `PORT` (default `3001`). `src/app.ts` configures the app in this order:

1. `requestLogger` records the method, URL, response status, and duration after each response.
2. `express.json()` parses JSON request bodies.
3. `cookieParser()` makes cookies available on `req.cookies`.
4. `/health` returns `{ "status": "ok" }`.
5. `/auth` is handled by the auth router.
6. Unknown paths return a JSON 404; `errorHandler` converts errors into JSON responses.

The auth router in `src/modules/auth/auth.routes.ts` connects each endpoint to validation, authentication middleware where needed, and its controller. Controllers in `auth.controller.ts` translate HTTP requests and responses; `auth.service.ts` contains database and authentication rules. This keeps HTTP details separate from the core auth operations.

Express 5 forwards rejected promises from async route handlers to the error handler. `HttpError` is used for expected client errors. Malformed JSON returns 400, and unexpected errors are logged on the server and returned as a generic 500 response.

## HTTP endpoints

All routes below are relative to `/auth`. JSON request bodies should use `Content-Type: application/json`.

### `POST /auth/register`

Creates a password-based user. `firstName` and `lastName` are required and trimmed (1–100 characters each). The email is trimmed and lowercased; passwords must be 12–128 characters. Registration accepts `CANDIDATE` or `RECRUITER`; clients cannot register as `ADMIN`. Both roles use the same fields and validation.

```json
{
  "firstName": "Ada",
  "lastName": "Lovelace",
  "email": "person@example.com",
  "password": "a-long-example-password",
  "role": "CANDIDATE"
}
```

Returns 201 with `{ "user": { "id", "firstName", "lastName", "email", "role" } }`. Registration does not sign the user in; call `/auth/login` afterward. A duplicate email returns 409. Unknown request fields are silently stripped.

Recruiter request:

```json
{
  "firstName": "Grace",
  "lastName": "Hopper",
  "email": "grace@acme.example",
  "password": "a-long-example-password",
  "role": "RECRUITER"
}
```

Candidate and recruiter registration use the same request fields. The server stores the role supplied in the validated `role` field.

### `POST /auth/login`

Accepts `{ "email", "password" }`. On success without two-factor authentication, returns `{ "accessToken", "user" }` and sets an HTTP-only `refresh_token` cookie. If two-factor authentication is enabled, returns 202 with `{ "mfaRequired": true, "challengeToken" }`; finish sign-in through `POST /auth/mfa/challenge`. Invalid credentials and suspended accounts both return 401. The service also runs a dummy Argon2 verification when an email is missing or OAuth-only, to reduce timing differences that could reveal account existence.

### `POST /auth/google`

Exchanges a Google ID token for a HireFlow session. The backend verifies the token signature against Google's rotating public keys, then checks its issuer, audience, and verified email. For new accounts, it saves `given_name` and `family_name` from the verified token as the user's first and last name; the token must include both. Configure `GOOGLE_CLIENT_ID` with the OAuth 2.0 client ID used by the client application.

```json
{
  "idToken": "<Google ID token>",
  "role": "CANDIDATE"
}
```

`role` is required only when creating a new HireFlow account; existing linked accounts keep their current role. If the Google identity is not linked and its email already belongs to a HireFlow account, the endpoint returns 409. The user must sign in to that existing account and link Google explicitly through `POST /auth/google/link`. On successful sign-in, response behavior matches `/auth/login`, including the MFA challenge when enabled. An unconfigured endpoint returns 503, invalid or unverified Google credentials return 401, and a new account without a role returns 400.

### `POST /auth/google/link`

Requires an existing HireFlow bearer token and accepts `{ "idToken": "<Google ID token>" }`. The service verifies the Google token and links that Google identity to the currently authenticated user. It rejects a Google identity already linked to another HireFlow user, and rejects an email that belongs to another HireFlow account. Linking the same identity again to the same account is safe and returns the current user.

### `POST /auth/refresh`

Reads the `refresh_token` cookie, rotates the refresh token, and returns a new `{ "accessToken", "user" }` response while setting the replacement cookie. Missing, expired, revoked, or replayed tokens return 401. The cookie is scoped to `/auth`, uses `SameSite=Strict`, and is marked `Secure` in production.

### `POST /auth/logout`

Revokes the refresh token from the cookie when present, clears that cookie, and returns 204. The endpoint is idempotent from the client’s perspective: it also returns 204 if no cookie was sent.

### Local curl cookie jar

Run these commands from the Identity service root. The jar stays under `.tmp/cookies/`, which is gitignored:

```bash
mkdir -p .tmp/cookies
curl -i -c .tmp/cookies/auth.txt -b .tmp/cookies/auth.txt -H 'Content-Type: application/json' -d '{"email":"person@example.com","password":"<password>"}' http://localhost:3001/auth/login
curl -i -c .tmp/cookies/auth.txt -b .tmp/cookies/auth.txt -X POST http://localhost:3001/auth/refresh
```

### `GET /auth/me`

Requires `Authorization: Bearer <access-token>`. Returns `{ "user": { "id", "firstName", "lastName", "email", "role" } }`. Missing or invalid tokens return 401; a token whose user no longer exists returns 404.

### Admin user management

Both admin endpoints require a valid bearer token belonging to an active `ADMIN` user. `GET /auth/admin/users?limit=50&offset=0` returns a page of user records and the total count. `PATCH /auth/admin/users/:id` accepts either or both of `{ "role": "CANDIDATE" | "RECRUITER" | "ADMIN", "status": "ACTIVE" | "SUSPENDED" }`. Invalid changes return 400, unknown users return 404, and the service prevents removing or suspending the last active administrator. Suspending a user revokes their refresh tokens, and access checks also reject suspended users immediately.

### Two-factor authentication (TOTP)

Set `TOTP_ENCRYPTION_KEY_B64` to a private base64-encoded 32-byte key before using MFA. Generate one with `openssl rand -base64 32`; keep it in the ignored environment file or secret manager and back it up securely. Losing or changing this key makes enrolled TOTP secrets unreadable. Apply the database migration with `npm run db:deploy`.

- `GET /auth/mfa` returns whether MFA is enabled and how many recovery codes remain.
- `POST /auth/mfa/enroll` requires a bearer token and fresh proof of the current password (`{ "password": "..." }`) or a Google ID token for a linked Google identity (`{ "googleIdToken": "..." }`). It returns an `otpauth://` URI and setup secret. The frontend can render that URI as a QR code; the backend does not need a paid QR or MFA service.
- `POST /auth/mfa/enable` accepts `{ "code": "123456" }`. It verifies the setup, enables MFA, revokes existing refresh tokens, and returns ten recovery codes once. Existing access tokens minted before MFA was enabled are rejected; sign in again with the second factor. Save recovery codes securely.
- When MFA is enabled, password and Google login return 202 with a short-lived, one-use challenge token instead of issuing a session. `POST /auth/mfa/challenge` accepts `{ "challengeToken", "code" }`, where `code` is a current authenticator code or an unused recovery code. A successful response issues the access token and refresh cookie.
- `POST /auth/mfa/disable` and `POST /auth/mfa/recovery-codes/regenerate` require a bearer token plus a current TOTP or unused recovery code. Disabling removes the encrypted secret and invalidates all recovery codes. Regeneration invalidates old codes and returns a fresh set once.

Authenticator codes are six digits and accepted in a one-step clock-drift window. Each accepted TOTP step can be used only once. TOTP secrets are encrypted with AES-256-GCM at rest; recovery codes and challenge tokens are stored only as hashes.

Rate limiting is the API Gateway's responsibility.

To bootstrap the first administrator, first register that account normally, then use a trusted database administrator connection to promote its exact email once:

```sql
UPDATE "User" SET "role" = 'ADMIN' WHERE "email" = 'admin@example.com';
```

Run this only through a trusted database session; there is intentionally no public admin self-promotion endpoint. After bootstrap, use the authenticated admin endpoint to manage roles and account status.

### `GET /health`

Returns `{ "status": "ok" }`. This is a process health check only; it does not query PostgreSQL, so a healthy response does not prove the database is reachable.

## Authentication and session internals

### Passwords

`src/modules/auth/password.ts` hashes passwords using Argon2id. The database stores only the resulting `passwordHash`, never the submitted password. Password verification uses Argon2’s encoded hash parameters.

### Access tokens

`src/modules/auth/tokens.ts` creates EdDSA-signed JWTs with the user ID as `sub`, the user role as `role`, an issuer of `hireflow-identity`, a unique `jti`, and the configured expiration. Verification allows only EdDSA and checks the issuer. The private key signs tokens; the public key verifies them.

`requireAuth` reads the bearer token, verifies it, and checks the current user status in the database. `requireRole` adds role checks for protected routes; admin user-management routes use it to restrict access to active administrators.

### Refresh tokens

Refresh tokens are 32 cryptographically random bytes encoded as base64url. The raw value is sent only in the HTTP-only cookie; the database stores its SHA-256 hash. On refresh, the service marks the presented token revoked and creates a replacement in the same token family. The update is conditional on the token still being unrevoked, so only one simultaneous refresh can claim it. Reuse of an already revoked token revokes the remaining active tokens in that family, limiting the value of a stolen token.

## Database

`prisma/schema.prisma` describes a PostgreSQL database with five models:

- **User**: unique email, optional password hash, role, active/suspended status, optional email verification time, and timestamps.
- **OAuthAccount**: provider identity linked to a user, unique by provider and provider user ID. Google sign-in uses this relation.
- **RefreshToken**: hashed token, family ID, expiry and revocation timestamps, and a relation to its user.
- **MfaRecoveryCode**: one-way hashes of single-use recovery codes.
- **MfaChallenge**: one-way hashes of short-lived, single-use login challenge tokens.

The user record stores the encrypted TOTP secret, pending enrollment secret, enable time, and last accepted TOTP step. Deleting a user cascades to OAuth accounts, refresh tokens, recovery codes, and MFA challenges.

The initial SQL migration is `prisma/migrations/20261008000000_init/migration.sql`; `migration_lock.toml` declares PostgreSQL as the provider. `src/db/prisma.ts` creates the shared Prisma client used by auth services.

For local development, start a PostgreSQL database and set `DATABASE_URL` in this directory’s `.env`. Apply pending migrations before starting the API:

```bash
npm run db:deploy
```

## Configuration

`src/config/env.ts` validates configuration at startup using Zod. Required variables are:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection URL, including database name and credentials |
| `JWT_PRIVATE_KEY_B64` | Base64-encoded PKCS#8 Ed25519 private key used to sign access tokens |
| `JWT_PUBLIC_KEY_B64` | Base64-encoded SPKI Ed25519 public key used to verify access tokens |

Optional values and defaults:

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` | Controls production cookie security; accepted values are `development`, `production`, and `test` |
| `PORT` | `3001` | HTTP listening port |
| `ACCESS_TOKEN_TTL` | `15m` | JWT access-token lifetime, in the format accepted by `jose` |
| `REFRESH_TOKEN_TTL_DAYS` | `7` | Refresh-token database expiry and cookie lifetime |
| `GOOGLE_CLIENT_ID` | unset | Google OAuth 2.0 client ID used to validate ID tokens; required to enable Google sign-in |
| `TOTP_ENCRYPTION_KEY_B64` | unset | Base64 encoding of a private 32-byte AES-256-GCM key; required to enable TOTP MFA |
| `IDENTITY_DISPLAY_NAMES_TOKEN` | unset | Service bearer token shared with Communication for participant names |
| `IDENTITY_RECRUITER_LOOKUP_TOKEN` | unset | Service bearer token shared with Company & Jobs for recruiter eligibility |

### Internal team member lookup

`POST /internal/recruiters/team-members` accepts a JSON object with `userIds`, an array of 1–1,000 Identity UUIDs. It requires the Company & Jobs service credential in `Authorization: Bearer <token>` using `IDENTITY_RECRUITER_LOOKUP_TOKEN`. The response is `200 {"users":[{"id":"cb926f91-66d6-4dff-9cc1-6ada4a5d8c3a","firstName":"Sara","lastName":"Amrani","email":"sara@company.com"}]}`. Unknown IDs are omitted. Company & Jobs verifies company ownership and selects the member IDs before it calls this endpoint. Responses use `Cache-Control: no-store`.

Keep `IDENTITY_RECRUITER_LOOKUP_TOKEN` distinct from `IDENTITY_DISPLAY_NAMES_TOKEN`. The chat lookup at `POST /internal/users/display-names` continues to return IDs and names.

### Docker Compose

From the repository root, supply `IDENTITY_DATABASE_URL`, `JWT_PRIVATE_KEY_B64`, and `JWT_PUBLIC_KEY_B64` through the shell or an untracked Compose environment file. `IDENTITY_DATABASE_URL` must point to a PostgreSQL database reachable from the container. Use the database's network hostname instead of `localhost`. Compose uses externally provisioned databases. The JWT private key is passed only to Identity.

For chat, also supply `COMMUNICATION_DATABASE_URL`, `HIRING_DATABASE_URL`, and `COMPANY_JOBS_DATABASE_URL` for the respective services, plus `IDENTITY_DISPLAY_NAMES_TOKEN`, `HIRING_INTERNAL_TOKEN`, and `COMPANY_JOBS_INTERNAL_TOKEN`. Set `IDENTITY_RECRUITER_LOOKUP_TOKEN` to enable recruiter eligibility checks from Company & Jobs. Compose injects each shared token into the services that use it and connects Communication to the Identity API at `http://identity:3000`. Set `IDENTITY_NODE_ENV=production` when deploying with HTTPS to enable secure refresh cookies.

Apply the Identity migrations and start the container after making the database reachable:

```sh
docker compose build identity
docker compose run --rm --no-deps identity npm run db:deploy
docker compose up -d --wait identity
```

Compose probes `GET /health` inside the container. Registration, login, and `GET /auth/me` exercise the database and JWT configuration. With the frontend proxy running, the Identity health endpoint is also available at `/micro-services/identity/health`.

### Local environment

For local development, `npm run dev` loads `.env`. `npm start` also loads `.env` if it exists, while allowing production environments to supply variables directly. Do not commit `.env` or share the private JWT key. Generate a key pair with:

```bash
npx tsx scripts/generate-keys.ts
```

The script writes both keys to `.env` and prints the public key so it can be configured in token-verifying services. It refuses to overwrite an existing private key unless run with `--force`.

## Running and building

Install dependencies, configure `.env`, and prepare the database before using endpoints that access users or sessions:

```bash
npm install
npm run db:deploy
npm run dev
```

The available package scripts are:

- `npm run dev`: run the service with `tsx` watch mode and `.env` loading.
- `npm run build`: generate the Prisma client, then compile TypeScript from `src` into `dist`.
- `npm start`: run the compiled `dist/server.js`.
- `npm run db:deploy`: apply Prisma migrations to the configured database.

The `Dockerfile` uses Node 22, installs locked dependencies, builds the Prisma client and TypeScript sources, and starts `dist/server.js`. The image includes Prisma migrations and the CLI for `npm run db:deploy`. Local development defaults to port 3001, and Compose uses port 3000.

## File map

```text
src/
  app.ts                         Express middleware and route registration
  server.ts                      HTTP server entry point
  config/env.ts                  Environment parsing and validation
  db/prisma.ts                   Shared Prisma client
  middleware/
    errorHandler.ts              HTTP error conversion
    requireAuth.ts               Bearer token verification
    requestLogger.ts             Request/response logging
    validate.ts                  Zod request-body validation
  modules/auth/
    auth.routes.ts               Auth endpoint declarations
    auth.controller.ts           HTTP handlers and refresh cookie handling
    auth.service.ts              Registration, login, session, and user operations
    auth.schemas.ts              Request validation schemas and input types
    password.ts                  Argon2id helpers
    tokens.ts                    JWT and opaque refresh-token helpers
prisma/
  schema.prisma                  Prisma models and PostgreSQL configuration
  migrations/                    Versioned database SQL migrations
scripts/
  generate-keys.ts               EdDSA key-pair generation for local setup
```
