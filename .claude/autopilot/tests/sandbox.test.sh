#!/usr/bin/env bash
# Tests for the sandbox: the setting, the policy, and what runs inside it.
# No network, no cost: srt, bwrap, socat and rg are fakes in bin/.
#
# Run: bash .claude/autopilot/tests/sandbox.test.sh

set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/fixture.sh"

# config <python statement on c>: edits the fixture's config.json.
config() {
  python3 - "$1" <<'EOF'
import json, sys
path = ".claude/autopilot/config.json"
c = json.load(open(path))
exec(sys.argv[1])
json.dump(c, open(path, "w"), indent=2)
EOF
}

# stops_at_load <name> <config edit> <expected message>
stops_at_load() {
  fixture && config "$2"
  autopilot
  same "$1: exit" "$code" 2
  expect "$1" "$out" "$3"
  same "$1: no agent started" "$(calls)" 0
}

# Undecided: no key at all.
fixture && config 'c.pop("sandbox", None)'
autopilot
same "undecided: exit" "$code" 2
expect "undecided" "$out" "This project hasn't decided whether the autopilot runs sandboxed."
expect "undecided: how" "$out" 'Run `/autopilot 001-export` to choose, or set "sandbox" in .claude/autopilot/config.json.'
same "undecided: no worktree" "$([ -e "$work" ] && echo made)" ""
same "undecided: no agent started" "$(calls)" 0

stops_at_load "not a boolean" 'c["sandbox"] = "yes"' "sandbox: must be true or false"
stops_at_load "no network" 'c["sandbox"] = True; c.pop("network", None)' "config: 'network' is missing"
stops_at_load "network not a list" 'c["sandbox"] = True; c["network"] = "pypi.org"' \
  "network: must be a list of strings"
stops_at_load "empty domain" 'c["sandbox"] = True; c["network"] = [""]' \
  "network: every entry must be a non-empty string"
stops_at_load "writable not a list" 'c["sandbox"] = True; c["network"] = []; c["writable"] = "~/.npm"' \
  "writable: must be a list of strings"

# Off: network isn't read, and the run goes on past config.
fixture && config 'c["sandbox"] = False; c.pop("network", None)'
autopilot
expect "off: past config" "$out" "Logs:"

# on [domains] [writable]: a fixture whose runs are sandboxed.
on() {
  fixture
  config "c['sandbox'] = True; c['network'] = [${1:-}]; c['writable'] = [${2:-}]"
}

# policy <file> <python expression on p>: prints it, from the run's file.
policy() {
  python3 - .autopilot/runs/001-export/*/"$1" "$2" <<'EOF'
import json, sys
p = json.load(open(sys.argv[1]))
print(eval(sys.argv[2]))
EOF
}

# The policy, written once the worktree is known. The plan agent stops the run.
on '"pypi.org", "files.pythonhosted.org"' '"~/.npm"' && agent 1 "$BLOCKED"
HOME="$dir/home" autopilot
same "writable: made, or it would stay read-only" "$([ -d "$dir/home/.npm" ] && echo made)" made
common="$dir/app/.git"
temp=$(python3 -c 'import tempfile; print(tempfile.gettempdir())')
deny_read='~/.ssh ~/.aws ~/.azure ~/.config/gcloud ~/.config/gh ~/.gnupg ~/.netrc ~/.git-credentials ~/.npmrc ~/.pypirc ~/.docker ~/.kube ~/.claude ~/.claude.json'
same "srt: writes" "$(policy sandbox-srt.json '" ".join(p["filesystem"]["allowWrite"])')" \
  "$work $common $temp ~/.npm"
same "srt: denied writes" "$(policy sandbox-srt.json '" ".join(p["filesystem"]["denyWrite"])')" \
  "$common/hooks $common/config"
same "srt: denied reads" "$(policy sandbox-srt.json '" ".join(p["filesystem"]["denyRead"])')" "$deny_read"
same "srt: domains" "$(policy sandbox-srt.json 'p["network"]')" \
  "{'allowedDomains': ['pypi.org', 'files.pythonhosted.org'], 'deniedDomains': []}"
same "claude: same files" \
  "$(policy sandbox-claude.json 'p["sandbox"]["filesystem"]')" "$(policy sandbox-srt.json 'p["filesystem"]')"
same "claude: no way out" \
  "$(policy sandbox-claude.json '[p["sandbox"][k] for k in ("enabled", "failIfUnavailable", "allowUnsandboxedCommands")]')" \
  "[True, True, False]"
same "claude: strict domains" "$(policy sandbox-claude.json 'p["sandbox"]["network"]')" \
  "{'allowedDomains': ['pypi.org', 'files.pythonhosted.org'], 'strictAllowlist': True}"
same "claude: tokens withheld" \
  "$(policy sandbox-claude.json '" ".join(v["name"] for v in p["sandbox"]["credentials"]["envVars"] if v["mode"] == "deny")')" \
  "GH_TOKEN GITHUB_TOKEN ANTHROPIC_API_KEY AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN"
rules=$(policy sandbox-claude.json '"\n".join(p["permissions"]["deny"])')
expect "claude: Read denied" "$rules" "Read(~/.ssh/**)"
expect "claude: Edit denied" "$rules" "Edit(~/.claude.json)"
expect "claude: hooks not editable" "$rules" "Edit(/$common/hooks/**)"
expect "claude: config not editable" "$rules" "Edit(/$common/config)"

# Agents get the policy as settings.
expect "agents: settings" "$(cat "$fake/1.args")" \
  "--settings $(ls "$PWD"/.autopilot/runs/001-export/*/sandbox-claude.json)"

