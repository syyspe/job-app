#!/usr/bin/env bash
# Tests for the commands the runner runs itself: how one is stopped, and what
# the sandbox refused it. No network, no cost: srt is the fake in bin/.
#
# Run: bash .claude/autopilot/tests/shell.test.sh

set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/fixture.sh"

# runs <on|off> <command> [limits]: run_command in an empty folder, in the
# sandbox or not. limits: Python on the module `shell`, to shorten them. Sets
# out, code, seconds and left, the files in the folder afterwards. $refuse and
# $srt_error, if set, go to the fake srt.
runs() {
  dir=$(mktemp -d -p "$tmp") fake="$dir/fake"
  mkdir "$fake" "$dir/work"
  if [ -n "${refuse:-}" ]; then echo "$refuse" >"$fake/refuse"; fi
  if [ -n "${srt_error:-}" ]; then echo "$srt_error" >"$fake/srt.error"; fi
  SECONDS=0
  out=$(cd "$dir/work" && FAKE_DIR="$fake" python3 - "$SOURCE/.claude/autopilot" "$@" <<'PY'
import sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import shell
from sandbox import Sandbox
if sys.argv[2] == "on":
    shell.sandbox_commands(Sandbox(Path("srt.json"), Path("claude.json")))
shell.STOP_SECONDS = 1
exec("".join(sys.argv[4:]))
code, output = shell.run_command(sys.argv[3], ".")
print(code)
print(output)
PY
  )
  seconds=$SECONDS
  code=${out%%$'\n'*} out=${out#*$'\n'}
  left=$(ls -A "$dir/work")
}
SOON="shell.COMMAND_MINUTES = 0.02"

# alive <file with a pid>: whether that process still runs.
alive() { kill -0 "$(cat "$1")" 2>/dev/null && echo alive; }

for sandbox in on off; do
  runs $sandbox 'echo hello; echo oops >&2; exit 3'
  same "$sandbox: exit code" "$code" 3
  same "$sandbox: output, errors included" "$out" "hello
oops"

  runs $sandbox 'echo started; sleep 60' "$SOON"
  same "$sandbox, out of time: never a pass" "$code" -9
  expect "$sandbox, out of time: output kept" "$out" "started"
  expect "$sandbox, out of time: says so" "$out" "killed after 0.02 minutes"
  same "$sandbox, out of time: no placeholder left" "$left" ""

  runs $sandbox 'trap "" TERM; echo $$ >../pid; while :; do sleep 0.2; done' "$SOON"
  same "$sandbox, ignores SIGTERM: stopped" "$code" -9
  same "$sandbox, ignores SIGTERM: dead" "$(alive "$dir/pid")" ""
  same "$sandbox, ignores SIGTERM: in time" "$([ "$seconds" -lt 10 ] && echo yes)" yes

  runs $sandbox '(trap "" TERM; while :; do sleep 0.2; done) & echo $! >../pid; wait' "$SOON"
  same "$sandbox, child ignores SIGTERM: dead" "$(alive "$dir/pid")" ""
done

# What the sandbox refused is named when the command fails, from srt's log.
refuse='3 registry.npmjs.org
1 example.com'
runs on 'echo npm says nothing useful; exit 1'
same "refused hosts: named, the log itself left out" "$out" 'npm says nothing useful
The sandbox refused these hosts: registry.npmjs.org, example.com. If the project needs them, add them to "network" in .claude/autopilot/config.json.'
runs on 'echo fine'
same "refused hosts, but it passed: not a word" "$out" "fine"
runs on 'sleep 60' "$SOON"
expect "refused hosts, out of time: named" "$out" "The sandbox refused these hosts: registry.npmjs.org"
refuse=

# A command that keeps asking for one host never ends by itself.
refuse='1000 registry.npmjs.org'
runs on 'echo started; sleep 60'
same "loops on a host: stopped" "$code" -9
same "loops on a host: in seconds" "$([ "$seconds" -lt 10 ] && echo yes)" yes
expect "loops on a host: says why" "$out" "started
stopped: it kept asking for registry.npmjs.org, which the sandbox refuses
The sandbox refused these hosts: registry.npmjs.org."
same "loops on a host: no placeholder left" "$left" ""

# Many refusals, but no host reaches the limit: it runs to its own end.
refuse='999 registry.npmjs.org
999 example.com'
runs on 'sleep 2.5; echo fine'
same "below the limit: runs on" "$code $out" "0 fine"
refuse=

runs on 'echo plain; exit 1'
same "nothing refused: not a word" "$out" "plain"

srt_error='Error: srt.json does not hold a valid config
Refusing to run with the built-in defaults'
runs on 'echo never'
same "srt can't start: exit code" "$code" 1
same "srt can't start: its own error" "$out" "$srt_error"
srt_error=

finish
