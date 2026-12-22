#!/usr/bin/env bash
# Local Docker Compose only. Run with: bash setup-recruiters.sh
set -euo pipefail
cd -- "$(dirname -- "$0")"

# Use the database names and accounts already configured in Compose.
docker compose exec -T khdimalinkdb bash -se <<'SETUP'
ids=$(psql -XqAt -v ON_ERROR_STOP=1 -U "$IDENTITY_DB_USER" -d "$IDENTITY_DB" <<'SQL'
SELECT COALESCE(array_agg(id::uuid), '{}'::uuid[])
FROM "User"
WHERE role = 'RECRUITER' AND status = 'ACTIVE';
SQL
)

psql -Xq -v ON_ERROR_STOP=1 -U "$COMPANY_DB_USER" -d "$COMPANY_DB" -v ids="$ids" <<'SQL'
BEGIN;
-- Company names are not unique. Serialize concurrent runs of this script.
SELECT pg_advisory_xact_lock(hashtext('setup-recruiters:KhdimaLink Demo')) \gset

INSERT INTO "Company" (name)
SELECT 'KhdimaLink Demo'
WHERE NOT EXISTS (SELECT 1 FROM "Company" WHERE name = 'KhdimaLink Demo');

-- Fail rather than pick an arbitrary company if the name is ambiguous.
SELECT id AS company_id FROM "Company" WHERE name = 'KhdimaLink Demo' \gset

WITH recruiters AS (
    SELECT unnest(:'ids'::uuid[]) AS user_id
), added AS (
    INSERT INTO "CompanyMember" ("companyId", "identityUserId", role)
    SELECT :company_id, user_id, 'RECRUITER' FROM recruiters
    ON CONFLICT ("identityUserId") DO NOTHING
    RETURNING 1
)
SELECT 'KhdimaLink Demo' AS company,
       count(*) AS added,
       (SELECT count(*) FROM recruiters) - count(*) AS skipped
FROM added;
COMMIT;
SQL
SETUP
