#!/bin/sh
# Runs a command with its own ports: WSL's mirrored networking shares only
# about 300 with Linux, and tests that start servers can need more.
isolate='unshare --user --map-current-user --keep-caps --net'
if $isolate ip link set lo up 2>/dev/null; then
  exec $isolate sh -c 'ip link set lo up && exec "$@"' sh "$@"
fi
echo 'private-net: no private network here, using the shared ports' >&2
exec "$@"
