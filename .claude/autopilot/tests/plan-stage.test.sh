#!/usr/bin/env bash
# Tests for run.py from a brief to a checked plan. No network, no cost.
#
# Run: bash .claude/autopilot/tests/plan-stage.test.sh

set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/fixture.sh"

# --- Brief to checked plan.
fixture
writes 1 'echo "$AUTOPILOT_RUN" >"$FAKE_DIR/env"
git -C . push origin HEAD:main 2>"$FAKE_DIR/push"
git fetch origin && echo fetched >>"$FAKE_DIR/env"'
agent 2 "$PASS"
agent 3 "$BLOCKED"
autopilot
expect "goes on to the build" "$out" "the autopilot-build agent is blocked: stop here"
same "after two sessions" "$(calls)" 3
expect "asks for the plan" "$(cat "$fake/1.prompt")" "Write plans/001-export.plan.md for brief/001-export.md"
expect "wants a report" "$(cat "$fake/1.args")" '--json-schema {"type": "object"'
expect "the check is another session" "$(cat "$fake/2.args")" "--agent autopilot-plan-check --session-id"
expect "marks the run for the hook" "$(cat "$fake/env")" "1"
expect "a push goes nowhere" "$(cat "$fake/push")" "agents-do-not-push"
expect "a fetch works" "$(cat "$fake/env")" "fetched"
same "nothing was pushed" "$(git ls-remote origin | grep -c refs/heads)" 1
log=$(cat .autopilot/runs/001-export/*/gates.jsonl)
expect "logs a command gate" "$log" '"passed": true, "gate": "the tests pass", "problem": "", "final": false, "command": "sh check.sh", "exit_code": 0, "output": "checked"'
expect "logs the verdict" "$log" '"stage": "plan", "passed": true, "gate": "the plan check"'
same "leaves the user's checkout alone" "$(git status --porcelain)$(git branch --show-current)" main

# --- Running it again only checks the plan, also one written by hand.
agent 4 "$PASS"
builds 5
autopilot
same "continues" "$code" 0
expect "with the check" "$(cat "$fake/4.args")" "--agent autopilot-plan-check"
expect "then the build" "$(cat "$fake/5.args")" "--agent autopilot-build"

# --- A gate's problem goes back to the same session, then every gate reruns.
fixture
plan | sed '/^## Assumptions/,/^None/d' >"$fake/plan-gap"
agent 1 "$DONE" "cp '$fake/plan-gap' plans/001-export.plan.md; git add -A; git commit -qm plan"
change_plan 2 's/^## Tests/## Assumptions\n\nNone\n\n&/'
agent 3 '{"verdict": "FAIL", "findings": ["step 1 is vague"], "found": []}'
change_plan 4 's/Print it/Print it as CSV/'
agent 5 "$PASS"
builds 6
autopilot
same "ends well after fixes" "$code" 0
expect "names the missing section" "$(cat "$fake/2.prompt")" "section 'Assumptions' is missing or empty"
expect "resumes the author" "$(cat "$fake/2.args")" "--resume"
expect "passes the findings on" "$(cat "$fake/4.prompt")" "- step 1 is vague"
expect "checks again from a fresh session" "$(cat "$fake/5.args")" "--session-id"

# fails <name> <expected problem> <script the agent runs after its good plan>
# One try, no retries.
fails() {
  fixture
  set_config 's/"gate_retries": 2/"gate_retries": 0/'
  writes 1 "$3"
  agent 2 "$PASS"
  autopilot
  same "$1: stops" "$code" 1
  expect "$1" "$out" "$2"
  same "$1: no plan check" "$(calls)" 1
  same "$1: leaves a clean tree" "$(git -C "$work" status --porcelain)" ""
}
edit="git commit -qa --amend -m plan"
P=plans/001-export.plan.md
fails "no plan" "$P isn't committed" 'git rm -q plans/001-export.plan.md; git commit -qm gone'
fails "uncommitted changes" "remove everything else:" 'echo x >notes'
expect "they are saved" "$(cat .autopilot/runs/001-export/*/set-aside.patch)" "+x"
fails "no Work order" "section 'Work order' is missing" "sed -i '/^## Work/d' $P; $edit"
fails "template line left" "template text left: - \`<path>\` — \`<what changes and why>\`" \
  "sed -i 's/^- .src.*/- \`<path>\` — \`<what changes and why>\`/' $P; $edit"
fails "template phrase left" "template text left: <what changes and why>" \
  "sed -i 's/prints the export/<what changes\n  and why>/' $P; $edit"
fails "a step without a test" "what it is:
1. Print it" "sed -i 's/ — test: export_prints//' $P; $edit"
fails "a step with an empty test" "2. Tidy up the" "sed -i 's/none: no behaviour change//' $P; $edit"
fails "no steps" "has no numbered steps" "sed -i 's/^[12]\\. /- /' $P; $edit"
fails "steps out of number" "number the steps of the Work order 1, 2, 3" "sed -i 's/^2\\. /3. /' $P; $edit"

