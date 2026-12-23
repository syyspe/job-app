#!/usr/bin/env bash
# Tests for streams.sh: the state of each stream, and what it waits for.
# Self-contained: a throwaway git repo without an origin, so the script reads
# the local master as the default branch.
#
# Run: bash .claude/skills/sdlc/streams.test.sh

set -uo pipefail

SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/streams.sh"

repo=$(mktemp -d)
trap 'rm -rf "$repo"' EXIT
cd "$repo" || exit 1
git init -q -b master
git config user.email t@example.com
git config user.name t
mkdir brief plans

pass=0
fail=0

commit() { git add -A && git commit -q -m "$1"; }

# brief <slug> [frontmatter line]
brief() { printf -- '---\nslug: %s\n%s\n---\n\n# Title\n' "$1" "${2:-date: x}" >"brief/$1.md"; }

# line <name> <slug> <expected line, without the slug; empty for no line>
line() {
  got=$(bash "$SCRIPT" ${ref:+"$ref"} | grep "^$2"$'\t')
  wanted=${3:+"$2"$'\t'"$3"}
  if [ "$got" = "$wanted" ]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL: %s\n      wanted: %s\n      got:    %s\n' "$1" "$wanted" "$got"
  fi
}
ref=""

brief 001-done
echo plan >plans/001-done.plan.md
brief 002-open
brief 003-empty 'needs: []'
brief 004-met 'needs: [001-done]'
brief 005-unmet 'needs: [002-open]'
brief 006-partly 'needs: [001-done, 002-open,003-empty]'
brief 007-typo 'needs: [099-typo]'
brief 008-list $'needs:\n  - 002-open'
brief 009-bare 'needs: 002-open'
brief 010-body
printf '\nneeds: [002-open]\n' >>brief/010-body.md
printf '# Title\n\nneeds: [002-open]\n' >brief/016-plain.md
brief 011-active 'needs: [002-open]'
commit briefs

line "done" 001-done "done"
line "no needs" 002-open $'not started\tready'
line "empty needs" 003-empty $'not started\tready'
line "met" 004-met $'not started\tready'
line "unmet" 005-unmet $'not started\twaiting for 002-open'
line "partly met" 006-partly $'not started\twaiting for 002-open, 003-empty'
line "unknown stream" 007-typo $'not started\twaiting for 099-typo (no such stream)'
line "a list over several lines" 008-list $'not started\twaiting for an unreadable needs line'
line "no brackets" 009-bare $'not started\twaiting for an unreadable needs line'
line "no frontmatter" 016-plain $'not started\tready'
line "needs in the body" 010-body $'not started\tready'

# In progress: the needs come from the stream's own branch.
git branch 004-met
git checkout -q -b 011-active
line "in progress, unmet" 011-active \
  $'in progress\tStage 2 (Plan) (011-active)\twaiting for 002-open'
line "in progress, met" 004-met $'in progress\tStage 2 (Plan) (004-met)'
brief 011-active 'needs: [001-done]'
commit "needs changed"
line "in progress, changed on its branch" 011-active \
  $'in progress\tStage 2 (Plan) (011-active)'

# A need that has only a branch is known, and not done.
git checkout -q -b 012-new master
brief 012-new
commit brief
git checkout -q master
brief 013-after 'needs: [012-new]'
commit brief
line "needs a stream that is only a branch" 013-after $'not started\twaiting for 012-new'

# A backlog branch, read before it merges.
git checkout -q -b backlog-more
brief 014-later 'needs: [002-open]'
commit briefs
if bash "$SCRIPT" | grep -q '^014'; then
  fail=$((fail + 1))
  echo "FAIL: 014-later listed before its branch merged"
else
  pass=$((pass + 1))
fi
ref=HEAD
line "read at a ref" 014-later $'not started\twaiting for 002-open'
ref=""
git checkout -q master

# --- Split documents. Every stream done: finished. Anything else: no line.

# split <name> <table row>...
split() {
  name=$1 && shift
  {
    printf '# Split\n\nNeeds `002-open`.\n\n## Streams\n\n'
    printf '| Stream | Needs | Why there |\n|---|---|---|\n'
    printf '%s\n' "$@"
    printf '\n## Decisions\n\n| Stream | Choice |\n|---|---|\n| `002-open` | x |\n'
  } >"brief/split-$name.md"
}
brief 015-done
echo plan >plans/015-done.plan.md
split all '| `001-done` | — | first |' '| `015-done` | 001 | needs `002-open` |'
split open '| `001-done` | — | first |' '| `002-open` | — | second |'
split later '| `001-done` | — | first |' '| later: a redesign | — | last |'
split typo '| `001-done` | — | first |' '| `099-typo` | — | last |'
split empty
commit splits

line "split, all done" split-all $'finished\tbrief/split-all.md'
others=$(bash "$SCRIPT" | grep '^split-' | grep -v '^split-all')
if [ -z "$others" ]; then
  pass=$((pass + 1))
else
  fail=$((fail + 1))
  printf 'FAIL: unfinished splits listed:\n%s\n' "$others"
fi

# --- Problems found along the way, not decided on yet.
echo x >brief/found-001-done.md
commit "found, merged undecided"
git checkout -q 011-active
echo x >brief/found-011-active.md
commit "found, still on its branch"
line "found, undecided" found-001-done $'undecided\tbrief/found-001-done.md'
line "found, only on its branch" found-011-active ""
line "a found file is no stream" 001-done "done"
git checkout -q master

printf '%d passed, %d failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
