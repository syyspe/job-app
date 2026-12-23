#!/usr/bin/env bash
# Tests for run.py from a checked plan to a built branch. No network, no cost.
#
# Run: bash .claude/autopilot/tests/build-stage.test.sh

set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/fixture.sh"

reword="git commit -qa --amend --no-edit"
one_try() { set_config 's/"gate_retries": 2/"gate_retries": 0/'; }

# --- Step by step, in one session.
planned && builds 2
autopilot
same "succeeds" "$code" 0
expect "says what to do next" "$out" "The PR is open, as a draft: https://gh.test/1"
same "commits" "$(subjects)" "plan|Red: export prints|Print it|Tidy up"
same "one turn per checkpoint, and two judges" "$(calls)" 6
expect "names the skills" "$(cat "$fake/2.prompt")" "if your session lists it: simple-code."
expect "asks for the test first" "$(cat "$fake/2.prompt")" "Write the failing test of step 1 and commit it. Don't write its code yet.

1. Print it — test: export_prints"
expect "then for the code" "$(cat "$fake/3.prompt")" "Write the code that passes it"
expect "in the same session" "$(cat "$fake/3.args")" "--resume"
expect "no test for a step without one" "$(cat "$fake/4.prompt")" "Do step 2, which changes no behaviour"
expect "logs the failing run" "$(gate_log)" '"stage": "build step 1 red", "passed": true, "gate": "the new test fails", "problem": "", "final": false, "command": "sh check.sh", "exit_code": 1'
expect "lists the stubs" "$(gate_log)" '"gate": "the red commit has a test", "problem": "", "final": false, "command": null, "exit_code": null, "output": "src/export.sh"'
turns() { grep -E "^build: " <<<"$out"; }
same "says what it is on, and how far" "$(turns)" "build: Print it (step 1/2, test)
build: Print it (step 1/2, code)
build: Tidy up the helper (step 2/2)"
approves 7
autopilot
same "a built stream needs no build agent" "$code $(calls)" "0 8"

# described <Work order step> <what the build calls it>
described() {
  planned && by_hand "sed -i 's#^1\. Print it#1. $1#' $P && git commit -qam step"
  agent 2 "$BLOCKED"
  autopilot
  same "described: $2" "$(turns)" "build: $2 (step 1/2, test)"
}
described "**One form.** Move it." "One form"
described '\`a.py\` and b: more' '`a.py` and b'
described "The cap – in the view" "The cap"
described "One long sentence of more than seventy characters that never comes to a stop" \
  "One long sentence of more than seventy characters that never comes to…"
described "Two parts:\\n   - a\\n   - b" "Two parts"
described "No stop\\n   - a bullet" "No stop"

# --- A gate's problem goes back to the same session.
planned && echo simple-code >"$fake/2.skills"
agent 2 "$DONE" "$RED; $GREEN"
agent 3 "$DONE" "git reset -q --hard HEAD~"
agent 4 "$DONE" "$GREEN" && agent 5 "$DONE" "$PLAIN" && approves 6
autopilot
same "ends well after a fix" "$code" 0
expect "says which gate" "$(cat "$fake/3.prompt")" "This failed the gate 'the commits are the step's' (step 1 red)"
expect "resumes the builder" "$(cat "$fake/3.args")" "--resume"

# stopped <name> <expected problem> <commits left on the branch>
stopped() {
  autopilot
  same "$1: stops" "$code" 1
  expect "$1" "$out" "$2"
  same "$1: back to the last good commit" "$(subjects)" "$3"
  same "$1: leaves a clean tree" "$(git -C "$work" status --porcelain)" ""
}
# red_fails / green_fails <name> <expected problem> <script the agent runs>
# One try, no retries. Green starts from a good red.
red_fails() {
  planned && one_try
  builds 2 && agent 2 "$DONE" "$3"
  stopped "$1" "$2" "plan"
}
green_fails() {
  planned && one_try
  builds 2 && agent 3 "$DONE" "$3"
  stopped "$1" "$2" "plan|Red: export prints"
}

red_fails "code without a red test" "There are 1:" \
  "$RED; $GREEN; git reset -q --soft HEAD~2; git commit -qm 'Print it' -m 'Step: 1'"
expect "the work is saved" "$(patch)" "+echo a,b"
red_fails "code after the red test" "There are 2:" "$RED; $GREEN"
red_fails "nothing committed" "There are 0:" true
red_fails "a red test that passes" "passes, so the new test proves nothing" \
  "$RED; echo true >tests/export.sh; $reword"
red_fails "a red commit without a test" "has no test in it" \
  "$RED; git mv tests/export.sh src/check.sh; $reword"
