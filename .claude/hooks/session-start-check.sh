#!/usr/bin/env bash
# SessionStart hook, two jobs:
#
#   1. Unconfigured clone (no .claude/.bootstrapped) — push the session into
#      the bootstrap skill.
#   2. Configured repo — report where the current branch stands in the loop
#      and what the next action is. The stage is derived from the artifact
#      chain itself — which of brief/plan are committed in HEAD for the
#      branch slug, and whether code has landed since the plan commit —
#      never from separate state and never from an approval flag. Every
#      boundary is computable here; the sdlc skill says why that constraint
#      drives where verification sits.
#
# Both paths only inject context — this hook never blocks anything, and any
# probe that can't run (no git, missing dirs) falls back to silence.

set -euo pipefail
cd "$CLAUDE_PROJECT_DIR" 2>/dev/null || exit 0

if [ ! -f .claude/.bootstrapped ]; then
  cat <<'EOF'
{"hookSpecificOutput": {"hookEventName": "SessionStart", "additionalContext": "This is an unconfigured clone of the ai-sdlc-skeleton (no .claude/.bootstrapped marker). Start the bootstrap flow immediately in your first message: a one-line intro plus the first question (project name and purpose) in the same message — don't ask permission to begin, and don't bundle further questions in with it. Follow .claude/skills/bootstrap/SKILL.md exactly: one question at a time, waiting for each reply, including its tech-stack scaffolding step."}}
EOF
  exit 0
fi

HOWTO="Orientation, not a script to recite: if the user opens with something \
open-ended (what next, let's continue, hi), lead with the stage and next \
action in at most two lines. Otherwise hold this as context and answer what \
was asked. Rules and reasoning: the sdlc skill."

emit() {
  MSG="$1" python3 -c 'import json, os
print(json.dumps({"hookSpecificOutput": {
    "hookEventName": "SessionStart",
    "additionalContext": os.environ["MSG"],
}}))'
  exit 0
}

committed() {
  git cat-file -e "HEAD:$1" 2>/dev/null
}

checklist_line() {
  if committed "$1"; then
    printf '  [x] %s\n' "$1"
  else
    printf '  [ ] %s\n' "$1"
  fi
}

slug=$(git rev-parse --abbrev-ref HEAD 2>/dev/null) || exit 0
[ -n "$slug" ] || exit 0

case "$slug" in
  main | master | HEAD)
    emit "Loop status: on the default branch ($slug) — no work stream checked out.

Next: Stage 1 (Brief). Pick a slug — next sequence number plus a short
kebab-case name, e.g. 007-csv-export (the sdlc skill says how to number it) —
run git checkout -b <slug>, then write brief/<slug>.md from brief/TEMPLATE.md.

$HOWTO"
    ;;
esac

brief="brief/$slug.md"
plan="plans/$slug.plan.md"

if [ ! -f "$brief" ] && [ ! -f "$plan" ] && [ ! -d brief ]; then
  exit 0  # not a skeleton layout (or the dirs were removed) — say nothing
fi

# Has code landed since the plan was committed? Dated from the commit that
# ADDED the plan, not the last one to touch it — a build session is told to
# amend the plan in the same commit as the code it drifted from, and dating
# from that would hide the very code it's meant to detect.
code=""
if [ -f "$plan" ]; then
  plan_commit=$(git log --diff-filter=A --format=%H -1 -- "$plan" 2>/dev/null)
  if [ -n "$plan_commit" ]; then
    code=$(git log --format=%H "$plan_commit"..HEAD -- . \
      ':(exclude)brief' ':(exclude)plans' 2>/dev/null)
  fi
fi

chain=$(
  checklist_line "$brief"
  checklist_line "$plan"
  if [ -n "$code" ]; then
    printf '  [x] code committed\n'
  else
    printf '  [ ] code committed\n'
  fi
)

# One imperative per state. The reasoning behind each lives in the sdlc skill,
# which HOWTO points at — repeating it here is what let the two drift apart.
if ! committed "$brief" && [ -f "$brief" ]; then
  stage="Stage 1 (Brief) — brief written, not committed."
  next="commit $brief. That commit ends the stage."
elif ! committed "$brief"; then
  stage="Stage 1 (Brief) — not started."
  next="write $brief from brief/TEMPLATE.md, interviewing the user one question
at a time, then commit it. That commit ends the stage. Full instructions:
.claude/skills/sdlc/stages/1-brief.md"
elif ! committed "$plan" && [ -f "$plan" ]; then
  stage="Stage 2 (Plan) — plan written, not committed."
  next="commit $plan BEFORE any code. That commit ends the stage. Full
instructions: .claude/skills/sdlc/stages/2-plan.md"
elif ! committed "$plan"; then
  stage="Stage 2 (Plan) — brief committed, no plan yet."
  next="call the EnterPlanMode tool now, as your first action. Read $brief and
iterate, then write $plan from plans/TEMPLATE.plan.md and commit it BEFORE any
code. Full instructions: .claude/skills/sdlc/stages/2-plan.md"
elif [ -n "$(git status --porcelain 2>/dev/null)" ]; then
  stage="Stage 3 (Build) — plan committed, work in progress."
  next="finish $plan's work order, red-green-refactor: each step's failing test
in a Red: commit, then its code. If the implementation departed from the plan,
update $plan in the same commit. The last step's code commit ends the stage.
Full instructions: .claude/skills/sdlc/stages/3-build.md"
elif [ -z "$code" ]; then
  stage="Stage 3 (Build) — plan committed, no code yet."
  next="implement $plan's work order one step at a time, red-green-refactor:
commit each step's failing test (subject Red: ...) before its code. simple-code
applies from the first line. The last step's code commit ends the stage.
Full instructions: .claude/skills/sdlc/stages/3-build.md"
elif git log -1 --format=%s 2>/dev/null | grep -q '^Red:'; then
  stage="Stage 3 (Build) — a step's failing test is committed, its code isn't."
  next="make the last Red: commit's test pass without editing it, refactor,
commit the code, then carry on with $plan's work order. The last step's code
commit ends the stage. Full instructions: .claude/skills/sdlc/stages/3-build.md"
else
  stage="Stage 4 (Ship) — code committed since the plan."
  next="read .claude/skills/sdlc/stages/4-ship.md and run its steps in order."
fi

emit "Loop status — branch: $slug

$chain

$stage
Next: $next

$HOWTO"
