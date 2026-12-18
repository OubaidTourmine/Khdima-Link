#!/usr/bin/env bash
# Run from the repository root before the first normal startup after upgrading.
set -euo pipefail
umask 077
compose=(docker compose -f compose.yaml -f docker/postgres/legacy-notification.yaml)
legacy() {
    "${compose[@]}" exec -T notification-db "$@"
}
target() {
    docker compose exec -T khdimalinkdb sh -ec '
        exec psql -X -v ON_ERROR_STOP=1 -U "$NOTIFICATION_DB_USER" -d "$NOTIFICATION_DB" "$@"
    ' sh "$@"
}

# The external volume check fails before stopping the application if it is missing.
"${compose[@]}" up -d --wait notification-db
"${compose[@]}" stop notification
dump=$(mktemp "${TMPDIR:-/tmp}/notification.XXXXXXXX")
trap 'rm -f "$dump"' EXIT
count_sql='SELECT count(*) FROM public."Notification"'
before=$(legacy psql -XAt -U notification -d notification -c "$count_sql")
legacy pg_dump -U notification -d notification --no-owner --no-privileges > "$dump"

"${compose[@]}" up -d --wait khdimalinkdb
docker compose exec -T khdimalinkdb bash /docker-entrypoint-initdb.d/10-company-db.sh --notification-only
if [[ $(target -Atc "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'") != 0 ]]; then
    echo "Destination already contains tables. Stopped without overwriting data." >&2
    exit 1
fi
# Restore the schema, notification rows and Prisma migration history atomically.
target --single-transaction -f - < "$dump"
after=$(target -Atc "$count_sql")
if [[ "$before" != "$after" ]]; then
    echo "Notification counts differ. Both databases are retained for inspection." >&2
    exit 1
fi
echo "Verified $after notifications on khdimalinkdb."
"${compose[@]}" stop notification-db
"${compose[@]}" rm -f notification-db
docker compose up -d --wait notification
