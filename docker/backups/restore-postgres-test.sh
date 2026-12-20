#!/usr/bin/env bash
store=postgres
extension=sql.gz
source "$(dirname "$0")/restore-common.sh" "$@"

gzip -t < "$backup"
password=$(openssl rand -hex 32)
container=$(docker run -d --network none -v "$volume:/var/lib/postgresql/data" \
  -e POSTGRES_PASSWORD="$password" postgres:17-alpine)

# The temporary init server only listens on a Unix socket.
wait_until docker exec "$container" pg_isready -h 127.0.0.1 -U postgres
sql() {
  docker exec -i "$container" psql -X -v ON_ERROR_STOP=1 -U postgres "$@"
}

# The fresh cluster already owns the postgres role. Reissue the monitoring
# grant as the restore administrator when the dump names the original grantor.
gzip -dc < "$backup" | LC_ALL=C sed -E '1,/^-- Databases$/ {
  /^CREATE ROLE postgres;$/d
  /^GRANT pg_read_all_stats TO telegraf_monitor /s/ GRANTED BY [^;]+;/;/
}' \
  | sql -d postgres >/dev/null

sql -d "${POSTGRES_DB:-hireflow}" -Atc \
  "SELECT pg_has_role('telegraf_monitor','pg_read_all_stats','MEMBER')" | grep -qx t

check_table() {
  local count
  count=$(sql -d "$1" -Atc "SELECT count(*) FROM public.\"$2\";")
  echo "$1.$2: $count rows"
}
check_table "${COMMUNICATION_DB:-khdimalink_communication}" Message
check_table "${COMPANY_DB:-khdimalink_company_jobs}" Job
check_table "${IDENTITY_DB:-khdima_identity_db}" User
check_table "${HIRING_DB:-khdima_hiring_db}" Application
check_table "${NOTIFICATION_DB:-khdimalink_notification}" Notification
finish_restore
