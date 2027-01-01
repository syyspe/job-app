#!/usr/bin/env bash
# Tests for the proof: the plan's Proof section, its gate, the page and the
# PR's section, and proof.py by hand. No network, no cost.
#
# Run: bash .claude/autopilot/tests/proof.test.sh

set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/fixture.sh"

BUILT="plan|Red: export prints|Print it|Tidy up"
FIX="echo '# fixed' >>src/export.sh; git commit -qam 'Fix it' -m 'Step: 1'"
body() { cat "$(tail -1 "$fake/pr")"; }
page() { cat .autopilot/runs/001-export/*/proof.html; }
latest() { cat .autopilot/proof/001-export.html; }
dirt() { git -C "$work" status --porcelain; }

# proved <sed script> [line for CLAUDE.md]: a built stream whose plan's
# Proof section the script changed. Call 1 is the first after the proof.
proved() {
  planned "${2:-}"
  by_hand "sed -i '$1' $P && git commit -qam 'plan proof'"
  by_hand "$RED; $GREEN; $PLAIN" && rm "$fake"/*
}
proof_is() { proved "/^## Proof/,\$d" "${2:-}" && by_hand "printf '## Proof\n\n%s\n' '$1' >>$P && git commit -qam proof"; }

# --- A good build: the command's output is on the page and the PR says so.
proved "s/prints a,b/prints a,b <ok>/" && approves 1
autopilot
same "passes" "$code $(calls)" "0 2"
expect "the PR has a Proof section" "$(body)" '## Proof

1. `sh src/export.sh`: ran. Look for: prints a,b <ok>'
expect "and where the page is" "$(body)" "The page: $PWD/.autopilot/proof/001-export.html"
expect "the page has the brief's item" "$(page)" '<h2>1. `export` prints a &lt;slug&gt;.'
expect "the command" "$(page)" '<pre class="command">$ sh src/export.sh</pre>'
expect "its output" "$(page)" '<pre class="stdout">a,b
</pre>'
expect "what to look for, escaped" "$(page)" "prints a,b &lt;ok&gt;"
expect "and the commit" "$(page)" "Commit $(git -C "$work" rev-parse --short=10 HEAD)"
same "the latest copy is the same" "$(latest)" "$(page)"
expect "proof runs before the agents" "$(cat .autopilot/runs/001-export/*/run.md)" "proof: ok: the proof commands and tests succeed"

# --- A command that fails goes back to the build session, before any agent.
proved "s|1. \`sh src/export.sh\`|1. \`grep -c fixed src/export.sh\`|"
agent 1 "$DONE" "$FIX" && echo simple-code >"$fake/1.skills" && approves 2
autopilot
same "a failed proof is reworked" "$code $(calls)" "0 3"
expect "the builder hears why" "$(cat "$fake/1.prompt")" "the runner ran the commands and e2e tests of $P's Proof section"
expect "with the exit code" "$(cat "$fake/1.prompt")" '1. `grep -c fixed src/export.sh` exited 1:'
same "its fix" "$(git -C "$work" log --reverse --format=%s main..HEAD | paste -sd '|')" "plan|plan proof|Red: export prints|Print it|Tidy up|Fix it"
expect "the page shows the passing run" "$(page)" '<pre class="stdout">1'

# --- One that never passes stops the run, with nothing spent on agents.
proved "s|1. \`sh src/export.sh\`|1. \`echo nope >\&2; exit 3\`|"
set_config 's/"rework_rounds": 2/"rework_rounds": 0/'
autopilot
same "stops" "$code $(calls)" "1 0"
expect "says why" "$out" "gate 'the proof commands and tests succeed' still fails after 0 rounds"
expect "with its errors" "$out" "exited 3:
nope"
expect "the page shows the failure" "$(page)" "failed, exit 3"
expect "and the errors" "$(page)" '<pre class="stderr">nope'

