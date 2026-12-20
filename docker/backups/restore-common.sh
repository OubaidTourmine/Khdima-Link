# Shared by the PostgreSQL and Redis recovery scripts.
set -euo pipefail

backup=${1:-}
mode=${2:---test}
if [[ $# -gt 2 || ( "$mode" != --test && "$mode" != --stage ) ]]; then
  echo "Usage: $0 [backup-file] [--test|--stage]" >&2
  exit 2
fi
if [[ -z "$backup" && "$mode" == --test ]]; then
  # UTC filenames sort chronologically. Never silently skip a broken newest file.
  for file in backups/"$store"/"$store"-*."$extension"; do
    [[ -f "$file" ]] && backup=$file
  done
fi
if [[ ! -f "$backup" || ! -s "$backup" ]]; then
  echo "Missing or empty $store backup: ${backup:-backups/$store/}. Supply a trusted snapshot." >&2
  exit 1
fi
echo "Restoring $backup into an isolated $store volume"

container=
volume=
cleanup() {
  if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null || true; fi
  if [[ -n "$volume" ]]; then docker volume rm "$volume" >/dev/null || true; fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM
volume=$(docker volume create)

wait_until() {
  for attempt in {1..60}; do
    if "$@" >/dev/null 2>&1; then return 0; fi
    if [[ $(docker inspect -f '{{.State.Running}}' "$container") != true ]]; then break; fi
    sleep 1
  done
  echo "$store recovery failed while waiting for $1" >&2
  return 1
}

finish_restore() {
  docker stop -t 60 "$container" >/dev/null
  [[ $(docker inspect -f '{{.State.ExitCode}}' "$container") == 0 ]]
  docker rm "$container" >/dev/null
  container=
  if [[ "$mode" == --stage ]]; then
    echo "Verified $store volume for recovery: $volume"
    volume=
  else
    echo "PASS: isolated $store restore"
  fi
}
