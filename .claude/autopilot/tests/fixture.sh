# Sourced by the tests of run.py: a throwaway project and what its agents do,
# with a fake `claude` and `gh` (bin/).
# shellcheck shell=bash

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SOURCE="$(cd "$HERE/../../.." && pwd)"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export PATH="$HERE/bin:$PATH" PYTHONDONTWRITEBYTECODE=1
export GIT_CONFIG_GLOBAL="$tmp/gitconfig" GIT_CONFIG_SYSTEM=/dev/null
git config --file "$GIT_CONFIG_GLOBAL" user.email t@example.com
git config --file "$GIT_CONFIG_GLOBAL" user.name t
git config --file "$GIT_CONFIG_GLOBAL" init.defaultBranch main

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

# same <name> <text> <expected text>
same() { expect "$1" "[$2]" "[$3]"; }

brief() {
  printf -- '---\nslug: %s\n---\n\n# Export\n\n## Problem\n\nNo export.\n\n' "$1"
  printf '## What done looks like\n\n1. `export` prints a <slug>.\n'
}

# A plan that passes every gate. $1: the file it changes.
plan() {
  cat <<EOF
---
brief: brief/001-export.md
---

# Export — Plan

## Affected files

- \`${1:-src/export.sh}\` — prints the export

## Work order

1. Print it — test: export_prints
2. Tidy up the
   helper — test: none: no behaviour change

## Assumptions

None

## Tests

- New: export_prints

## Docs

None — no documented area changes

## Proof

1. \`sh src/export.sh\` — prints a,b
EOF
}

commit() { git add -A && git commit -q -m "$1"; }

# fixture: a bootstrapped project with a merged brief, and its origin.
# Leaves the shell in it; $work is its stream's worktree, $fake the fakes' dir. It
# has no docs/, so the docs stage has nothing to do.
fixture() {
  dir=$(mktemp -d -p "$tmp")
  fake="$dir/fake" work="$dir/app-001-export"
  mkdir -p "$fake" "$dir/app/.claude" && cd "$dir/app" || exit 1
  cp -r "$SOURCE/.claude/autopilot" .claude/
  # The tests' own config, not the project's: a project's setup would run here.
  cp "$HERE/config.json" .claude/autopilot/config.json
  rm -r .claude/autopilot/tests
  mkdir -p .claude/skills/document .claude/skills/sdlc
  cp "$SOURCE/.claude/skills/sdlc/streams.sh" .claude/skills/sdlc/
  cp "$SOURCE/.claude/skills/document/doc-check.py" .claude/skills/document/
  touch .claude/.bootstrapped
  mkdir brief plans
  cp "$SOURCE/brief/TEMPLATE.md" brief/
  cp "$SOURCE/plans/TEMPLATE.plan.md" plans/
  brief 001-export >brief/001-export.md
  echo '- Test: `sh check.sh` — the gate before a PR' >CLAUDE.md
  cat >check.sh <<'EOF'
for t in ${1:-tests}/*.sh; do
  [ ! -e "$t" ] || sh "$t" || exit 1
done
echo checked
EOF
  echo '.autopilot/' >.gitignore
  git init -q . && commit init
  git init -q --bare ../origin.git
  git remote add origin "$dir/origin.git"
  git push -q origin main && git remote set-head origin main
}

# agent <call> <report> [script]: what the fake claude does on that call.
agent() {
  echo "$2" >"$fake/$1.report"
  if [ -n "${3:-}" ]; then echo "$3" >"$fake/$1.do"; fi
}

DONE='{"status": "done", "reason": ""}'
BLOCKED='{"status": "blocked", "reason": "stop here"}'
PASS='{"verdict": "PASS", "findings": [], "found": []}'
CLEAN='{"important": [], "nits": [], "found": []}'

# writes <call> [script]: the agent commits a good plan, then runs the script.
writes() {
  plan >"$fake/plan"
  agent "$1" "$DONE" "cp '$fake/plan' plans/001-export.plan.md
git add -A; git commit -qm plan
${2:-}"
}

# The commits of a good build of that plan, as shell scripts.
RED="mkdir -p tests src; echo '[ \"\$(sh src/export.sh)\" = a,b ]' >tests/export.sh
echo : >src/export.sh; git add -A; git commit -qm 'Red: export prints' -m 'Step: 1'"
GREEN="echo 'echo a,b' >src/export.sh; git commit -qam 'Print it' -m 'Step: 1'"
PLAIN="echo '# tidy' >>src/export.sh; git commit -qam 'Tidy up' -m 'Step: 2'"

# approves <call>: the verifier passes the branch, and the review after it.
approves() {
  agent "$1" "$PASS"
  agent $(($1 + 1)) "$CLEAN" && echo review >"$fake/$(($1 + 1)).skills"
}

# builds <call>: from that call on, the agent builds the plan without fault,
# and it is approved.
builds() {
  builds_only "$1"
  approves $(($1 + 3))
}
builds_only() {
  echo simple-code >"$fake/$1.skills"
  agent "$1" "$DONE" "$RED"
  agent $(($1 + 1)) "$DONE" "$GREEN"
  agent $(($1 + 2)) "$DONE" "$PLAIN"
}

# change_plan <call> <sed script>: the agent commits an edit to its plan.
change_plan() { agent "$1" "$DONE" "sed -i '$2' plans/001-export.plan.md; git commit -qam fix"; }

# autopilot [slug]: runs it. Sets out and code.
autopilot() {
  out=$(FAKE_DIR="$fake" CLAUDE_CONFIG_DIR="$dir/claude" \
    FAKE_REPLAY="${FAKE_REPLAY:-$(printf 'start %.0s' {1..20})}" \
    python3 .claude/autopilot/run.py "${1:-001-export}" 2>&1)
  code=$?
}

# terminated <file>: a run that gets SIGTERM once the file is there, as when
# Claude Code stops a background task. Sets out and code.
terminated() {
  FAKE_DIR="$fake" CLAUDE_CONFIG_DIR="$dir/claude" FAKE_REPLAY=interrupted FAKE_DEAF=1 \
    python3 .claude/autopilot/run.py 001-export >"$dir/out" 2>&1 &
  until [ -e "$1" ] || ! kill -0 $! 2>/dev/null; do sleep 0.05; done
  kill -TERM $!
  wait $!
  code=$? out=$(cat "$dir/out")
}

# alive <file with a pid>: whether that process still runs.
alive() { kill -0 "$(cat "$1")" 2>/dev/null && echo alive; }

P=plans/001-export.plan.md
FOUND=brief/found-001-export.md
# FINDS: the agent also notes a problem the stream didn't cause.
FINDS="echo '- old bug' >>$FOUND; git add $FOUND"
subjects() { git -C "$work" log --reverse --format=%s main..HEAD | paste -sd '|'; }
patch() { cat .autopilot/runs/001-export/*/set-aside.patch; }
gate_log() { cat .autopilot/runs/001-export/*/gates.jsonl; }

# planned [line for CLAUDE.md]: a fixture whose stream has a plan. Call 1 is
# the plan's check.
planned() {
  fixture
  if [ -n "${1:-}" ]; then
    echo "$1" >>CLAUDE.md && commit x && git push -q origin main
  fi
  git worktree add -q "$work" -b 001-export
  plan >"$work/$P"
  git -C "$work" add -A && git -C "$work" commit -qm plan
  agent 1 "$PASS"
}

# by_hand <script>: commits made in the stream's worktree before a run.
by_hand() { (cd "$work" && eval "$1"); }

calls() { find "$fake" -name '*.args' | wc -l; }
set_config() { sed -i "$1" .claude/autopilot/config.json; }

finish() {
  printf '\n%s passed, %s failed\n' "$pass" "$fail"
  [ "$fail" -eq 0 ]
}
