#!/bin/sh
set -eu

if [ "$#" -eq 0 ]; then
    set -- telegraf
elif [ "${1#-}" != "$1" ]; then
    set -- telegraf "$@"
fi

SOCK="/var/run/docker.sock"
CONF="/etc/telegraf/telegraf.conf"

if [ "$(id -u)" -eq 0 ] && command -v setpriv >/dev/null 2>&1; then
    uid=$(id -u telegraf 2>/dev/null || echo 999)
    gid=$(id -g telegraf 2>/dev/null || echo 999)
    if [ -S "$SOCK" ]; then
        sock_gid=$(stat -c '%g' "$SOCK" 2>/dev/null || true)
        if [ -n "$sock_gid" ] && setpriv --reuid="$uid" --regid="$gid" --groups="$sock_gid" -- test -r "$SOCK" -a -w "$SOCK" -a -r "$CONF" 2>/dev/null; then
            exec setpriv --reuid="$uid" --regid="$gid" --groups="$sock_gid" -- "$@"
        fi
        if setpriv --reuid="$uid" --regid="$gid" --clear-groups -- test -r "$SOCK" -a -w "$SOCK" -a -r "$CONF" 2>/dev/null; then
            exec setpriv --reuid="$uid" --regid="$gid" --clear-groups -- "$@"
        fi
    elif setpriv --reuid="$uid" --regid="$gid" --clear-groups -- test -r "$CONF" 2>/dev/null; then
        exec setpriv --reuid="$uid" --regid="$gid" --clear-groups -- "$@"
    fi
fi

exec "$@"
