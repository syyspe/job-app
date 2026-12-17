#!/usr/bin/env bash
# Tests for update.py, the skeleton-update skill's script. Builds a throwaway
# skeleton with three tagged versions and a project made from the first, then
# runs each subcommand in the project.
#
# Run: bash .claude/skills/skeleton-update/update.test.sh

set -uo pipefail

UPDATE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/update.py"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export GIT_CONFIG_GLOBAL="$tmp/gitconfig" GIT_CONFIG_SYSTEM=/dev/null
git config --file "$GIT_CONFIG_GLOBAL" user.email t@example.com
git config --file "$GIT_CONFIG_GLOBAL" user.name t
git config --file "$GIT_CONFIG_GLOBAL" init.defaultBranch master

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

# lacks <name> <text> <unwanted substring>
lacks() {
  if [[ "$2" != *"$3"* ]]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL: %s\n      did not want: %s\n      got:\n%s\n' "$1" "$3" "$2"
  fi
}

skel="$tmp/skeleton"
proj="$tmp/project"

# marker <version>: the skeleton's .claude/skeleton.json at that version.
marker() {
  printf '{\n  "version": "%s",\n  "source": "%s",\n' "$1" "$skel"
  printf '  "skeleton_only": ["meta/"],\n  "project_owned": ["CLAUDE.md"]\n}\n'
}

# release <version>: a changelog entry on top, the marker, a commit and a tag.
release() {
  printf '## %s — 2026-12-17\n\nEntry for %s.\n\n' "$1" "$1" >"$tmp/log"
  cat meta/CHANGELOG.md >>"$tmp/log" 2>/dev/null
  mv "$tmp/log" meta/CHANGELOG.md
  marker "$1" >.claude/skeleton.json
  git add -A && git commit -q -m "v$1" && git tag -a "v$1" -m "Skeleton $1"
}

# The skeleton: 1.0.0, then 1.1.0 changing, adding and deleting files, then
# 1.2.0 adding one more.
mkdir -p "$skel/.claude" "$skel/meta" "$skel/old" && cd "$skel" || exit 1
git init -q .
printf 'top 1\n\nmiddle\n\nbottom\n' >CLAUDE.md
for f in keep edited gone used tweaked-gone; do echo "$f 1" >"$f.sh"; done
echo "old 1" >old/a.sh
echo "meta 1" >meta/x.md
release 1.0.0
printf 'top 2\n\nmiddle\n\nbottom\n' >CLAUDE.md
echo "keep 2" >keep.sh
echo "edited 2" >edited.sh
git rm -q gone.sh used.sh tweaked-gone.sh old/a.sh
echo "new 2" >new.sh
echo "clash 2" >clash.sh
echo "meta 2" >meta/x.md
release 1.1.0
echo "later 3" >later.sh
release 1.2.0

# The project: made from 1.0.0 without the skeleton-only meta/, then edited.
mkdir -p "$proj" && cd "$proj" || exit 1
git init -q . && git remote add origin "$tmp/project-origin"
git -C "$skel" archive v1.0.0 | tar -x && rm -r meta
printf 'top 1\n\nmiddle\n\nbottom\nproject line\n' >CLAUDE.md
echo "edited locally" >edited.sh
echo "tweaked locally" >tweaked-gone.sh
echo "see used.sh" >notes.md
echo "mine" >old/mine.sh
echo "clash of my own" >clash.sh
git add -A && git commit -q -m project && git tag v9.0.0

run() { python3 "$UPDATE" "$@" 2>&1; }

# --- status
out=$(run status)
expect "status: local version" "$out" "1.0.0"
expect "status: newest version" "$out" "1.2.0"
expect "status: newest entry" "$out" "Entry for 1.2.0."
expect "status: entry in between" "$out" "Entry for 1.1.0."
lacks "status: not its own version" "$out" "Entry for 1.0.0."
lacks "status: a project tag is not a skeleton version" "$out" "9.0.0"
[[ "$out" == *"1.2.0."*"1.1.0."* ]] && pass=$((pass + 1)) ||
  { fail=$((fail + 1)); echo "FAIL: status: newest first"; }

sed -i 's/"1.0.0"/"1.2.0"/' .claude/skeleton.json
expect "status: up to date" "$(run status)" "up to date"
git checkout -q .claude/skeleton.json

sed -i 's/"1.0.0"/"0.9.0"/' .claude/skeleton.json
out=$(run status); code=$?
expect "status: untagged local version" "$out" "no tag v0.9.0"
expect "status: untagged stops" "$code" "1"
git checkout -q .claude/skeleton.json

out=$(cd "$skel" && git remote add origin "$skel" && run status); code=$?
expect "status: in the skeleton itself" "$out" "the skeleton itself"
expect "status: in the skeleton stops" "$code" "1"

mkdir "$tmp/bare" && out=$(cd "$tmp/bare" && git init -q . && run status); code=$?
expect "status: no marker" "$out" "No .claude/skeleton.json"
expect "status: no marker stops" "$code" "1"

