#!/usr/bin/env bash
# Tests for the autopilot's session module and its config, against a fake
# `claude` that replays recorded streams (bin/claude). No network, no cost.
#
# Run: bash .claude/autopilot/tests/session.test.sh

set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AUTOPILOT="$(dirname "$HERE")"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export PATH="$HERE/bin:$PATH" TZ=UTC PYTHONDONTWRITEBYTECODE=1

pass=0
fail=0

# expect <name> <text> <expected substring>
expect() {
  if [[ "$2" == *"$3"* ]]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL: %s\n      wanted: %s\n      got:\n%s\n' "$1" "$3" "$2"
  fi
}

# drive <recordings> <limits> <stage ...>: runs drive.py in a fresh directory.
# Sets out; leaves the run directory in $run and the fake's notes in $fake.
drive() {
  dir=$(mktemp -d -p "$tmp")
  run="$dir/run" fake="$dir/fake"
  mkdir "$fake"
  out=$(FAKE_REPLAY="$1" FAKE_DIR="$fake" CLAUDE_CONFIG_DIR="$dir/claude" \
    python3 "$HERE/drive.py" "$run" "${@:2}" 2>&1)
}

# --- A run with a subagent and a resume. The figures are the billed ones.
drive "start resume" '{}' build build
expect "finishes" "$out" "1: done: "
expect "finishes after a resume" "$out" "2: done: "
expect "bills each call once" "$out" "turns=4 usd=0.01899410 tokens=14542"
expect "turn costs add up" "$out" "turn lines=7 usd=0.01899410"
expect "a turn's cost" "$out" "01-build 1 main claude-haiku-5-5 ['Bash', 'Agent'] 227 0.00146730"
expect "a subagent's turn" "$out" "01-build 1 agent_01 claude-sonnet-5-5 ['Bash'] 76 0.01313900"
expect "a resumed turn has its step" "$out" "01-build 2 main claude-haiku-5-5 ['Bash'] 74 0.00020388"
id=$(grep -o -- '--session-id [^ ]*' "$fake/1.args" | cut -d' ' -f2)
expect "resumes the same session" "$(cat "$fake/2.args")" "--resume $id"
expect "each call gets what is left" "$(cat "$fake/2.args")" "--max-turns 98 --max-budget-usd 9.981327"
expect "denies push and gh" "$(cat "$fake/1.args")" "--disallowedTools Bash(git push *) Bash(gh *)"
expect "sends the prompt" "$(cat "$fake/2.prompt")" "prompt 2"
expect "logs both prompts" "$(tr '\n' ' ' <"$run/01-build.prompt.md")" "prompt 1  <!-- prompt 2"
expect "logs both streams" "$(grep -c '"type": "result"' "$run/01-build.stream.jsonl")" "2"

# --- Each limit, with the reason it gives.
drive "max-turns" '{"build": {"turns": 1}}' build build
expect "turns" "$out" "1: turns: build stage reached its limit: 1 turns"
expect "doesn't start with no turns left" "$out" "2: turns: "
[ -e "$fake/2.args" ] && found=started || found="not started"
expect "really didn't start" "$found" "not started"

drive "max-budget" '{"build": {"usd": 0.0004}}' build
expect "usd" "$out" "1: usd: build stage reached its limit: 0.0004 usd"
expect "passes the budget on" "$(cat "$fake/1.args")" "--max-budget-usd 0.000400"

drive "interrupted" '{"build": {"tokens": 3000}}' build
expect "tokens" "$out" "1: tokens: build stage reached its limit: 3000 tokens"
expect "the cut-off message is billed" "$out" "turns=1 usd=0.00133700 tokens=4734"
expect "and logged as unexplained" "$out" "01-build 1 None claude-haiku-5-5 None 1188 0.00059400"
expect "so the costs still add up" "$out" "turn lines=2 usd=0.00133700"

drive "interrupted" '{"build": {"minutes": 0.005}}' build
expect "minutes" "$out" "1: minutes: build stage reached its limit: 0.005 minutes"

FAKE_DIRTY_EXIT=1 drive "start" '{"build": {"tokens": 13000}}' build
expect "finishing first beats a limit" "$out" "1: done: "

# --- Limits are per stage and for the run, whichever is nearer.
drive "start interrupted" '{"run": {"tokens": 15000}}' plan build
expect "the run's limit" "$out" "2: tokens: run reached its limit: 15000 tokens"

drive "start" '{"build": {"turns": 2}}' build new:build
expect "a stage's sessions share its limit" "$out" "2: turns: build stage"