# --- One that runs out of time fails, whatever srt exits with when stopped.
proved "s|1. \`sh src/export.sh\`|1. \`echo begun; sleep 60\`|"
set_config 's/"rework_rounds": 2/"rework_rounds": 0/; s/"sandbox": false/"sandbox": true, "network": []/'
sed -i 's/^PROOF_MINUTES = 5$/PROOF_MINUTES = 0.02/' .claude/autopilot/proof.py
autopilot
same "out of time stops" "$code $(calls)" "1 0"
expect "says so" "$out" "killed after 0.02 minutes"
same "leaves the tree as committed" "$(dirt)" ""

# --- A command that prints nothing shows nothing, so it fails too.
proved "s|1. \`sh src/export.sh\`|1. \`out=\$(sh src/export.sh) \&\& [ -n \"\$out\" ]\`|"
set_config 's/"rework_rounds": 2/"rework_rounds": 0/'
autopilot
same "a silent command stops" "$code $(calls)" "1 0"
expect "says it printed nothing" "$out" "printed nothing. If the code should print something here, fix it."
expect "the page says so" "$(page)" "failed, printed nothing"

# --- What the commands write is taken away again.
proved "s|1. \`sh src/export.sh\`|1. \`echo x >out.txt; echo >>src/export.sh; sh src/export.sh\`|"
approves 1
autopilot
same "a command that writes files" "$code $(calls)" "0 2"
same "leaves the tree as committed" "$(dirt)" ""

# --- Nothing to prove.
proof_is "None — a refactor, nothing to show" && approves 1
autopilot
same "a plan with nothing to prove" "$code $(calls)" "0 2"
expect "the PR says why" "$(body)" "## Proof

None — a refactor, nothing to show"
same "no page" "$(find .autopilot -name '*.html')" ""

proof_is '1. `sh src/export.sh` — a,b
2. None — the docs, which have no command' && approves 1
autopilot
same "an entry with nothing to run" "$code" 0
expect "is in the PR" "$(body)" "2. None — the docs, which have no command"
expect "and on the page" "$(page)" "nothing to run"

# --- The builder may not change the Proof section.
proved "s|1. \`sh src/export.sh\`|1. \`false\`|"
set_config 's/"gate_retries": 2/"gate_retries": 0/'
agent 1 "$DONE" "sed -i 's/\`false\`/\`true\`/' $P; $FIX" && echo simple-code >"$fake/1.skills"
autopilot
same "a weakened proof stops" "$code" 1
expect "says what" "$out" "$P: its Proof section"

# --- The plan's gates.
# plan_fails <name> <expected problem> <sed script for the plan>
plan_fails() {
  fixture && writes 1 "sed -i '$3' $P; git commit -qam x"
  set_config 's/"gate_retries": 2/"gate_retries": 0/'
  autopilot
  same "plan: $1 stops" "$code" 1
  expect "plan: $1" "$out" "$2"
}
plan_fails "no Proof section" "section 'Proof' is missing or empty" '/^## Proof/,$d'
plan_fails "no entries" "the Proof section has no numbered entries" 's/^1\. .sh src.export.sh. — prints a,b$/Run it./'
plan_fails "an entry without a command" "give no command or e2e test in backticks, and don't say None:
1. sh src/export.sh — prints a,b" 's/`//g'
plan_fails "an e2e test without an E2E command" "CLAUDE.md has no E2E command to run them" 's/^1\. .sh src.export.sh. — prints a,b$/1. e2e `export page` — x/'
plan_fails "the template's text" "template text left" 's/^1\. .sh src.export.sh. — prints a,b$/1. `<a command that shows brief item 1 working>` — x/'

# --- Web: the e2e test's screenshots, from Playwright's JSON report.
WEB='- E2E: `fake-e2e`'
TO_TEST="s|1. \`sh src/export.sh\` — prints a,b|1. e2e \`export page\` — the export page|"
SHOT='{"name": "export-page", "contentType": "image/png", "body": "c2hvdDE="}'

# e2e_report <ok> <attachments> [errors] [call]: what the fake E2E run
# reports, for one test, "export › export page". On every call, or that one.
e2e_report() {
  cat >"$fake/e2e${4:+.$4}.json" <<EOF
{"suites": [{"title": "export.spec.ts", "suites": [{"title": "export", "specs": [
  {"title": "export page", "ok": $1, "file": "export.spec.ts", "tests": [{"projectName": "chromium",
    "results": [{"attachments": $2, "errors": ${3:-[]}}]}]}]}]}], "errors": []}
EOF
}

