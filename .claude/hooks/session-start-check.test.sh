#!/usr/bin/env bash
# Regression tests for session-start-check.sh — the hook that tells every
# session which stage it is in. A brief or plan only counts once it is
# committed in HEAD; one that is merely on disk keeps the session in the
# stage that produces it.
#
# Self-contained: builds a throwaway git repo whose default branch is
# `master`, walks it through each stage in order, and checks the stage line
# the hook reports. No test framework, because the skeleton doesn't pick one
# for you.
#
# Run: bash .claude/hooks/session-start-check.test.sh

set -uo pipefail

HOOK="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/session-start-check.sh"

repo=$(mktemp -d)
skeleton=$(mktemp -d)
trap 'rm -rf "$repo" "$skeleton"' EXIT

commit() {
  git -C "$repo" add -A
  git -C "$repo" -c user.email=t@example.com -c user.name=t \
    commit -q -m "$1"
}

git -C "$repo" init -q -b master
mkdir -p "$repo/.claude" "$repo/brief" "$repo/plans"
touch "$repo/.claude/.bootstrapped"
commit init
git -C "$repo" checkout -q -b demo

pass=0
fail=0

# check <expected substring of the hook's context>
check() {
  expected="$1"

  context=$(CLAUDE_PROJECT_DIR="$repo" bash "$HOOK" | python3 -c \
    'import json, sys
print(json.load(sys.stdin)["hookSpecificOutput"]["additionalContext"])')

  if [[ "$context" == *"$expected"* ]]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL: wanted %s\n      got:\n%s\n' "$expected" "$context"
  fi
}

check 'Stage 1 (Brief) — not started.'

echo brief >"$repo/brief/demo.md"
check 'Stage 1 (Brief) — brief written, not committed.'
check '[ ] brief/demo.md'

commit brief
check 'Stage 2 (Plan) — brief committed, no plan yet.'
check '[x] brief/demo.md'

# The case that used to report Stage 3: an uncommitted plan dirties the tree.
echo plan >"$repo/plans/demo.plan.md"
check 'Stage 2 (Plan) — plan written, not committed.'

commit plan
check 'Stage 3 (Build) — plan committed, no code yet.'

echo test >"$repo/code.test.txt"
check 'Stage 3 (Build) — plan committed, work in progress.'

# A step's failing test is committed but its code isn't: still building.
commit 'Red: demo step 1'
check "Stage 3 (Build) — a step's failing test is committed, its code isn't."

echo code >"$repo/code.txt"
commit code
check 'Stage 4 (Ship)'

git -C "$repo" checkout -q master
check 'on the default branch'
check 'Not started:
  none'

# Stream states on the default branch, via streams.sh: one done, one in
# progress, one waiting. The test repo has no origin, so streams.sh falls
# back to the local master.
mkdir -p "$repo/.claude/skills/sdlc" "$repo/brief" "$repo/plans"
cp "$(dirname "$HOOK")/../skills/sdlc/streams.sh" "$repo/.claude/skills/sdlc/"
echo brief >"$repo/brief/001-done.md"
echo plan >"$repo/plans/001-done.plan.md"
echo brief >"$repo/brief/002-active.md"
echo brief >"$repo/brief/003-waiting.md"
commit "merged stream and backlog"
git -C "$repo" branch 001-done  # a squash-merged branch nobody deleted
git -C "$repo" checkout -q -b 002-active
check 'Stage 2 (Plan) — brief committed, no plan yet.'
echo plan >"$repo/plans/002-active.plan.md"
commit plan
echo test >"$repo/active.test.txt"
commit 'Red: active step 1'  # a test past the plan, its code not yet
git -C "$repo" checkout -q master

check 'Not started:
  003-waiting
In progress:
  002-active — Stage 3 (Build) (002-active)'
check 'start a not-started brief'
if [[ "$context" == *001-done* ]]; then
  fail=$((fail + 1))
  printf 'FAIL: done stream 001-done listed:\n%s\n' "$context"
else
  pass=$((pass + 1))
fi

# A brief that needs an unmerged stream isn't offered; a split whose streams
# are all done is named.
printf -- '---\nneeds: [002-active]\n---\n' >"$repo/brief/004-blocked.md"
printf '## Streams\n\n| Stream |\n|---|\n| `001-done` |\n' >"$repo/brief/split-big.md"
commit "a split"
check 'Not started:
  003-waiting
Waiting for another stream:
  004-blocked — waiting for 002-active
In progress:'
check 'brief/split-big.md: every stream of this split is done'

# Only blocked briefs: nothing to offer but a new one.
git -C "$repo" rm -q brief/003-waiting.md
commit "003 dropped"
check 'Not started:
  none
Waiting for another stream:
  004-blocked'
if [[ "$context" == *'start a not-started brief'* ]]; then
  fail=$((fail + 1))
  printf 'FAIL: offered a blocked brief:\n%s\n' "$context"
else
  pass=$((pass + 1))
fi

# Problems a merged branch found are named until someone decides on them.
if [[ "$context" == *'not decided'* ]]; then
  fail=$((fail + 1))
  printf 'FAIL: nothing was found, yet it says so:\n%s\n' "$context"
else
  pass=$((pass + 1))
fi
echo '- x' >"$repo/brief/found-001-done.md"
commit "found"
check 'brief/found-001-done.md: problems found along the way, not decided on yet.'

git -C "$repo" checkout -q -b backlog-ideas
check 'a backlog branch'
check '1-split.md'

git -C "$repo" checkout -q -b docs-audit-2026-01-01
check 'a documentation branch'

git -C "$repo" checkout -q -b docs-baseline
check 'run /document-baseline again'

# The skeleton itself: origin names the repo skeleton.json gives as its
# source, so the hook points at the meta skill, never at bootstrap. A copy
# made from the template has a remote of its own and still gets bootstrap.
repo=$skeleton
git -C "$repo" init -q -b master
mkdir -p "$repo/.claude" "$repo/meta/brief" "$repo/meta/plans"
echo '{"source": "https://github.com/syyspe/ai-sdlc-skeleton-personal"}' \
  >"$repo/.claude/skeleton.json"
commit init
git -C "$repo" remote add origin \
  https://github.com/syyspe/ai-sdlc-skeleton-personal.git
check 'This is the ai-sdlc-skeleton itself'
if [[ "$context" == *'unconfigured clone'* ]]; then
  fail=$((fail + 1))
  printf 'FAIL: pushed the skeleton into bootstrap:\n%s\n' "$context"
else
  pass=$((pass + 1))
fi

git -C "$repo" remote set-url origin \
  git@github.com:syyspe/ai-sdlc-skeleton-personal.git
git -C "$repo" checkout -q -b meta-demo
check '[ ] meta/brief/demo.md'
echo brief >"$repo/meta/brief/demo.md"
commit brief
check '[x] meta/brief/demo.md'
check '[ ] meta/plans/demo.plan.md'

git -C "$repo" checkout -q master
git -C "$repo" remote set-url origin https://github.com/someone/new-project.git
check 'unconfigured clone'

# A tree copied into a fresh git init has no commits, and no branch to read
# yet: still bootstrap.
repo=$skeleton/fresh
git init -q "$repo"
mkdir -p "$repo/.claude"
check 'unconfigured clone'

# The autopilot's own agents get no instructions from here.
if [ -z "$(AUTOPILOT_RUN=1 CLAUDE_PROJECT_DIR="$repo" bash "$HOOK")" ]; then
  pass=$((pass + 1))
else
  fail=$((fail + 1))
  printf 'FAIL: spoke up in an autopilot run\n'
fi

printf '\n%s passed, %s failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