# --- The other ways to end.
FAKE_REJECT=1 drive "interrupted" '{}' build
expect "usage window" "$out" "1: usage-window: five-hour usage window reached, resets 2027-01-15"

drive "crash" '{}' build
expect "crash" "$out" "1: failed: fake claude: crashed"
expect "a crash costs nothing" "$out" "turns=0 usd=0.00000000 tokens=0"

FAKE_DEAF=1 drive "interrupted" '{"build": {"minutes": 0.005}}' build
expect "kills a session that ignores the interrupt" "$out" "1: minutes: "
[ -e "$fake/gave-up" ] && ended="gave up" || ended=killed
expect "and doesn't wait for it" "$ended" "killed"
expect "still counts its tokens" "$out" "turns=1 usd=0.00000000 tokens=3546"

DRIVE_CTRL_C=1 drive "interrupted" '{}' build
expect "Ctrl-C" "$out" "1: interrupted: stopped by the user"
expect "Ctrl-C still logs the cost" "$out" "turn lines=2 usd=0.00133700"

# --- config.json
check_config() {
  python3 -c 'import sys; sys.path.insert(0, sys.argv[1])
import config
try:
    config.load(sys.argv[2])
    print("valid")
except config.ConfigError as err:
    print(err)' "$AUTOPILOT" "$1" 2>&1
}

# bad_config <expected message> <Python that changes the config `c`>
bad_config() {
  python3 -c 'import json, sys
c = json.load(open(sys.argv[1]))
exec(sys.argv[3])
json.dump(c, open(sys.argv[2], "w"))' "$AUTOPILOT/config.json" "$tmp/bad.json" "$2"
  expect "config: $2" "$(check_config "$tmp/bad.json")" "$1"
}

expect "the shipped config" "$(check_config "$AUTOPILOT/config.json")" "valid"
bad_config "valid" 'c["stages"]["build"].update(model="sonnet", effort="high")'
bad_config "config: 'run' is missing" 'del c["run"]'
bad_config "config: 'setup' is missing" 'del c["setup"]'
bad_config "setup: must be a string" 'c["setup"] = ["npm", "ci"]'
bad_config "valid" 'c["gate_retries"] = 0'
bad_config "gate_retries: must be a whole number, 0 or more" 'c["gate_retries"] = -1'
bad_config "rework_rounds: must be a whole number, 0 or more" 'c["rework_rounds"] = True'
bad_config "valid" 'c["security_paths"] = []'
bad_config "security_paths: every pattern must be" 'c["security_paths"] = [""]'
bad_config "config: 'test_files' is missing" 'del c["test_files"]'
bad_config "test_files: must have at least one pattern" 'c["test_files"] = []'
bad_config "test_files: must be a list" 'c["test_files"] = "tests/*"'
bad_config "test_files: every pattern must be" 'c["test_files"] = ["tests/*", 1]'
bad_config "valid" 'c["e2e_files"] = ["e2e/*"]'
bad_config "e2e_files: must have at least one pattern" 'c["e2e_files"] = []'
bad_config "e2e_files: must be a list" 'c["e2e_files"] = "e2e/*"'
bad_config "e2e_files: every pattern must be" 'c["e2e_files"] = ["e2e/*", 1]'
bad_config "stages: 'build' is missing" 'del c["stages"]["build"]'
bad_config "stages: unknown key 'biuld'" 'c["stages"]["biuld"] = {}'
bad_config "run: 'usd' is missing" 'del c["run"]["usd"]'
bad_config "run: unknown key 'model'" 'c["run"]["model"] = "opus"'
bad_config "run: must be an object" 'c["run"] = 5'
bad_config "stages.plan.turns: must be a whole number above 0" 'c["stages"]["plan"]["turns"] = 1.5'
bad_config "run.usd: must be a number above 0" 'c["run"]["usd"] = 0'
bad_config "run.minutes: must be a number above 0" 'c["run"]["minutes"] = "30"'
bad_config "run.tokens: must be a whole number above 0" 'c["run"]["tokens"] = True'
bad_config "stages.docs.model: must be a non-empty string" 'c["stages"]["docs"]["model"] = ""'
echo '{"run": ' >"$tmp/bad.json"
expect "config: broken JSON" "$(check_config "$tmp/bad.json")" "not valid JSON"
expect "config: no file" "$(check_config "$tmp/none.json")" "No such file"

printf '\n%s passed, %s failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