red_fails "a red test that hangs" "didn't finish" \
  "$RED; echo 'kill -9 \$(ps -o pgid= -p \$\$)' >tests/export.sh; $reword"
red_fails "no step" "need a line \`Step: 1\`" "$RED; git commit -q --amend -m 'Red: export prints'"
red_fails "another step" "need a line \`Step: 1\`" "$RED; git commit -q --amend -m 'Red: x' -m 'Step: 2'"
red_fails "uncommitted work" "remove the rest:
?? notes" "$RED; echo x >notes"
red_fails "rewritten history" "is gone from the branch" "git commit -q --amend -m mine; $RED"
red_fails "tests that leave files" "ignore them in .gitignore:
?? report" "$RED; echo 'echo >report; exit 1' >tests/export.sh; $reword"

green_fails "tests that still fail" "\`sh check.sh\` exited 1" \
  "echo 'echo b' >src/export.sh; git commit -qam x -m 'Step: 1'"
green_fails "an edited test" "change test files outside a \`Red:\` commit" \
  "echo true >tests/export.sh; git commit -qam 'Print it' -m 'Step: 1'"
green_fails "a second red" "only a failing test goes in a \`Red:\` commit" \
  "$GREEN; git commit -q --amend -m 'Red: x' -m 'Step: 1'"
green_fails "only the plan changed" "step 1 isn't built" "echo x >>$P; git commit -qam x -m 'Step: 1'"
green_fails "a merge" "don't merge other branches" "git checkout -qb side HEAD~
git commit -q --allow-empty -m side; git checkout -q 001-export; git merge -q --no-edit side"

# protects <what the problem names> <script that changes it>
protects() {
  green_fails "$1 changed" "these may not change. Take them out of your commits:
$1" "$2; git add -A; $GREEN"
}
protects ".claude/settings.json" "echo {} >.claude/settings.json"
protects ".github/ci.yml" "mkdir .github; echo x >.github/ci.yml"
protects "REVIEW.md" "echo x >REVIEW.md"
protects "brief/001-export.md" "echo x >>brief/001-export.md"
protects "plans/002-other.plan.md" "echo x >plans/002-other.plan.md"
protects "$P: its Work order" "sed -i 's/test: export_prints/test: none/' $P"
protects "CLAUDE.md: its Test, Lint and E2E commands" "sed -i 's/sh check.sh/true/' CLAUDE.md"

# --- A test may change with a reason, and the rest of the plan may change.
planned && builds 2
agent 3 "$DONE" "echo '# ok' >>tests/export.sh; sed -i 's/^None\$/- A comma/' $P
$GREEN; git commit -q --amend -m 'Print it' -m 'Step: 1
Test-change: it lacked a comment' -m 'Co-Authored-By: x <x@example.com>'"
autopilot
same "an explained test change passes" "$code" 0
expect "the reason is logged" "$(gate_log)" "(Print it): it lacked a comment"

# So may the file with what was found along the way.
planned && builds 2 && agent 3 "$DONE" "$FINDS; $GREEN"
autopilot
same "a found problem passes" "$code" 0
same "and is kept" "$(git -C "$work" show "HEAD:$FOUND")" "- old bug"

# --- A step may take several commits.
planned && builds 2
agent 3 "$DONE" "$GREEN; echo '# b' >>src/export.sh; git commit -qam 'Simplify' -m 'Step: 1'"
autopilot
same "a step in two commits" "$code $(subjects)" "0 plan|Red: export prints|Print it|Simplify|Tidy up"

