#!/usr/bin/env bash
# Tests for run.py from a built branch to an open PR: the sync with the default
# branch, the docs, the PR and run.md. No network, no cost.
#
# Run: bash .claude/autopilot/tests/ship-stage.test.sh

set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/fixture.sh"

BUILT="plan|Red: export prints|Print it|Tidy up"
DOCS_DONE='{"status": "done", "reason": "", "summary": "Updated the export page."}'
forget_calls() { rm "${fake:?}"/*; }
built() { planned && by_hand "$RED; $GREEN; $PLAIN" && forget_calls; }
body() { cat "$(tail -1 "$fake/pr")"; }
summary() { cat .autopilot/runs/001-export/*/run.md; }
pushed() { git --git-dir "$dir/origin.git" rev-parse --verify -q 001-export; }
tip() { git -C "$work" rev-parse HEAD; }
dirt() { git -C "$work" status --porcelain; }

# merged <script>: another stream's work reaches the default branch, from a
# second clone, so the runner has to fetch it.
merged() {
  git clone -q "$dir/origin.git" "$dir/other"
  (cd "$dir/other" && eval "$1" && git add -A && git commit -qm theirs && git push -q)
}

# stopped <name> <expected problem> <commits left on the branch>
stopped() {
  autopilot
  same "$1: stops" "$code" 1
  expect "$1" "$out" "$2"
  same "$1: its commits" "$(subjects)" "$3"
  same "$1: leaves a clean tree" "$(dirt)" ""
  same "$1: no PR" "$(find "$fake" -name pr)" ""
}

# --- From a brief to a PR.
fixture && writes 1 && agent 2 "$PASS" && builds 3
agent 6 '{"verdict": "PASS WITH CONCERNS", "findings": ["odd name"], "found": []}'
agent 7 '{"important": [], "nits": ["long line"], "found": []}'
autopilot
same "ships" "$code $(calls)" "0 7"
# ending [with its dependencies] [proof page]: what a finished run says.
ending() {
  cat <<EOF
The PR is open, as a draft: https://gh.test/1
No person has read this code yet. What's left is yours:

1. Read the PR, its Assumptions first${2:-, and the proof page:
   $PWD/.autopilot/proof/001-export.html}
2. Try it. The branch is checked out here${1:-}:
   cd $work
   Build and run it as CLAUDE.md says. Commit and push any fixes from here.
3. Mark the PR ready and merge it, on GitHub.
4. Then update your checkout and clean up:
   cd $PWD
   git switch main && git pull
EOF
}
CLEANUP="   git worktree remove $work
   git branch -d 001-export"
expect "ends with what is left to do" "$out
" "
$(ending)
$CLEANUP
"
same "pushes the branch" "$(pushed)" "$(tip)"
same "opens a draft" "$(sed '$d' "$fake/pr" | paste -sd ' ')" \
  "pr create --draft --head 001-export --base main --title Export --body-file"
expect "what was asked" "$(body)" '1. `export` prints a <slug>.'
expect "assumptions" "$(body)" "## Assumptions

None"
expect "a file the plan doesn't name" "$(body)" "Affected files

