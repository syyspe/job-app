#!/usr/bin/env bash
# Tests for what run.py checks before it starts an agent. No network, no cost.
#
# Run: bash .claude/autopilot/tests/preflight.test.sh

set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/fixture.sh"

# stops <name> <expected message>
stops() {
  autopilot
  same "$1: stops" "$code" 1
  expect "$1" "$out" "$2"
  same "$1: no agent started" "$(calls)" 0
}
publish() { commit x && git push -q origin main; }

fixture && FAKE_LOGGED_OUT=1 stops "claude logged out" '`claude auth status` exited 1'
fixture && FAKE_GH_LOGGED_OUT=1 stops "gh logged out" '`gh auth status` exited 1'
fixture && git remote rm origin
stops "no origin" "no remote named origin"
fixture && git remote set-head origin -d
stops "unknown default branch" "git remote set-head origin --auto"
fixture && git rm -q .claude/.bootstrapped && publish
stops "not bootstrapped" "run /bootstrap"
fixture && git rm -q brief/001-export.md && publish
stops "no brief" "brief/001-export.md isn't committed on origin/HEAD"
fixture && cp brief/TEMPLATE.md brief/001-export.md && publish
stops "unfilled brief" "still has template text:
slug: <slug>"
needs() { sed -i "2i needs: [$1]" brief/001-export.md; }
fixture && needs 002-other && brief 002-other >brief/002-other.md && publish
stops "unmet need" "001-export is waiting for 002-other"
fixture && needs 002-typo && publish
stops "unknown need" "waiting for 002-typo (no such stream)"
fixture && git checkout -q -b 001-export && needs 002-typo && commit needs && git checkout -q main
stops "unmet need on the stream's branch" "waiting for 002-typo"
fixture && needs 002-typo
for n in {100..299}; do echo x >"brief/$n-a-brief-that-waits-its-turn.md"; done
publish
stops "unmet need among many streams" "waiting for 002-typo"
fixture && needs 002-other && echo plan >plans/002-other.plan.md && publish
autopilot
expect "met need: goes on" "$(gate_log)" "the streams it needs are done"
expect "met need: starts an agent" "$(calls)" 1
fixture && git checkout -q -b 001-export
stops "branch in use" "branch 001-export is checked out in $dir/app"
fixture && git worktree add -q "$work" -b 001-export && echo x >"$work/mine"
stops "dirty worktree" "commit or discard these in $work:
?? mine"
same "dirty worktree: kept" "$(cat "$work/mine")" x
fixture && git worktree add -q "$work" -b 001-export && cd "$work"
stops "started in the worktree" "start the autopilot from $dir/app"
fixture && git worktree add -q "$work" -b 001-export && rm -r "$work"
stops "deleted worktree" "git worktree prune"
fixture && echo '- Test: `<test command>`' >CLAUDE.md && publish
stops "no test command" "CLAUDE.md has no test command"
fixture && echo 'echo broken; exit 3' >check.sh && publish
stops "red tests" '`sh check.sh` exited 3:
broken'
fixture && echo 'echo x >report' >check.sh && publish
stops "tests that leave files" "ignore them in .gitignore:
?? report"
fixture && echo '- Lint: `echo untidy; exit 5`' >>CLAUDE.md && publish
stops "failing lint" '`echo untidy; exit 5` exited 5:
untidy'
fixture && set_config 's/"setup": ""/"setup": "exit 4"/'
stops "failing setup" '`exit 4` exited 4'

fixture && mkdir -p .autopilot/runs/001-export
exec 9>.autopilot/runs/001-export/lock && flock 9
stops "a second run" "already running on this stream"
exec 9>&-

fixture && autopilot ../x
same "not a slug" "$code" 2
expect "not a slug: usage" "$out" "usage:"
fixture && set_config 's/"setup"/"stup"/' && autopilot
same "bad config" "$code" 2
expect "bad config: says where" "$out" "config: 'setup' is missing"

fixture && set_config 's/"setup": ""/"setup": "", "cleanup": true/' && autopilot
expect "bad cleanup: says where" "$code $out" "2 cleanup: must be a string"

# --- A brief on its own branch, pushed but not merged; and a setup command.
fixture && set_config 's/"setup": ""/"setup": "echo ready >.autopilot"/'
echo '.autopilot' >.gitignore && echo 'cat .autopilot' >check.sh && publish
git checkout -q -b 003-late && brief 003-late >brief/003-late.md && commit brief
git push -q origin 003-late && git checkout -q main && git branch -q -D 003-late
agent 1 "$BLOCKED"
autopilot 003-late
expect "finds the brief on origin's branch" "$out" "stop here"
expect "setup runs before the tests" "$(cat .autopilot/runs/003-late/*/gates.jsonl)" '"output": "ready"'

# --- SIGTERM while a command of the project's runs.
fixture && set_config 's/"setup": ""/"setup": "echo $$ >..\/pid; sleep 60"/'
terminated "$dir/pid"
same "SIGTERM: stops" "$code" 1
expect "SIGTERM: says who stopped it" "$out" "Stopped by the user."
expect "SIGTERM: in run.md too" "$(cat .autopilot/runs/001-export/*/run.md)" "Stopped by the user."
same "SIGTERM: the command is gone" "$(alive "$dir/pid")" ""

finish