# needs <yes or no> <what a step says after `test:`>
needs() {
  found=$(cd "$SOURCE/.claude/autopilot" && python3 -c 'import sys
from documents import needs_test
print("yes" if needs_test("1. x — test: " + sys.argv[1]) else "no")' "$2")
  same "needs a test: $2" "$found" "$1"
}
needs no "none: no behaviour change"
needs no '`none`'
needs no "None — docs only"
needs yes "none_found_exits_1"
needs yes "nonempty list is printed"

# --- Lint, on a step's code but not on its red test.
planned '- Lint: `! grep -rn "[:b]$" src`' && one_try && builds 2
stopped "lint" 'src/export.sh:1:echo a,b' "plan|Red: export prints"

# --- E2E, when CLAUDE.md has it: a step's test may be an e2e test.
E2E='- E2E: `sh check.sh e2e`'
E2E_RED=$(echo "$RED" | sed 's/tests/e2e/g')
planned "$E2E" && builds 2 && agent 2 "$DONE" "$E2E_RED"
autopilot
same "an e2e test goes red and green" "$code $(subjects)" "0 plan|Red: export prints|Print it|Tidy up"
expect "the gates run both" "$(gate_log)" '"command": "sh check.sh && sh check.sh e2e", "exit_code": 1'
planned "$E2E" && one_try && builds 2 && agent 2 "$DONE" "$E2E_RED" && agent 3 "$DONE" "echo 'echo b' >src/export.sh; git commit -qam x -m 'Step: 1'"
stopped "a failing e2e test" "\`sh check.sh && sh check.sh e2e\` exited 1" "plan|Red: export prints"
planned "$E2E" && one_try && builds 2 && agent 3 "$DONE" "sed -i 's/check.sh e2e/true/' CLAUDE.md; git add -A; $GREEN"
stopped "E2E changed" "CLAUDE.md: its Test, Lint and E2E commands" "plan|Red: export prints"

# --- Skills.
planned && one_try && builds 2 && rm "$fake/2.skills"
stopped "a skill not loaded" "reading their files isn't enough: simple-code" "plan"
planned && builds 2
by_hand "sed -i 's/^- New: .*/&\n- Failure cases: no file/; s/^## Docs/## Contracts\n\n- Logging: none\n- UI: plain\n\n&/' $P; $reword"
agent 3 "$DONE" true && echo "error-handling x:logging" >"$fake/3.skills"
agent 4 "$DONE" "$GREEN" && agent 5 "$DONE" "$PLAIN" && approves 6
autopilot
same "ends well once they are loaded" "$code" 0
expect "wants those the plan calls for" "$(cat "$fake/2.prompt")" "simple-code, error-handling, logging, frontend-design."
expect "not one the session lacks" "$(cat "$fake/3.prompt")" "isn't enough: error-handling, logging. Then"

# --- Continuing.
planned && builds 2 && agent 3 "$BLOCKED"
autopilot
same "blocked: keeps the red commit" "$(subjects)" "plan|Red: export prints"
rm "${fake:?}"/*
agent 1 "$DONE" "$GREEN" && agent 2 "$DONE" "$PLAIN" && echo simple-code >"$fake/1.skills"
approves 3
autopilot
same "continues from a red commit" "$code" 0
expect "with the code" "$(cat "$fake/1.prompt")" "The failing test of step 1 is committed"
expect "in a session that is told everything" "$(cat "$fake/1.prompt")" "You are building $P"
same "without a plan check" "$(calls)" 4

planned && by_hand "$RED; $GREEN"
agent 1 "$DONE" "$PLAIN" && echo simple-code >"$fake/1.skills"
approves 2
autopilot
same "continues a build begun by hand" "$code" 0
same "counts the steps it had" "$(turns)" "build: Tidy up the helper (step 2/2)"
expect "at its next step" "$(cat "$fake/1.prompt")" "Do step 2"

# cannot_continue <name> <expected problem> <commits made by hand>
cannot_continue() {
  planned && by_hand "$3"
  before=$(subjects)
  autopilot
  same "$1: stops" "$code" 1
  expect "$1" "$out" "$2"
  same "$1: no agent started" "$(calls)" 0
  same "$1: commits kept" "$(subjects)" "$before"
}
squash="git reset -q --soft HEAD~2; git commit -qm 'Print it' -m 'Step: 1'"
cannot_continue "a commit without a step" "(Print it) doesn't name its step" \
  "$RED; $GREEN; git commit -q --amend -m 'Print it'"
cannot_continue "a step that isn't there" "is for step 7, which the Work order doesn't have" \
  "$RED; git commit -q --amend -m 'Red: x' -m 'Step: 7'"
cannot_continue "a step too early" "is for step 2, but step 1 comes first" \
  "echo x >x; git add -A; git commit -qm 'Tidy up' -m 'Step: 2'"
cannot_continue "no red before the code" "has the code of step 1, with no \`Red:\` commit" "$RED; $GREEN; $squash"
cannot_continue "two reds" "is a second \`Red:\` commit for step 1" \
  "$RED; echo x >x; git add -A; git commit -qm 'Red: y' -m 'Step: 1'"
cannot_continue "a red that passes" "proves nothing" "$RED; echo true >tests/export.sh; $reword"
cannot_continue "broken code" "\`sh check.sh\` exited 1" "$RED; echo '# x' >>src/export.sh; git commit -qam x -m 'Step: 1'"
cannot_continue "a test edited by hand" "say why in a line" "$RED; echo true >tests/export.sh; git commit -qam x -m 'Step: 1'"

# --- A limit in the middle of a step.
planned && builds 2 && agent 3 "$DONE" 'echo half >src/export.sh'
FAKE_REPLAY="start start max-turns" autopilot
expect "a limit" "$out" "Stopped: build stage reached its limit: 250 turns"
same "a limit: back to the red commit" "$(subjects)" "plan|Red: export prints"
expect "a limit: the half step is saved" "$(patch)" "+half"

finish