- \`tests/export.sh\`

"
expect "the verifier's concerns" "$(body)" "PASS WITH CONCERNS
- odd name"
expect "nits" "$(body)" "Nits:
- long line"
expect "no docs to check" "$(body)" "Not checked or updated. doc-check: docs/content-plan.md not found"
expect "tests" "$(body)" "\`sh check.sh\` passes on $(tip | cut -c1-10)"
expect "gates" "$(body)" "| build step 1 red | 7 |  |"
expect "costs per stage" "$(body)" "| build stage | 6 | "
expect "costs of the run" "$(body)" "| run | 14 | "
expect "one run" "$(body)" "This was the only run."
expect "run.md says how it ended" "$(summary)" "# 001-export

$(ending)
$CLEANUP

## Cost"
expect "run.md has the agents" "$(summary)" "build: Print it (step 1/2, test)"
expect "run.md has the gates" "$(summary)" "build step 1 red: ok: the new test fails"

# The commands it ends with work as they stand, after a squash merge too.
merged "git merge -q --squash origin/001-export"
git branch -q -u origin/main main # as in any clone
(eval "$(sed -n '/^4\. /,$p' <<<"$out" | sed 1d)") >/dev/null 2>&1
same "cleans up: the worktree" "$([ -e "$work" ] && echo there)" ""
same "cleans up: the branch" "$(git branch --list 001-export)" ""
same "cleans up: up to date" "$(git log -1 --format=%s)" "theirs"

# --- The ending follows the project.
built && set_config 's/"setup": ""/"setup": "true"/' && approves 1
autopilot
expect "with a setup" "$out" "$(ending ", with its dependencies installed")"
built && set_config 's/"setup": ""/"setup": "", "cleanup": "echo down >..\/cleaned"/' && approves 1
autopilot
expect "the project's cleanup, before the worktree goes" "$out" "git switch main && git pull
   (cd $work && echo down >../cleaned)
   git worktree remove $work"
same "is left to the user" "$([ -e "$dir/cleaned" ] && echo ran)" ""
built && by_hand "sed -i '/^## Proof/,\$d' $P; printf '## Proof\n\nNone — a refactor\n' >>$P; git commit -qam x"
approves 1 && autopilot
expect "nothing to prove: no page" "$out" "1. Read the PR, its Assumptions first.
2. Try it."

same "nothing found: no section" "$(body | grep -c 'Found along the way')" 0

# --- Problems found along the way are the user's to decide on.
built && by_hand "printf '# Found along the way — x\n\n- old bug (found in build)\n' >$FOUND
git add -A; git commit -qm found" && approves 1
autopilot
expect "the PR lists what was found" "$(body)" "## Found along the way, not caused by this change

- old bug (found in build)

"
same "its file isn't unplanned" "$(body | grep -c "^- .$FOUND")" 0
expect "the ending says what to do with it" "$out" ".autopilot/proof/001-export.html
   The PR lists problems that this change didn't cause. To pick the ones that become
   briefs, start claude in the worktree below and ask for it. After the merge, a
   session on the default branch reminds you.
2. Try it."

# --- Failures on the way are in the PR, and how a run stopped in run.md.
built && agent 1 '{"verdict": "FAIL", "findings": ["x"], "found": []}'
agent 2 "$DONE" "echo '# f' >>src/export.sh; git commit -qam Fix -m 'Step: 1'"
echo simple-code >"$fake/2.skills" && approves 3
autopilot
expect "a failed gate" "$(body)" "| verify | 3 | the verifier's verdict (1x) |"
built && agent 1 "$PASS" && autopilot
expect "run.md of a stopped run" "$(summary)" "Stopped: the autopilot-review agent ended without a report"
sleep 1 # run directories are named by the second
forget_calls && approves 1 && autopilot
expect "what earlier runs cost" "$(body)" "Earlier runs on this stream: 1, 0.04 USD"

# --- The PR.
built && approves 1
FAKE_GH_REFUSES=1 stopped "no PR" "the branch is pushed, but the PR couldn't be opened: fake gh: no" "$BUILT"
same "no PR: pushed" "$(pushed)" "$(tip)"
approves 3 && autopilot
same "no PR: the next run opens it" "$code" 0
closed='{"state": "CLOSED", "url": "u1"}'
built
FAKE_GH_PRS="[$closed, {\"state\": \"OPEN\", \"url\": \"u2\"}]" \
  stopped "a PR that exists" "it has one already, open: u2" "$BUILT"
same "a PR that exists: no agent" "$(calls)" 0
approves 1 && FAKE_GH_PRS="[$closed]" autopilot
same "a closed PR is no obstacle" "$code" 0
built && by_hand "git push -q origin 001-export; git commit -q --amend -m y -m 'Step: 2'"
stopped "a branch origin won't take" "rejected" "plan|Red: export prints|Print it|y"
same "a branch origin won't take: no agent" "$(calls)" 0

# --- The sync.
built && approves 1 && merged "echo x >theirs"
by_hand "GIT_COMMITTER_EMAIL=own@example.com git commit -q --amend --no-edit"
autopilot
same "rebases" "$code $(git log --format=%s origin/main..001-export | wc -l)" "0 4"
same "onto what merged" "$(git show 001-export:theirs)" x
same "with the same committer" "$(git log -1 --format=%ce 001-export)" own@example.com
expect "tests it again" "$(gate_log)" '"stage": "sync", "passed": true, "gate": "the tests pass"'
expect "before it is judged" "$(cat "$fake/1.prompt")" "base commit is $(git rev-parse origin/main)"
same "the PR has only its own files" "$(body | grep -c theirs)" 0

built && approves 1 && by_hand "git push -q origin 001-export" && merged "echo x >theirs"
autopilot
same "merges into a pushed branch" "$code $(git log --merges --format=%h origin/main..001-export | wc -l)" "0 1"
approves 3 && autopilot
same "the next run can read that" "$code" 0

built && approves 1
agent 2 "$CLEAN" "unset GIT_CONFIG_COUNT; dir='$dir'; $(declare -f merged); merged 'echo x >theirs'"
autopilot
same "syncs again after the review" "$code $(git show 001-export:theirs)" "0 x"

# undone <name>: the branch and tree are as they were before the run.
undone() {
  same "$1: stops before any agent" "$code $(calls)" "1 0"
  same "$1: undone" "$(tip) $(dirt) $(git -C "$work" branch --show-current)" "$before  001-export"
}
conflict="mkdir src; echo 'echo c' >src/export.sh"
built && merged "$conflict" && before=$(tip) && autopilot
undone "a conflict"
expect "a conflict" "$out" "conflicts with the default branch:
src/export.sh
In $work, run \`git rebase origin/HEAD\`"
built && by_hand "git push -q origin 001-export" && merged "$conflict" && before=$(tip) && autopilot
undone "a conflict in a merge"
expect "a conflict in a merge" "$out" "run \`git merge origin/HEAD\`"
built && merged "mkdir tests; echo 'echo >junk; exit 3' >tests/a.sh" && before=$(tip) && autopilot
undone "broken by a merge"
expect "broken by a merge" "$out" "not together with the default branch: \`sh check.sh\` exited 1"

built && set_config 's/"setup": ""/"setup": "[ ! -e install.sh ] || sh install.sh"/' && approves 1
merged "echo 'echo ready >ok' >install.sh; echo ok >>.gitignore
echo 'cat ok' >new.sh; sed -i 's/check.sh/new.sh/' CLAUDE.md"
autopilot
same "runs setup again, and the new test command" "$code" 0
expect "the PR names that" "$(body)" "\`sh new.sh\` passes on"

# --- The docs.
pages() {
  mkdir docs src && echo x >src/old
  echo '! grep -r TODO docs' >>check.sh
  printf '```inventory\ninclude: src\n```\n\narchitecture.md\n' >docs/content-plan.md
  printf '<!-- sources: src -->\n# App\n' >docs/architecture.md
}
UPDATE="echo exports >>docs/architecture.md; git commit -qam 'Update docs for 001-export'"
# documented: built, in a project whose docs the build made stale.
documented() {
  fixture && pages && commit docs && git push -q origin main
  git worktree add -q "$work" -b 001-export && plan >"$work/$P"
  by_hand "git add -A; git commit -qm plan; $RED; $GREEN; $PLAIN" && approves 1
}

documented && agent 3 "$DOCS_DONE" "$UPDATE" && autopilot
same "updates stale docs" "$code $(subjects)" "0 $BUILT|Update docs for 001-export"
expect "by the docs agent" "$(cat "$fake/3.args")" "--agent autopilot-docs"
expect "that is told what is stale" "$(cat "$fake/3.prompt")" "STALE      docs/architecture.md"
expect "the PR has its summary" "$(body)" "## Docs

Updated the export page."
same "docs aren't unplanned" "$(body | grep -c '^- .docs/')" 0
same "pushes them" "$(pushed)" "$(tip)"
forget_calls && approves 1 && autopilot
same "the next run can read the branch" "$code $(calls)" "0 2"
expect "and has no docs to write" "$(body)" "doc-check is clean, and the plan expects no change"

documented && by_hand "sed -i 's/^None — no doc.*/- Update: the page/' $P; $UPDATE"
agent 3 "$DOCS_DONE" && autopilot
same "a clean check, but the plan names docs" "$code $(calls)" "0 3"

documented && agent 3 "$DOCS_DONE" && agent 4 "${DOCS_DONE/export/other}" "$UPDATE" && autopilot
same "stale docs are sent back" "$code $(calls)" "0 4"
expect "with the finding" "$(cat "$fake/4.prompt")" "This failed the gate 'doc-check is clean'"
expect "the last summary counts" "$(body)" "Updated the other page."

documented && agent 3 "$DOCS_DONE" "$FINDS; $UPDATE" && autopilot
same "docs with a found problem" "$code $(git show "001-export:$FOUND")" "0 - old bug"

# docs_fail <name> <expected problem> <script the docs agent runs>
docs_fail() {
  documented && set_config 's/"gate_retries": 2/"gate_retries": 0/' && agent 3 "$DOCS_DONE" "$3"
  stopped "docs: $1" "$2" "$BUILT"
}
docs_fail "other files" "only files in docs/ may change, and $FOUND. Take these out of your commits:
src/export.sh" "echo '# x' >>src/export.sh; $UPDATE"
docs_fail "not committed" "gate 'the docs are committed' failed 1 times. The last time:
M docs/architecture.md" "echo more >>docs/architecture.md"
expect "docs: the work is saved" "$(patch)" "+more"
docs_fail "broken tests" "\`sh check.sh\` exited 1" "echo TODO >>docs/architecture.md; $UPDATE"
docs_fail "rewritten history" "is gone from the branch" "git commit -q --amend -m x; $UPDATE"
docs_fail "a broken check" "content-plan.md not found" "git rm -q docs/content-plan.md; $UPDATE"
documented && agent 3 '{"status": "blocked", "reason": "stop here", "summary": ""}'
stopped "docs: blocked" "the autopilot-docs agent is blocked: stop here" "$BUILT"

# --- Stopped by the user: the agent's script presses Ctrl-C on the runner.
built && agent 1 "$PASS" 'kill -INT "$(ps -o ppid= -p "$PPID" | tr -d " ")"'
FAKE_REPLAY=interrupted autopilot
same "Ctrl-C: stops" "$code" 1
expect "Ctrl-C: run.md" "$(summary)" "Stopped: stopped by the user"

finish
