#!/usr/bin/env bash
# Prints every numbered stream and its state, one per line, tab-separated:
#
#   <slug>  done
#   <slug>  in progress  <stage, read off its branch>  [waiting for <slugs>]
#   <slug>  not started  ready | waiting for <slugs>
#
# and, for a split document (brief/split-<name>.md) with nothing left to do:
#
#   split-<name>  finished  brief/split-<name>.md
#
# and, for problems that a merged branch found and nobody has decided on:
#
#   found-<branch>  undecided  brief/found-<branch>.md
#
# What a stream waits for is the `needs: [<slug>, <slug>]` line in its brief's
# frontmatter, minus the streams that are done. A need that names no stream, or
# a line that isn't a one-line list, is shown as such and never counts as met.
#
# Derived from git alone, never from a status field: a plan on the default
# branch means the stream merged (done); otherwise a branch named for the
# slug means it is in progress; otherwise its brief is waiting on the default
# branch (not started). Done is checked first because a squash-merged branch
# still looks unmerged to git.
#
# Reads local refs only — run `git fetch origin` first for an up-to-date
# answer. The SessionStart hook calls this without fetching, to stay fast.
#
# Run: bash .claude/skills/sdlc/streams.sh [ref]
# With a ref, that is read as the default branch: `streams.sh HEAD` on a
# backlog branch checks its briefs before they merge.

set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

base=${1:-origin/HEAD}
if ! git rev-parse -q --verify "$base" >/dev/null; then
  base=$(git for-each-ref --format='%(refname:short)' \
    refs/heads/main refs/heads/master | head -1)
fi
[ -n "$base" ] || exit 0

slugs() {
  git ls-tree --name-only "$base" brief/ \
    | sed -nE 's#^brief/([0-9]{3}-.+)\.md$#\1#p'
  git for-each-ref --format='%(refname:short)' refs/heads refs/remotes/origin \
    | sed -nE 's#^(origin/)?([0-9]{3}-.+)$#\2#p'
}

# The local branch if there is one, else the remote one; empty if neither.
branch_of() {
  git rev-parse -q --verify "refs/heads/$1" >/dev/null && { echo "$1"; return; }
  git rev-parse -q --verify "refs/remotes/origin/$1" >/dev/null && echo "origin/$1"
  return 0
}

# Same rules as session-start-check.sh, read off a ref instead of the working
# tree — so a build in progress in another worktree shows as Stage 3 until its
# code is committed, and while its tip is a step's Red: (failing test) commit.
stage_of() {
  ref=$1 slug=$2
  plan="plans/$slug.plan.md"
  if ! git cat-file -e "$ref:brief/$slug.md" 2>/dev/null; then
    echo "Stage 1 (Brief)"; return
  fi
  if ! git cat-file -e "$ref:$plan" 2>/dev/null; then
    echo "Stage 2 (Plan)"; return
  fi
  plan_commit=$(git log --diff-filter=A --format=%H -1 "$ref" -- "$plan")
  if [ -n "$(git log --format=%H -1 "$plan_commit..$ref" -- . \
    ':(exclude)brief' ':(exclude)plans')" ] \
    && ! git log -1 --format=%s "$ref" | grep -q '^Red:'; then
    echo "Stage 4 (Ship)"
  else
    echo "Stage 3 (Build)"
  fi
}

is_done() {
  git cat-file -e "$base:plans/$1.plan.md" 2>/dev/null
}

is_known() {
  git cat-file -e "$base:brief/$1.md" 2>/dev/null || [ -n "$(branch_of "$1")" ]
}

# The slugs in the needs line of brief $2 at ref $1, one per line; "unreadable"
# if it isn't a one-line list; nothing without one.
needs_of() {
  git show "$1:brief/$2.md" 2>/dev/null \
    | awk 'NR == 1 { if (!/^---/) exit; next } /^---/ { exit } /^needs:/' \
    | sed -E 's/^needs: *\[(.*)\] *$/\1/; s/^needs:.*/unreadable/' \
    | tr ',' '\n' | sed -E 's/^ +//; s/ +$//; /^$/d'
}

# "waiting for <slugs>", or nothing when every need is met.
waits_of() {
  waits=""
  while read -r need; do
    [ -n "$need" ] || continue
    if [ "$need" = unreadable ]; then
      need="an unreadable needs line"
    elif is_done "$need"; then
      continue
    elif ! is_known "$need"; then
      need="$need (no such stream)"
    fi
    waits="${waits:+$waits, }$need"
  done <<<"$(needs_of "$1" "$2")"
  [ -z "$waits" ] || echo "waiting for $waits"
}

slugs | sort -u | while read -r slug; do
  if is_done "$slug"; then
    printf '%s\tdone\n' "$slug"
    continue
  fi
  ref=$(branch_of "$slug")
  waits=$(waits_of "${ref:-$base}" "$slug")
  if [ -n "$ref" ]; then
    printf '%s\tin progress\t%s (%s)' "$slug" "$(stage_of "$ref" "$slug")" "$ref"
    [ -z "$waits" ] || printf '\t%s' "$waits"
    echo
  else
    printf '%s\tnot started\t%s\n' "$slug" "${waits:-ready}"
  fi
done

# The first column of the table under "## Streams", without the header rows.
split_rows() {
  git show "$base:$1" \
    | awk '/^## / { on = /^## Streams *$/ } on && /^\|/ && ++row > 2' \
    | sed -E 's/^\| *`?([^|`]*[^|` ])`? *\|.*/\1/'
}

# A row that isn't a done stream, such as a "later" one, keeps a split open.
is_finished() {
  rows=$(split_rows "$1")
  [ -n "$rows" ] || return 1
  while read -r row; do
    is_done "$row" || return 1
  done <<<"$rows"
}

git ls-tree --name-only "$base" brief/ \
  | sed -nE 's#^brief/(split-.+)\.md$#\1#p' \
  | while read -r split; do
    if is_finished "brief/$split.md"; then
      printf '%s\tfinished\tbrief/%s.md\n' "$split" "$split"
    fi
  done

git ls-tree --name-only "$base" brief/ \
  | sed -nE $'s#^brief/(found-.+)\\.md$#\\1\tundecided\t&#p'