# A step with several tests says "tests:".
fixture && writes 1 "sed -i 's/ — test: export_prints/ — tests: export_prints, export_fails/' $P; $edit"
agent 2 "$PASS" && builds 3
autopilot
same "a step with several tests" "$code" 0

# Work outside the plan is undone, or the next run would take it for approved.
fails "another file" "only $P may change, and $FOUND for problems found along the way. Undo your changes to:
brief/001-export.md" "echo x >>brief/001-export.md; git commit -qam brief"
same "the branch is back at its start" "$(git -C "$work" rev-parse HEAD)" "$(git rev-parse main)"
expect "the work is saved" "$(cat .autopilot/runs/001-export/*/set-aside.patch)" "+x"
fails "another branch" "the worktree is on other" "git checkout -qb other"
same "back on the stream's branch" "$(git -C "$work" branch --show-current)" 001-export
fails "rewritten history" "is gone from the branch" "git commit -q --amend -m x; git checkout -q --orphan new; git commit -qm new; git branch -qM 001-export"

# The one other file it may write: what it found along the way.
fixture && writes 1 "$FINDS; $edit" && agent 2 "$PASS" && builds 3
autopilot
same "a plan with a found problem" "$code" 0
same "keeps the found problem" "$(git -C "$work" show "HEAD:$FOUND")" "- old bug"

fixture && writes 1 && agent 2 "${PASS/\"found\": []/\"found\": [\"old bug\"]}" && builds 3
autopilot
same "what the plan check found is recorded" "$code $(git -C "$work" show "HEAD:$FOUND" | tail -1)" \
  "0 - old bug (found in plan-check)"

# --- Overlap with another stream.
# other_stream <file it changes>
other_stream() {
  git checkout -q -b 002-other
  plan "$1" >plans/002-other.plan.md
  commit other && git checkout -q main
}
fixture && other_stream src/ && writes 1
autopilot
expect "an overlap" "$out" "002-other also changes src/export.sh"
same "an overlap isn't sent back" "$(calls)" 1
git -C "$work" show HEAD:brief/001-export.md >"$work/brief/001-export.md"
printf '\n## Related streams\n\n002-other goes first.\n' >>"$work/brief/001-export.md"
git -C "$work" commit -qam "brief: related"
agent 2 "$PASS"
builds 3
autopilot
same "the brief settles an overlap" "$code" 0

fixture && other_stream src/other.sh && writes 1 && agent 2 "$PASS" && builds 3
autopilot
same "a stream beside it is no overlap" "$code" 0

# --- Retries, and agents that don't finish.
fixture && writes 1
for call in 2 4 6; do agent $call '{"verdict": "FAIL", "findings": ["no"], "found": []}'; done
for call in 3 5; do agent $call "$DONE"; done
autopilot
expect "gives up after the retries" "$out" "gate 'the plan check' failed 3 times. The last time:
- no"
same "after two fixes" "$(calls)" 6

fixture && agent 1 '{"status": "blocked", "reason": "CSV or TSV?"}'
autopilot
same "blocked: stops" "$code" 1
expect "blocked" "$out" "the autopilot-plan agent is blocked: CSV or TSV?"

fixture && writes 1 && rm "$fake/1.report"
autopilot
expect "no report" "$out" "ended without a report"

fixture && agent 1 "$DONE" 'echo half >plans/001-export.plan.md'
FAKE_REPLAY=max-turns autopilot
expect "a limit" "$out" "Stopped: plan stage reached its limit: 50 turns"
same "a limit: leaves a clean tree" "$(git -C "$work" status --porcelain)" ""
expect "a limit: the half plan is saved" "$(cat .autopilot/runs/001-export/*/set-aside.patch)" "+half"
rm "${fake:?}"/*
writes 1 && agent 2 "$PASS" && builds 3
autopilot
same "and the next run starts over" "$code" 0

# --- SIGTERM: SIGKILL may follow within a second or two, so the agent isn't
# waited for. This one ignores the interrupt, and gives up after 5 seconds.
fixture && agent 1 "$DONE" 'echo $PPID >"$FAKE_DIR/pid"'
terminated "$fake/pid"
same "SIGTERM: stops" "$code" 1
expect "SIGTERM: says who stopped it" "$out" "Stopped: stopped by the user"
expect "SIGTERM: in run.md too" "$(cat .autopilot/runs/001-export/*/run.md)" "stopped by the user"
same "SIGTERM: the agent is gone" "$(alive "$fake/pid")" ""
same "SIGTERM: and wasn't waited for" "$(find "$fake" -name gave-up)" ""

finish
