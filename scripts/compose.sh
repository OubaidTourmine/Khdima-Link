#!/bin/sh
set -eu

if [ -z "${DOCKER_SOCK:-}" ] && [ "$(uname -s)" = "Linux" ]; then
  host="${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}' 2>/dev/null | head -n 1 || true)}"
  sock="${host#unix://}"
  if [ "$sock" != "$host" ] && [ -S "$sock" ]; then
    case "$sock" in */.docker/desktop/*) ;; *) export DOCKER_SOCK="$sock" ;; esac
  elif [ ! -S /var/run/docker.sock ] && [ -S "${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/docker.sock" ]; then
    export DOCKER_SOCK="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/docker.sock"
  fi
fi

exec docker compose "$@"