proved "$TO_TEST" "$WEB" && approves 1
printf shot2 >"$fake/saved.png"
e2e_report true "[$SHOT, {\"name\": \"export-page-saved\", \"contentType\": \"image/png\", \"path\": \"$fake/saved.png\"}]"
autopilot
same "web: passes" "$code $(calls)" "0 2"
expect "web: the PR names the screens" "$(body)" '1. e2e `export page`: passed, screenshots: export-page · chromium, export-page-saved · chromium. Look for: the export page'
expect "web: the page has the test" "$(page)" '<pre class="command">export page</pre>'
expect "web: a shot from the report" "$(page)" '<img src="data:image/png;base64,c2hvdDE=" alt="export-page · chromium, after">'
expect "web: and one from a file" "$(page)" '<img src="data:image/png;base64,c2hvdDI='
same "web: the tree is as committed" "$(dirt)" ""

proved "s|1. \`sh src/export.sh\` — prints a,b|1. e2e \`export › export page\` — x|" "$WEB" && approves 1
e2e_report true "[$SHOT]"
autopilot
same "web: a test named with its describe block" "$code" 0

proof_is '1. `echo x | tee -a src/export.sh` — x
2. e2e `export page` — the export page' "$WEB" && approves 1
e2e_report true "[$SHOT]"
autopilot
same "web: after a command that writes" "$code" 0
same "web: the tests see the tree as committed" "$(cat "$fake/e2e.2.saw")" ""

proved "$TO_TEST" "$WEB" && approves 1
e2e_report true '[{"name": "x", "contentType": "image/png\" onload=\"alert(1)", "body": "c2hvdDE="}]'
autopilot
expect "web: an attachment's type is escaped" "$(page)" 'src="data:image/png&quot; onload=&quot;alert(1);base64'

# --- Before and after: the tests again, on the code the stream started from.
# E2E call 1 is preflight's, 2 the proof's, 3 the one on the old code.
OLD='{"name": "export-page", "contentType": "image/png", "body": "b2xk"}'
NEW='{"name": "export-page-saved", "contentType": "image/png", "body": "bmV3"}'
proved "$TO_TEST" "$WEB" && approves 1
e2e_report true "[$SHOT, $NEW]"
e2e_report false "[$OLD]" '[{"message": "no saved banner"}]' 3
autopilot
same "before: passes, though the old code fails the test" "$code $(calls)" "0 2"
same "before: E2E runs again" "$(cat "$fake/e2e.calls")" 3
same "before: on the old code, with the branch's tests" "$(cat "$fake/e2e.3.saw")" "A  tests/export.sh"
expect "before: the page pairs the screens" "$(page)" '<div class="pair">
<figure><img src="data:image/png;base64,b2xk" alt="export-page · chromium, before">'
expect "before: and the after beside it" "$(page)" 'base64,b2xk" alt="export-page · chromium, before"><figcaption>export-page · chromium, before</figcaption></figure>
<figure><img src="data:image/png;base64,c2hvdDE=" alt="export-page · chromium, after">'
expect "before: a screen it didn't reach is new" "$(page)" "New: the old code didn't show it"
expect "before: why, on the page" "$(page)" "it failed on the old code, as expected before the change:
no saved banner"
expect "before: names the commit" "$(page)" "the same tests on $(git rev-parse --short=10 main)"
expect "before: the PR marks the new screen" "$(body)" "screenshots: export-page · chromium, export-page-saved · chromium (new)."
same "before: its worktree is gone" "$(git worktree list | wc -l)" 2

proved "$TO_TEST" "$WEB" && approves 1
set_config 's/"setup": ""/"setup": "test -f src\/export.sh"/'
e2e_report true "[$SHOT]"
autopilot
same "before: setup failing on the old code passes" "$code" 0
same "before: and runs no E2E there" "$(cat "$fake/e2e.calls")" 2
expect "before: says why" "$(page)" '`test -f src/export.sh` exited 1 on the old code'
same "before: and calls no screen new" "$(page | grep -c 'New:')" 0
expect "before: not in the PR either" "$(body)" "passed, screenshots: export-page · chromium. Look for"

