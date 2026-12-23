#!/usr/bin/env bash
# Tests for run.py from a built branch to a reviewed one. No network, no cost.
#
# Run: bash .claude/autopilot/tests/verify-stage.test.sh

set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/fixture.sh"

BUILT="plan|Red: export prints|Print it|Tidy up"
FIX="echo '# fixed' >>src/export.sh; git commit -qam 'Fix it' -m 'Step: 1'"
fails() { echo "{\"verdict\": \"FAIL\", \"findings\": [\"$1\"], \"found\": []}"; }
bug() { echo "{\"important\": [\"$1\"], \"nits\": [], \"found\": []}"; }
set_rounds() { set_config "s/\"rework_rounds\": 2/\"rework_rounds\": $1/"; }

# built: a fixture whose stream is built by hand. Call 1 is the verifier's.
built() { planned && by_hand "$RED; $GREEN; $PLAIN" && rm "$fake"/*; }

# reviews <call> <report> [script]: the reviewer, with its skill loaded.
reviews() { agent "$@" && echo review >"$fake/$1.skills"; }

# fixes <call> [script]: a build session that starts with that call.
fixes() { agent "$1" "$DONE" "${2:-$FIX}" && echo simple-code >"$fake/$1.skills"; }

# --- A good branch takes one session of each.
built && approves 1
by_hand "git rev-parse main" >"$dir/base"
autopilot
same "passes" "$code $(calls)" "0 2"
expect "says what to do next" "$out" "The PR is open, as a draft: https://gh.test/1"
expect "the verifier" "$(cat "$fake/1.args")" "--agent verifier"
expect "gets the plan and the base" "$(cat "$fake/1.prompt")" "against $P. Its base commit is $(cat "$dir/base")"
expect "returns a verdict" "$(cat "$fake/1.args")" "PASS WITH CONCERNS"
expect "the reviewer" "$(cat "$fake/2.args")" "--agent autopilot-review"
expect "gets the base" "$(cat "$fake/2.prompt")" "base commit is $(cat "$dir/base")"
same "no security review" "$(grep -c security "$fake/2.prompt")" 0

# --- Concerns and nits are logged, and stop nothing.
built && agent 1 '{"verdict": "PASS WITH CONCERNS", "findings": ["odd name"], "found": []}'
reviews 2 '{"important": [], "nits": ["long line"], "found": []}'
autopilot
same "concerns pass" "$code $(calls)" "0 2"
expect "concerns are logged" "$(gate_log)" '"output": "PASS WITH CONCERNS\n- odd name"'
expect "nits are logged" "$(gate_log)" 'Nits:\n- long line'

# --- A bug goes to the session that built it, then both judge again.
planned && builds 2 && reviews 6 "$(bug 'src/export.sh:1 no quotes')"
agent 7 "$DONE" "$FIX" && approves 8
autopilot
same "a found bug is fixed" "$code $(calls)" "0 9"
same "its commit" "$(subjects)" "$BUILT|Fix it"
expect "says what it is on" "$out" "build: fixing what was found (rework)"
expect "the builder hears what" "$(cat "$fake/7.prompt")" "under Rework, and commit:

- src/export.sh:1 no quotes"
session() { grep -oE -- "--(resume|session-id) [0-9a-f-]+" "$fake/$1.args" | cut -d' ' -f2; }
same "in the session that built it" "$(session 7)" "$(session 2)"
expect "the verifier is a new session" "$(cat "$fake/8.args")" "--session-id"
expect "and so is the reviewer" "$(cat "$fake/9.args")" "--session-id"
approves 10
autopilot
same "the next run can read the branch" "$code $(calls)" "0 11"

# --- A failed verify skips the review. The builder may be new to the plan.
built && agent 1 "$(fails 'no test for x')" && fixes 2 && approves 3
autopilot
same "a failed verify is fixed" "$code $(calls)" "0 4"
expect "by a session that is told everything" "$(cat "$fake/2.prompt")" "You are building $P"
expect "and what was found" "$(cat "$fake/2.prompt")" "- no test for x"

# stopped <name> <expected problem> <commits left on the branch>
stopped() {
  autopilot
  same "$1: stops" "$code" 1
  expect "$1" "$out" "$2"
  same "$1: back to the last good commit" "$(subjects)" "$3"
  same "$1: leaves a clean tree" "$(git -C "$work" status --porcelain)" ""
}

# --- One that can't be fixed.
built && agent 1 "$(fails one)" && fixes 2
agent 3 "$PASS" && reviews 4 "$(bug two)" && agent 5 "$DONE" "$FIX" && agent 6 "$(fails three)"
stopped "verify and review share the rounds" "gate 'the verifier's verdict' still fails after 2 rounds of rework:
- three" "$BUILT|Fix it|Fix it"
same "no third round" "$(calls)" 6
expect "warns that a new run may miss it" "$out" "Settle these before the next run"
built && set_rounds 0 && agent 1 '{"verdict": "FAIL", "findings": [], "found": []}'
stopped "no rounds" "FAIL, without findings" "$BUILT"
same "no rounds: no rework" "$(calls)" 1
built && agent 1 "$(fails one)" && agent 2 "$BLOCKED"
stopped "a finding the builder disputes" "the autopilot-build agent is blocked: stop here" "$BUILT"

# rework_fails <name> <expected problem> <script the build agent runs>
rework_fails() {
  built && set_config 's/"gate_retries": 2/"gate_retries": 0/'
  agent 1 "$(fails one)" && fixes 2 "$3"
  stopped "rework: $1" "$2" "$BUILT"
}
rework_fails "nothing committed" "nothing was committed. If what was found is wrong" true
rework_fails "no step" "(Fix it) doesn't name its step" "$FIX; git commit -q --amend -m 'Fix it'"
rework_fails "a step that isn't there" "is for step 3, which" "$FIX; git commit -q --amend -m x -m 'Step: 3'"
rework_fails "a red commit" "is a \`Red:\` commit for a step that is built" \
  "$FIX; git commit -q --amend -m 'Red: x' -m 'Step: 1'"
rework_fails "an edited test" "say why in a line" \
  "echo true >tests/export.sh; git commit -qam x -m 'Step: 1'"
rework_fails "broken tests" "\`sh check.sh\` exited 1" \
  "echo 'echo b' >src/export.sh; git commit -qam x -m 'Step: 1'"
rework_fails "a protected file" "these may not change" "echo x >REVIEW.md; git add -A; $FIX"

built && agent 1 "$(fails 'an unplanned file')" && approves 3
fixes 2 "sed -i 's/^None\$/- A file/' $P; git commit -qam 'Note it' -m 'Step: 1'"
autopilot
same "a fix to the plan alone" "$code" 0

# --- Problems the stream didn't cause: reported by a judge, recorded by the runner.
found_file() { git -C "$work" show "HEAD:$FOUND" 2>&1; }
built && agent 1 "${PASS/\"found\": []/\"found\": [\"src/a:1 old bug\"]}"
by_hand "GIT_COMMITTER_EMAIL=own@example.com git commit -q --amend --no-edit"
reviews 2 '{"important": ["src/export.sh:1 no quotes"], "nits": [], "found": ["src/b:2 leaks", "src/c:3 slow"]}'
fixes 3 && approves 4
autopilot
same "found problems stop nothing" "$code $(calls)" "0 5"
same "are committed, and a fix still counts" "$(subjects)" \
  "$BUILT|Record what verify found|Record what review found|Fix it"
same "with the stage that found them" "$(found_file)" "# Found along the way — 001-export

- src/a:1 old bug (found in verify)
- src/b:2 leaks (found in review)
- src/c:3 slow (found in review)"
same "as the branch's committer" "$(git log -1 --format='%ae %ce' --grep='verify found' 001-export)" \
  "own@example.com own@example.com"
same "the first judge hears of no file" "$(grep -c "$FOUND" "$fake/1.prompt")" 0
expect "the next ones do" "$(cat "$fake/2.prompt")" "$FOUND has the problems found already"
expect "in every round" "$(cat "$fake/5.prompt")" "$FOUND has the problems found already"
approves 6 && autopilot
same "the next run can read the found file's commits" "$code $(calls)" "0 7"

built && set_rounds 0
reviews 2 '{"important": ["bug"], "nits": [], "found": ["src/b:2 leaks"]}' && agent 1 "$PASS"
stopped "found, then stopped" "- bug" "$BUILT|Record what review found"

# --- The security review.
secured() { built && by_hand "mkdir api; echo x >api/a; git add -A; git commit -qm x -m 'Step: 2'"; }
secured && approves 1 && echo "review security-review" >"$fake/2.skills"
autopilot
same "a security review" "$code $(calls)" "0 2"
expect "says for which files" "$(cat "$fake/2.prompt")" "because the branch changes:
api/a"
expect "is logged" "$(gate_log)" "Skills: review, security-review"
# The session doesn't list security-review, and it counts all the same.
secured && approves 1 && reviews 3 "$CLEAN" && echo security-review >"$fake/3.skills"
autopilot
same "one that was skipped is asked for" "$code $(calls)" "0 3"
expect "in the same session" "$(cat "$fake/3.args")" "--resume"
expect "by name" "$(cat "$fake/3.prompt")" "isn't enough: security-review"
secured && set_config 's/"gate_retries": 2/"gate_retries": 0/' && approves 1
stopped "never a security review" "isn't enough: security-review" "$BUILT|x"

# --- A judge may not touch what it judges.
built && approves 1 && agent 1 "$PASS" "$FIX; echo x >notes" && agent 2 "$(fails late)"
set_rounds 0
stopped "the report after a change doesn't count" "- late" "$BUILT"
expect "a judge's commit" "$(cat "$fake/2.prompt")" "Change nothing:
?? notes"
expect "a judge's work is saved" "$(patch)" "+# fixed"
built && set_config 's/"gate_retries": 2/"gate_retries": 0/' && approves 1
reviews 2 "$CLEAN" "$FIX"
stopped "a judge that commits" "there are new commits" "$BUILT"

finish
