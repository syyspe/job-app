#!/usr/bin/env bash
# Tests for private-net.sh, which runs a command with its own ports.
#
# Run: bash .claude/scripts/tests/private-net.test.sh

set -uo pipefail

SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/private-net.sh"

empty=$(mktemp -d)
trap 'rmdir "$empty"' EXIT

pass=0
fail=0

# same <name> <actual> <expected>
same() {
  if [ "$2" = "$3" ]; then
    pass=$((pass + 1))
    return
  fi
  fail=$((fail + 1))
  printf 'FAIL %s\n  expected: %s\n  actual:   %s\n' "$1" "$3" "$2"
}

# --- The command gets its arguments as given, and its exit code comes back.
out=$(sh "$SCRIPT" sh -c 'printf "<%s>" "$@"; exit 7' sh 'two words' '$HOME' 2>/dev/null)
same "arguments and exit code" "$? $out" '7 <two words><$HOME>'

# --- The command sees no network but its own loopback.
if unshare --user --net true 2>/dev/null; then
  out=$(sh "$SCRIPT" cat /proc/net/dev 2>&1 | sed -nE 's/^ *([^ :]+):.*/\1/p')
  same "only loopback" "$out" "lo"
else
  echo "SKIP only loopback: unshare can't make a namespace here"
fi

# --- Without unshare the command still runs, and stderr says how.
out=$(PATH="$empty" /bin/sh "$SCRIPT" /bin/echo ran 2>&1)
same "no unshare" "$? $out" "0 private-net: no private network here, using the shared ports
ran"

echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