proved "$TO_TEST" "$WEB" && approves 1
set_config 's/"before_after": true/"before_after": false/'
e2e_report true "[$SHOT]"
autopilot
same "before: switched off" "$code $(cat "$fake/e2e.calls")" "0 2"
expect "before: shots stand alone" "$(page)" 'alt="export-page · chromium">'

# A title that tests in two files have: each shot names its file and
# describe blocks, so before and after pair test by test.
proved "$TO_TEST" "$WEB" && approves 1
cat >"$fake/e2e.json" <<EOF
{"suites": [
  {"title": "export.spec.ts", "specs": [{"title": "export page", "ok": true, "file": "export.spec.ts",
    "tests": [{"projectName": "chromium", "results": [{"attachments": [$SHOT], "errors": []}]}]}]},
  {"title": "other.spec.ts", "suites": [{"title": "group", "specs": [{"title": "export page", "ok": true,
    "file": "other.spec.ts", "tests": [{"projectName": "chromium",
    "results": [{"attachments": [$OLD], "errors": []}]}]}]}]}], "errors": []}
EOF
autopilot
same "web: a title two files use passes" "$code" 0
expect "web: their shots name the file" "$(body)" "screenshots: export-page · export.spec.ts · chromium, export-page · other.spec.ts › group · chromium."
expect "web: and pair by it" "$(page)" '<figure><img src="data:image/png;base64,b2xk" alt="export-page · other.spec.ts › group · chromium, before">'

# A test file the branch deletes, as when it moves a test, is gone on the
# old code too, so the same name matches the same places in both runs.
proved "$TO_TEST" "$WEB" && approves 1
mkdir -p tests && echo true >tests/moved.sh && commit "a test to move" && git push -q origin main
by_hand "git rebase -q main && git rm -q tests/moved.sh && git commit -qm 'Move it' -m 'Test-change: moved' -m 'Step: 2'"
e2e_report true "[$SHOT]"
autopilot
same "before: a test file the branch deletes passes" "$code" 0
same "before: is gone on the old code" "$(sort "$fake/e2e.3.saw")" "A  tests/export.sh
D  tests/moved.sh"

# With e2e_files, the old code gets only the changes the E2E run needs: unit
# tests stay as they were, since a new one may not build there.
proved "$TO_TEST" "$WEB" && approves 1
mkdir -p tests e2e && echo true | tee tests/gone.sh >e2e/gone.sh && commit "tests to delete" && git push -q origin main
by_hand "git rebase -q main && git rm -q tests/gone.sh e2e/gone.sh && mkdir -p e2e && echo 'echo new' >e2e/new.sh && git add -A \
  && git commit -qm 'Swap them' -m 'Test-change: swapped' -m 'Step: 2'"
set_config 's|"before_after": true,|&\n  "e2e_files": ["e2e/*"],|'
e2e_report true "[$SHOT]"
autopilot
same "before: with e2e_files passes" "$code" 0
same "before: only those files change on the old code" "$(sort "$fake/e2e.3.saw")" "A  e2e/new.sh
D  e2e/gone.sh"

# What Playwright reports when its web server can't start, or a test file
# can't load: no tests at all.
NEVER_RAN='{"suites": [], "errors": [{"message": "Error: Process from config.webServer was not able to start. Exit code: 2"}]}'
proved "$TO_TEST" "$WEB" && approves 1
e2e_report true "[$SHOT]"
echo "$NEVER_RAN" >"$fake/e2e.3.json"
autopilot
same "before: an E2E run that can't start there passes" "$code" 0
expect "before: says so, with its output" "$(page)" '`fake-e2e` exited 0 before it ran any test:
fake e2e ran'
same "before: and calls no screen new for it" "$(page | grep -c 'New:')" 0

