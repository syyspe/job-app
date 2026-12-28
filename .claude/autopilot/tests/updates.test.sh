#!/usr/bin/env bash
# Tests for updates.py, which picks what is worth telling the user out of a
# run's output. No network, no cost.
#
# Run: bash .claude/autopilot/tests/updates.test.sh

set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/fixture.sh"
output="$tmp/output"

# updates <output so far> [output that comes later]: what is told of it. Sets
# out and code, 124 if it doesn't end by itself.
updates() {
  printf '%s\n' "$1" >"$output"
  if [ -n "${2:-}" ]; then (sleep 1.5; printf '%s\n' "$2" >>"$output") & fi
  out=$(timeout 6 python3 "$SOURCE/.claude/autopilot/updates.py" "$output" 2>&1)
  code=$?
}
START='Logs: /x/.autopilot/runs/001-export/now
preflight: ok: the tests pass'
END='Used: 9 turns, $1.00, 5 min'

# --- A line per stage, each step of the build, and each failed gate.
updates "$START" "sandbox: off
plan: autopilot-plan is working
plan: ok: the plan is committed
plan-check: autopilot-plan-check is working
plan: FAILED: the plan check
plan: autopilot-plan is working
plan: ok: the plan check
build: Print it (step 1/2, test)
build step 1 red: ok: the new test fails
build: Print it (step 1/2, code)
build step 1 green: FAILED: the tests pass
build: Print it (step 1/2, code)
build step 1 green: FAILED: lint passes
build: Tidy up (step 2/2)
sync: rebased with the default branch
verify: verifier is working
verify: FAILED: the verdict
build: fixing what was found (rework)
docs: nothing to do
ship: pushed
$END

The PR is open, as a draft: https://example.com/pull/1"
same "a whole run" "$out" "plan: autopilot-plan is working
plan-check: autopilot-plan-check is working
plan: FAILED: the plan check
plan: autopilot-plan is working
build: Print it (step 1/2, test)
build step 1 green: FAILED: the tests pass
build step 1 green: FAILED: lint passes
build: Tidy up (step 2/2)
verify: verifier is working
verify: FAILED: the verdict
build: fixing what was found (rework)
docs: nothing to do"
same "ends with the run" "$code" 0

# --- Started again halfway: only where the run is now, then what's new.
updates "$START
plan: autopilot-plan is working
plan: FAILED: the plan is complete
build: Print it (step 1/3, test)
build: Print it (step 1/3, code)
build: Count it (step 2/3, test)" "build: Count it (step 2/3, code)
build: Tidy up (step 3/3)
review: autopilot-review is working
$END"
same "started again" "$out" "build: Count it (step 2/3, test)
build: Tidy up (step 3/3)
review: autopilot-review is working"

updates "$START
plan: autopilot-plan is working
build: Print it (step 1/2, test)
$END

Stopped: no"
same "started after the end" "$code $out" "0 build: Print it (step 1/2, test)"

# --- A real run's output, stopped: its own lines are the ones looked for.
fixture && writes 1 && agent 2 "$PASS" && agent 3 "$BLOCKED"
autopilot
updates "$START" "$out"
same "a stopped run" "$code $out" "0 plan: autopilot-plan is working
plan-check: autopilot-plan-check is working
build: Print it (step 1/2, test)"

out=$(python3 "$SOURCE/.claude/autopilot/updates.py" "$tmp/none" 2>&1)
same "no such file" "$? $out" "2 $tmp/none: No such file or directory"

finish
