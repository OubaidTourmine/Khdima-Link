#!/usr/bin/env bash
store=redis
extension=rdb
source "$(dirname "$0")/restore-common.sh" "$@"

# Load RDB before enabling AOF, otherwise Redis can start with an empty dataset.
docker run --rm -i --network none -v "$volume:/data" redis:7.4-alpine \
  sh -ec 'cat > /data/dump.rdb && redis-check-rdb /data/dump.rdb' < "$backup"
start_redis() {
  container=$(docker run -d --network none -v "$volume:/data" redis:7.4-alpine \
    redis-server --appendonly "$1")
  wait_until ready
}
redis() { docker exec "$container" redis-cli -e --raw "$@"; }
ready() { [[ $(redis PING) == PONG ]]; }
aof_ready() {
  local info
  info=$(redis INFO persistence)
  [[ "$info" == *aof_enabled:1* && "$info" == *aof_rewrite_in_progress:0* &&
     "$info" == *aof_rewrite_scheduled:0* && "$info" == *aof_last_bgrewrite_status:ok* ]]
}
# Expiring keys may legitimately vanish during a restart.
persistent_counts() {
  redis INFO keyspace | awk -F '[:,=]' '/^db[0-9]+:/ && $3 > $5 {print $1, $3-$5}'
}
start_redis no
before=$(persistent_counts)
redis CONFIG SET appendonly yes
wait_until aof_ready
docker stop -t 60 "$container" >/dev/null
docker rm "$container" >/dev/null
container=
start_redis yes
wait_until aof_ready
redis INFO keyspace
after=$(persistent_counts)
if [[ "$before" != "$after" ]]; then
  echo "Persistent key counts changed after Redis restarted with AOF" >&2
  exit 1
fi
finish_restore