# Every project command the runner runs goes through srt; its own auth
# checks don't, and tokens stay outside.
on && writes 1 && agent 2 "$PASS" && builds 3
printf '%s\n' '- Lint: `echo linted`' '- E2E: `fake-e2e`' >>CLAUDE.md && commit x && git push -q origin main
config 'c["setup"] = "echo set up"'
GH_TOKEN=secret autopilot
srt_log=$(cat "$fake/srt.log")
same "runner: reaches the PR" "$code" 0
srt_file=$(ls "$PWD"/.autopilot/runs/001-export/*/sandbox-srt.json)
for command in "echo set up" "sh check.sh && fake-e2e" "echo linted" "sh src/export.sh" "python3 "; do
  expect "runner: $command in srt" "$srt_log" "settings=$srt_file gh=[] cmd=$command"
done
same "runner: no auth check in srt" "$(grep -c "auth status" <<<"$srt_log")" 0
UNSANDBOXED='This run was not sandboxed (`"sandbox": false` in `.claude/autopilot/config.json`).'
same "on: the PR doesn't say unsandboxed" "$(grep -c "not sandboxed" "$(tail -1 "$fake/pr")")" 0
expect "on: run.md says so" "$(cat .autopilot/runs/001-export/*/run.md)" "sandbox: on, policy in $srt_file"

# A failure the sandbox may have caused says so; an ordinary one doesn't.
REFUSED="echo \"touch: cannot touch '/home/u/.cache/x': Read-only file system\"; echo 'URLError: Tunnel connection failed: 403 host is not on the allow list'; exit 1"
on && config "c['setup'] = '''$REFUSED'''"
autopilot
same "refused: stops" "$code" 1
expect "refused: quotes the write" "$out" "The sandbox may have refused these:
touch: cannot touch '/home/u/.cache/x': Read-only file system
URLError: Tunnel connection failed: 403 host is not on the allow list"
expect "refused: says what to change" "$out" 'add the host to "network" or the path to "writable" in .claude/autopilot/config.json'
on && config "c['setup'] = 'echo expected response 200, got response 403; exit 1'"
autopilot
same "ordinary failure: no note" "$(grep -c "may have refused" <<<"$out")" 0
fixture && config "c['setup'] = '''$REFUSED'''"
autopilot
same "refused, off: no note" "$(grep -c "may have refused" <<<"$out")" 0

# A setup that loops on a refused host, as npm does: stopped in seconds, and
# the same command can be run again.
on && config "c['setup'] = 'sleep 60'" && echo '1000 registry.npmjs.org' >"$fake/refuse"
for attempt in first second; do
  SECONDS=0
  autopilot
  same "loop, $attempt run: stops in seconds" "$code $([ "$SECONDS" -lt 15 ] && echo soon)" "1 soon"
  expect "loop, $attempt run: at setup" "$out" "\`sleep 60\` exited -9"
  expect "loop, $attempt run: names the host" "$out" "The sandbox refused these hosts: registry.npmjs.org."
  expect "loop, $attempt run: and the key" "$out" 'add them to "network" in .claude/autopilot/config.json'
  same "loop, $attempt run: worktree clean" "$(git -C "$work" status --porcelain)" ""
done

# Off: the PR and run.md say so.
fixture && writes 1 && agent 2 "$PASS" && builds 3
autopilot
same "off: reaches the PR" "$code" 0
expect "off: the PR says so" "$(cat "$(tail -1 "$fake/pr")")" "$UNSANDBOXED"
expect "off: run.md says so" "$(cat .autopilot/runs/001-export/*/run.md)" "sandbox: off"

# without <tool>: a PATH with everything this test needs but that tool.
without() {
  local bin="$dir/without-$1"
  mkdir -p "$bin"
  for found in "$HERE"/bin/* /usr/local/bin/* /usr/bin/* /bin/*; do
    name=${found##*/}
    [ "$name" = "$1" ] || [ -e "$bin/$name" ] || ln -s "$found" "$bin/$name"
  done
  echo "$bin"
}

# A sandboxed run needs its tools, and stops before the worktree without one.
for tool in srt bwrap socat rg; do
  on && PATH=$(without $tool) autopilot
  same "missing $tool: stops" "$code" 1
  expect "missing $tool: names it" "$out" "the sandbox needs $tool, which isn't installed"
  expect "missing $tool: how" "$out" 'or set "sandbox": false in .claude/autopilot/config.json'
  same "missing $tool: no worktree" "$([ -e "$work" ] && echo made)" ""
done
on && PATH=$(without srt) autopilot
expect "missing srt: install line" "$out" "npm i -g @anthropic-ai/sandbox-runtime"
on && PATH=$(without bwrap) autopilot
expect "missing bwrap: install line" "$out" "sudo apt-get install bubblewrap socat ripgrep"

# The same check, for the /autopilot skill.
fixture
same "check: all there" "$(python3 .claude/autopilot/sandbox.py; echo "exit $?")" "exit 0"
checked=$(PATH=$(without socat) python3 .claude/autopilot/sandbox.py; echo "exit $?")
expect "check: names socat" "$checked" "the sandbox needs socat, which isn't installed"
expect "check: exit" "$checked" "exit 1"

# Off: no policy at all.
fixture && agent 1 "$BLOCKED"
PATH=$(without srt) autopilot
same "off: no tools needed" "$(grep -c "the sandbox needs" <<<"$out")" 0
same "off: no policy" "$(ls .autopilot/runs/001-export/*/ | grep -c sandbox)" 0
same "off: no settings" "$(grep -c -- --settings "$fake/1.args")" 0
same "off: nothing through srt" "$([ -e "$fake/srt.log" ] && echo some)" ""

finish