# web_fails <name> <expected problem> [attachments] [ok] [errors]: the run
# stops on the proof, with nothing spent on agents.
web_fails() {
  proved "$TO_TEST" "$WEB"
  set_config 's/"rework_rounds": 2/"rework_rounds": 0/'
  e2e_report "${4:-true}" "${3:-[$SHOT]}" "${5:-[]}"
  autopilot
  same "web: $1 stops" "$code $(calls)" "1 0"
  expect "web: $1" "$out" "$2"
}
web_fails "a failing test" 'e2e `export page`: it failed:
expected a,b' "[$SHOT]" false '[{"message": "\u001b[31mexpected a,b\u001b[39m"}]'
expect "web: its shots are still on the page" "$(page)" "c2hvdDE="
expect "web: and its error" "$(page)" '<pre class="stderr">it failed:'
same "web: no before shots for a failing test" "$(cat "$fake/e2e.calls")" 2
web_fails "a test with no screenshot" "it took no screenshot" "[]"
TO_TEST="s|1. \`sh src/export.sh\` — prints a,b|1. e2e \`import page\` — x|"
web_fails "a test that isn't there" 'e2e `import page`: the E2E run has no test of that name'
TO_TEST="s|1. \`sh src/export.sh\` — prints a,b|1. e2e \`export page\` — the export page|"
proved "$TO_TEST" "$WEB"
set_config 's/"rework_rounds": 2/"rework_rounds": 0/'
echo "$NEVER_RAN" >"$fake/e2e.json"
autopilot
same "web: a run that can't start stops" "$code $(calls)" "1 0"
expect "web: and says so, with its output" "$out" 'e2e `export page`: `fake-e2e` exited 0 before it ran any test:
fake e2e ran'
proved "$TO_TEST" "$WEB"
set_config 's/"rework_rounds": 2/"rework_rounds": 0/'
autopilot
same "web: no report stops" "$code" 1
expect "web: says why" "$out" '`fake-e2e` exited 0 and wrote no report. Web proof needs Playwright Test, or pytest-playwright 0.10.0 or later.'
expect "web: and that --junitxml in E2E: overrides it" "$out" "An E2E command that sets pytest's --junitxml itself overrides the runner's."

# --- By hand, for Stage 4.
by_hand_proof() {
  out=$(cd "$1" && FAKE_DIR="$fake" python3 .claude/autopilot/proof.py "${2:-001-export}" 2>&1)
  code=$?
}
proved "$TO_TEST" "$WEB"
e2e_report true "[$SHOT]"
by_hand_proof "$work"
same "by hand: web passes" "$code" 0
expect "by hand: says so" "$out" '1. e2e `export page`: passed, screenshots: export-page · chromium'
by_hand "sed -i '/^- E2E/d' CLAUDE.md && git commit -qam 'no e2e'"
by_hand_proof "$work"
same "by hand: no E2E command" "$code" 1
expect "by hand: says why" "$out" '1. e2e `export page`: failed: CLAUDE.md has no E2E command to run it.'
expect "by hand: and on the page" "$(latest)" "CLAUDE.md has no E2E command to run it"
proved "s/prints a,b/a,b/"
by_hand_proof "$work"
same "by hand: passes" "$code" 0
expect "by hand: says what ran" "$out" '1. `sh src/export.sh`: ran. Look for: a,b'
expect "by hand: the page is in the main checkout" "$out" "The page: $PWD/.autopilot/proof/001-export.html"
expect "by hand: the page" "$(latest)" '<pre class="stdout">a,b'
echo x >>"$work/src/export.sh"
by_hand_proof "$work"
same "by hand: a dirty tree" "$code" 2
expect "by hand: says so" "$out" "commit or stash first"
by_hand "git checkout -q src/export.sh; echo exit 1 >>src/export.sh; git commit -qam broken"
by_hand_proof "$work"
same "by hand: a failure" "$code" 1
expect "by hand: names it" "$out" "failed, exit 1"
by_hand_proof "$work" 002-other
same "by hand: no plan" "$code" 2
expect "by hand: says so" "$out" "plans/002-other.plan.md isn't committed here"

finish