# --- plan: one path for each class
out=$(run plan 1.1.0)
expect "plan: clean copy" "$out" "copy: keep.sh"
expect "plan: clean add" "$out" "copy: new.sh"
expect "plan: pristine delete" "$out" "delete: gone.sh"
expect "plan: pristine delete in a removed folder" "$out" "delete: old/a.sh"
expect "plan: project changed it" "$out" "ask: edited.sh (the project changed it)"
expect "plan: still named" "$out" "ask: used.sh (still named in notes.md)"
expect "plan: project changed a deleted file" "$out" "ask: tweaked-gone.sh (the project changed it)"
expect "plan: project has its own file there" "$out" "ask: clash.sh (the project has its own file here)"
expect "plan: left behind in a removed folder" "$out" "ask: old/mine.sh (the skeleton removes its folder)"
expect "plan: project-owned" "$out" "merge: CLAUDE.md"
expect "plan: skeleton-only" "$out" "skip: meta/x.md"
lacks "plan: only up to the target" "$out" "later.sh"
expect "plan: up to a later target" "$(run plan 1.2.0)" "copy: later.sh"
out=$(run plan 1.0.0); code=$?
expect "plan: not newer" "$out" "1.0.0 is not newer than 1.0.0"
expect "plan: not newer stops" "$code" "1"
expect "plan: unknown version" "$(run plan 7.0.0)" "no tag v7.0.0"
same_tree=$(git status --porcelain)
expect "plan: changes nothing" "[$same_tree]" "[]"

# --- apply
echo "uncommitted" >>keep.sh
out=$(run apply 1.1.0); code=$?
expect "apply: refuses uncommitted changes" "$out" "uncommitted changes"
expect "apply: refusing stops" "$code" "1"
git checkout -q keep.sh

out=$(run apply 1.1.0)
expect "apply: copies" "$(cat keep.sh new.sh)" "keep 2
new 2"
[ ! -e gone.sh ] && [ ! -e old/a.sh ] && pass=$((pass + 1)) ||
  { fail=$((fail + 1)); echo "FAIL: apply: deletes"; }
expect "apply: merges a project-owned file" "$(cat CLAUDE.md)" "top 2

middle

bottom
project line"
expect "apply: keeps what it asks about" "$(cat edited.sh used.sh tweaked-gone.sh clash.sh old/mine.sh)" "edited locally
used 1
tweaked locally
clash of my own
mine"
[ ! -e meta/x.md ] && pass=$((pass + 1)) ||
  { fail=$((fail + 1)); echo "FAIL: apply: skips skeleton-only"; }
expect "apply: lists the asks" "$out" "ask: edited.sh (the project changed it)"
expect "apply: says what it merged" "$out" "merge: CLAUDE.md"
expect "apply: stages its changes" "$(git diff --cached --name-only)" "keep.sh"
git reset -q --hard

sed -i 's/top 1/top mine/' CLAUDE.md && git commit -q -am "own top line"
out=$(run apply 1.1.0)
expect "apply: a merge conflict is an ask" "$out" "ask: CLAUDE.md (the merge conflicts)"
expect "apply: a conflicting file is left alone" "$(head -1 CLAUDE.md)" "top mine"
git reset -q --hard HEAD~1

# --- check
out=$(run check 1.0.0)
expect "check: an unclaimed change" "$out" "differs: edited.sh"
lacks "check: a claimed file" "$out" "CLAUDE.md"
lacks "check: a file as shipped" "$out" "keep.sh"
lacks "check: skeleton-only" "$out" "meta/"
rm gone.sh
expect "check: a missing file" "$(run check 1.0.0)" "missing: gone.sh"
git checkout -q gone.sh
claim() { sed -i "s|\"project_owned\": \[\"CLAUDE.md\"|&, \"$1\"|" .claude/skeleton.json; }
claim edited.sh && claim tweaked-gone.sh
expect "check: nothing left" "$(run check 1.0.0)" "Matches skeleton 1.0.0."
git checkout -q .claude/skeleton.json

# --- declined: paths the project chose not to take
decline() {
  python3 -c 'import json,sys; p=".claude/skeleton.json"; m=json.load(open(p))
m.setdefault("declined", []).extend(sys.argv[1:]); json.dump(m, open(p, "w"), indent=2)' "$@"
}
decline edited.sh gone.sh clash.sh && git commit -q -am "decline three"
out=$(run plan 1.1.0)
expect "declined: plan skips a changed file" "$out" "skip: edited.sh (the project declined it)"
expect "declined: plan skips a deleted file" "$out" "skip: gone.sh (the project declined it)"
rm gone.sh
out=$(run check 1.0.0)
lacks "declined: check passes over one that differs" "$out" "differs: edited.sh"
lacks "declined: check passes over one that is missing" "$out" "missing: gone.sh"
git checkout -q gone.sh
run apply 1.1.0 >/dev/null
git rm -q used.sh tweaked-gone.sh
out=$(run finish 1.1.0); code=$?
expect "declined: finish done" "$code" "0"
expect "declined: finish writes the version" "$(cat .claude/skeleton.json)" '"version": "1.1.0"'
expect "declined: finish keeps the list" "$(cat .claude/skeleton.json)" '"declined": [
    "edited.sh",
    "gone.sh",
    "clash.sh"
  ]'
git reset -q --hard HEAD~1

# --- finish
run apply 1.1.0 >/dev/null
out=$(run finish 1.1.0); code=$?
expect "finish: refuses while something differs" "$out" "differs: edited.sh"
expect "finish: refusing stops" "$code" "1"
expect "finish: leaves the marker" "$(cat .claude/skeleton.json)" '"version": "1.0.0"'
claim edited.sh && claim clash.sh && git rm -q used.sh tweaked-gone.sh
out=$(run finish 1.1.0); code=$?
expect "finish: done" "$code" "0"
marker_now=$(cat .claude/skeleton.json)
expect "finish: the new version" "$marker_now" '"version": "1.1.0"'
expect "finish: keeps the source" "$marker_now" "\"source\": \"$skel\""
expect "finish: keeps the claims" "$marker_now" '"clash.sh"'
expect "finish: stages the marker" "$(git diff --cached --name-only)" ".claude/skeleton.json"
expect "finish: then up to date with that version" "$(run check 1.1.0)" "Matches skeleton 1.1.0."
git reset -q --hard

echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
