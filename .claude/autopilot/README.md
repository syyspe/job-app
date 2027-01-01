# The autopilot

`run.py` takes a stream from its committed brief to an open draft PR without a
person in the loop. How to use it is in the repo's `README.md` and the
`autopilot` skill; this file is for whoever changes it or wants to know why a
run stopped.

It builds any kind of change, not one repeated kind: the brief is the route,
and its bounds are the run's bounds. What makes an unattended run reliable is
the procedure around it: `/autopilot` first checks that the brief leaves
nothing to ask, a fresh session checks the plan against the brief, and the
build stops at every checkpoint for gates it can't argue with. When a run
reaches something those checks don't allow, it stops and hands control back.
So a well-bounded brief matters more than a familiar kind of task.

It was called the software factory before, which is the name older commits
and repos not yet synced with this one still use.

```
python3 .claude/autopilot/run.py 007-csv-export
```

- **In:** a committed `brief/<slug>.md`, always written with the user.
- **Out:** a PR the user reviews and merges, or a stopped run that says which
  gate or limit stopped it and how to continue. The autopilot never merges.
- **In between:** no questions. An agent that can't go on returns `blocked`
  with a reason, and the run stops. An agent that had to assume something
  writes it in the plan's Assumptions section, which the PR body repeats.
- The interactive process stays as it is. Both use the same stage files,
  artifacts and commit rules, so a stream can move between them at any
  commit: take over a stopped run by hand, or hand a planned stream over.

## The runner decides, the agents work

`run.py` is plain Python (standard library only; python3 is already a
prerequisite). It picks the next stage, starts the agent, runs the gates and
stops the run. No model decides whether a gate passed. A gate reads git, an
exit code or the session log, never an agent's claim. The exception is
judgement (is the plan sound, does the diff match it), which goes to a
separate agent with fresh context.

The state stays where it is today, in the commits on the branch. Running the
same command again continues from the last commit that passed its gates. The
run directory is a log, never state. One consequence: a passed plan check
isn't recorded anywhere, so it runs again until code has landed on the plan.
Verify and review run again on every run for the same reason.

## Started from a session, or in a terminal

`/autopilot` offers to start the run as a background task of its session. The
run is the same one: the session only reads its output, through `updates.py`,
which prints a line when the stage or the build's step changes, and each failed
gate. When the run ends, the session passes on what is left to do, or settles
why it stopped.

There are two ways to stop a run:

- **Ctrl-C** interrupts the agent and waits up to 30 seconds for its result, so
  the turn's cost is logged.
- **SIGTERM**, which Claude Code sends to stop a background task, kills the
  agent at once, because SIGKILL follows (fact 31). `run.md` is written, but
  the cut-off turn has only its tokens, no cost.

## Gates inside a stage: stop, check, resume

A session ends its turn at each checkpoint. The runner checks, then resumes
the *same* session with the result (`claude -p --resume <id>`): "gate passed,
go to green", or "gate failed: <output>, fix it". The agent keeps its
context, and it can't get past a gate by ignoring it.

This is preferred over hooks for ordering rules such as red-before-code. A
hook on Edit/Write misses files written through Bash, and can't tell an
allowed stub from an implementation. Checking the commit catches both.
Existing hooks keep running as guardrails.

## Stages and gates

| Stage | Agent | Gates, checked by the runner |
|---|---|---|
| Preflight | none | `config.json` says whether to sandbox (before anything else; `run.py` exits 2 without it); with the sandbox on, its tools are installed; repo bootstrapped; brief committed, with no template placeholders; every stream in its `needs` done; worktree clean; setup command works; test command set and green, with E2E if set (red, when the build continues after a `Red:` commit), lint passes too, and neither leaves files behind; `claude` and `gh` authenticated; the stream has no open or merged PR; origin would take a push of the branch; no other run on this slug |
| Plan | `autopilot-plan` | Plan committed and the only file changed, but for the found file (below); required sections present, no placeholders; the Work order's steps are numbered 1, 2, 3 and each says `test:`; the Proof section says None, or each entry gives a command or an `e2e` test in backticks or says None, and an `e2e` test has an E2E command to run it; no overlap with another stream's Affected files, unless the brief's Related streams names that stream |
| Plan check | `autopilot-plan-check` (fresh, read-only) | Verdict PASS. It stands in for the user approving `ExitPlanMode`: does the plan cover each item of the brief's "What done looks like", and can it be built from the file alone |
| Build: red, per step | `autopilot-build` | One new commit, subject `Red:`; it touches tests, by `test_files` in `config.json` (plus stubs, which are listed in the log); **the runner runs the tests and they fail** |
| Build: green, per step | same session | Code committed, tree clean; **the runner runs the tests and they pass** (Test, then E2E if `CLAUDE.md` has it); lint passes; test files unchanged since `Red:`, or the commit message says why in a `Test-change:` line |
| Build: every checkpoint | same session | Required skills were loaded; each commit has the step's `Step:` line; the plan's Work order and Proof section and `CLAUDE.md`'s Test, Lint and E2E commands are unchanged |
| Sync | none | Before verify and again before the docs, if the default branch has moved: the branch is rebased onto it, or merged with it once it has been pushed; then setup, tests and lint pass again |
| Proof | none | `proof.py` runs each command of the plan's Proof section with `sh -c` in the worktree, 5 minutes at most, and writes stdout, stderr and exit codes to `proof.html`. For its `e2e` entries it runs `CLAUDE.md`'s E2E command once, asking each test runner for a report without changing the command: Playwright's JSON reporter (`PW_TEST_REPORTER`), whose image attachments of each named test go on the page, or, for pytest-playwright 0.10.0 or later (`pytest_proof.py`), a screenshot of each test's last screen and a JUnit report naming it (`PYTEST_ADDOPTS`). When those tests pass, `before.py` runs them again in a temporary worktree at the branch's merge-base with the default branch, with the branch's E2E files (by `e2e_files` in `config.json`) on top, the ones it deletes removed, and `setup` run first, and pairs the shots by screen name ("last screen" for pytest): before and after, side by side, or "new" for a screen the old code didn't reach. A test failing there is expected and gates nothing. An E2E run that stops before any test, on either code, is reported as that, with the end of its output. `"before_after": false` in `config.json` turns this off; it doubles the E2E time of each proof. Every command exits 0 and prints something, since a silent one shows the reader nothing; every named test passes and attached a screenshot. Then the worktree is put back as committed |
| Verify | `verifier` (fresh; also the interactive one) | Verdict PASS or PASS WITH CONCERNS, whose concerns are logged for the PR; it changed nothing. The runner's own test run on that commit is the build's last gate, or preflight's |
| Review | `autopilot-review` (fresh) | No Important findings left; it changed nothing; it loaded the `review` skill, and `security-review` too when the branch touches `security_paths` in `config.json` |
| Rework | the build session | A new commit, not a `Red:` one, with the `Step:` line of a built step; the plan's or the code's; the green gates |
| Docs | `autopilot-docs` | Committed; only `docs/` changed, but for the found file; `doc-check.py` clean; tests and lint pass. No agent starts when `doc-check.py` is clean and the plan's Docs section says None, or when it can't run, which the PR then says |
| Ship | none | The runner pushes and opens a draft PR, and ends with what is left to the user (`finish.py`) |

Lint is checked with each step's code and skills at every checkpoint, not at
the end of the build: a skill loaded after the code is written is no use. A step that names no test
has only the green checkpoint.

On every stage: no commit touches `.claude/`, `.github/`, `REVIEW.md` or
`brief/`, except the found file, so an agent can't loosen its own gates. A brief that needs those files is not
autopilot work. For the same reason a run never edits or deletes a split's
shared document (`brief/split-<name>.md`): when the last stream was built
here, the next session on the default branch says that it's finished.

**Problems the stream didn't cause** go in `brief/found-<slug>.md`, the one
file in `brief/` that a run may change (`Job.found`). The plan, build and docs
agents write it themselves. The plan check, the verifier and the reviewer change
nothing, so they return a list `found`, and the runner commits it (`found.py`)
whatever the verdict. Every judge is a new session, so its prompt names the file
and asks for only what isn't in it. Nothing compares the entries: a duplicate
costs a line. The PR lists them. The run writes no briefs from them, since which
ones are worth a stream is the user's call: made on the PR's branch, or after
the merge, when `streams.sh` prints the file as undecided.

**A failed gate** goes back to the same session with its output, up to
`gate_retries` times per gate, then the run stops. After a fix all the stage's
gates run again. The plan check counts as the plan's last gate: its findings go
to the plan session, and a fresh session checks again. An overlap stops the run
at once, because which stream goes first is the user's call. A proof, verify or review
failure goes back to the build session instead, and all three then run again,
verify and review from fresh sessions, up to `rework_rounds` times in all. The
proof goes first because it costs no agent, and a failure skips the judging
after it in that round. A build agent that can show a finding to be wrong
reports `blocked`, and the user decides.

**Continuing a build** reads the position off the commits. Each names its
Work order step in a `Step: <n>` line, also in an interactive build
(`3-build.md`), so one begun by hand can be handed over. Commits that don't
follow the steps, such as code with no `Red:` before it, stop the run before
an agent starts. Between runs the user may edit the plan, but not renumber
steps that are built.

**Each build turn says where it is**, from the step's own text in the Work
order: `build: The cap (step 6/8, test)`, then `code`, or only the number for
a step without a test. The description ends at the first colon, full stop,
dash or bullet, or after 70 characters. The gate lines and the logs call the
same turns `step 6 red` and `step 6 green`.

**The sync comes before the judging**, as in an interactive Ship, so what is
verified, reviewed and documented is what will merge. The second one only
covers what merged meanwhile: its result is tested, not judged again. A
conflict, or tests that fail on the combined code, stops the run with the
branch as it was, and the user rebases by hand. A pushed branch is merged into
instead, because rebasing it would need a forced push.

**After the PR** the autopilot is done with a stream: a run on one whose PR is
open or merged stops at once. If only opening the PR failed, the next run
verifies and reviews again, then opens it.

**Relevant skills** are checked from the session log: a `Skill` call for that
name must appear. `simple-code` is always required in build; `error-handling`
when the plan lists failure cases; `logging` when the plan has a Logging
contract; `frontend-design` when it has a
UI line. One that the session doesn't list, such as a plugin that isn't
installed, isn't asked for. This proves a skill was loaded, not that it was followed. Review
checks that.

**A review is one sample.** In the live trial a reviewer found a crash on an
over-long file name as the rounds ran out, and the next two runs passed the
branch with the crash still in it. So a stop at `rework_rounds` says to settle
the findings before running again, and a pass doesn't replace reading the PR.

**What gates can't tell:** whether a red test failed on its assertion rather
than on an import error, in any language. `verifier` already judges that from
the `Red:` commit's message. Nor whether the agent weakened what the test
command runs, a script in `package.json` for example: the gate sees only the
command's line in `CLAUDE.md`. And tests that share a file with the code, as
Rust's unit tests do, can't be told from it, so they need files of their own.

## Configuration

Everything is set in the project's `.claude/autopilot/config.json`, read at
the start of each run. An unknown or missing key stops the run and is named.

| Key | Sets |
|---|---|
| `setup` | The command that makes a fresh worktree able to run the tests, such as `npm ci`. May be empty |
| `cleanup` | Optional. A command that takes away what a run leaves outside its worktree, such as `docker compose down --volumes --rmi local`. It is run in the worktree, and never by the autopilot: the finished run shows it ("The end of a run") |
| `gate_retries` | How often an agent may try again after the same gate failed |
| `rework_rounds` | How often a built branch goes back to the build agent for what verify or review found |
| `before_after` | Optional, default `true`: screenshots of the old code beside the new in the proof |
| `test_files` | Patterns for the project's test files |
| `e2e_files` | Optional, default `test_files`: patterns for the files the E2E tests need, such as `e2e/*`. Only these go onto the old code for the before shots. Set it if the E2E command builds the app and the build also compiles the unit tests: a new unit test may not compile there |
| `security_paths` | Patterns for files whose change calls for a security review. May be empty |
| `run` | The limits of a whole run ("Limits") |
| `stages` | The limits of each stage, and optionally its model and effort (below) |
| `sandbox` | `true` or `false`; `/autopilot` asks when it is missing ("The sandbox") |
| `network` | Needed with `"sandbox": true`: the hosts the sandbox lets through |
| `writable` | Optional, with `"sandbox": true`: paths outside the worktree that commands may write to |

### Model and effort

By default every agent uses the model and effort that Claude Code is set to
for the user who starts the run. To choose them, add `"model"`, `"effort"` or
both to a stage. They take what `claude --model` and `claude --effort` take:

```json
"stages": {
  "plan": {"turns": 50, "usd": 5, "tokens": 450000, "minutes": 20, "model": "opus"},
  "build": {"turns": 250, "usd": 12, "tokens": 1000000, "minutes": 90, "model": "sonnet", "effort": "medium"}
}
```

The other stages (`plan-check`, `verify`, `review`, `docs`) stay in the file
as they are. There is no key for the whole run: to use one model throughout,
whoever starts it, add it to all six. The skeleton's advice is one model for
every stage (`.claude/skills/sdlc/session-economy.md`).

## The end of a run

A run that opened its PR ends with the steps left to the user, also in
`run.md`: read the PR and the proof page, try the change in the worktree,
merge, then update the main checkout and remove the worktree and the branch.
The commands have the run's own paths and can be pasted as they are. Three
things about them:

- **The change is tried in the worktree.** Git won't check out a branch that a
  worktree has, and the worktree has what `setup` installed.
- **They delete nothing that isn't saved.** `git worktree remove` refuses when
  there are uncommitted changes, though ignored files go. `git branch -d`
  refuses a branch with commits that are neither pushed nor merged. It also
  does after a squash merge if GitHub deleted the branch and git prunes on
  fetch; then `-D` is right.
- **Containers stay unless `cleanup` says otherwise.** Docker Compose names a
  project after its folder, so tests that use it make containers, volumes
  and images for the worktree that outlive it. The autopilot doesn't guess the
  command: where a project fixes its Compose name, the same command would
  delete the user's own development database.

## Limits

Set in `.claude/autopilot/config.json`, per stage and for the whole run:

| Limit | How it is enforced |
|---|---|
| Turns | `--max-turns`, plus the runner's own count across resumes |
| Money (USD) | `--max-budget-usd`, plus the runner's running total |
| Tokens | The runner counts as the stream arrives and interrupts the session |
| Wall-clock minutes | The runner interrupts the session |
| Gate retries, rework rounds | The runner |

- Turn, money and token caps are checked between turns, so a session can
  overshoot by one turn. A subagent's output is undercounted until the call
  ends (fact 1), so the token cap can trip a little later than that.
- A stage's limits cover all its sessions together, so a second verify gets
  what the first one left. Minutes count time inside sessions only, not gates.
- The token limit counts input, cache writes and output. Cache reads are
  logged but not counted: they are most of the volume and little of the cost.
- On a subscription the USD figure is list price, not money charged. It still
  works as a cap. The real limit there is the usage window, which the stream
  reports as `rate_limit_event`: the run stops cleanly when it is reached.
- A session cut off mid-step leaves a dirty tree. The runner saves it as
  `set-aside.patch` in the run directory and resets the worktree to the last
  commit. Commits that touched files the stage may not change go the same way,
  or the next run would take them for approved.

**Where the defaults come from.** Three briefs for a command-line tool of
about 50 lines of Python, run on 2026-12-14, and two with proof on
2026-12-15, the second on a Vite React page with Playwright. Its first run
stopped in the build on a step whose test couldn't fail; the plan rules
that let it through are fixed, and the run is in its totals. Figures are totals over all of a
stream's runs, at list price:

| Brief | Model | Steps | Rework rounds | Turns | Tokens | Minutes | USD |
|---|---|---|---|---|---|---|---|
| Tags, filtering by tag | Sonnet | 5 | 0 | 50 | 142,679 | 3 | 0.81 |
| CSV import | Sonnet | 6 | 1 | 72 | 214,943 | 5 | 1.24 |
| HTTP server | Opus 5.5 | 10 | 1 | 81 | 543,121 | 19 | 6.24 |
| Search, with proof | Sonnet | 5 | 0 | 46 | 171,539 | 2 | 0.89 |
| React counter, e2e proof | Sonnet | 3 | 0 | 77 | 212,192 | 5 | 1.21 |

The stage limits are five times or more what the Opus stream used in that
stage, and three times for the plan check, since a real codebase takes more
reading. No gate
failed more than once and no branch needed a second rework round, so both
counts stay at 2: one to spare. None of the three ran the security review,
so its cost isn't in these figures. The HTTP server should have: its file,
`server.py`, matched nothing in `security_paths`, which is why `*server*` and
its neighbours are in the list now. A name is all that list sees, so a project
whose boundaries have other names has to add them.

## Logs

`.autopilot/runs/<slug>/<timestamp>/`, gitignored, in the main checkout:

| File | Holds |
|---|---|
| `NN-<stage>.stream.jsonl` | Everything the CLI emitted, unedited: each message, tool call, tool result, hook event |
| `NN-<stage>.prompt.md` | The exact prompts the runner sent, including gate feedback |
| `turns.jsonl` | One line per turn: stage, step, model, tools called, tokens by type, cost |
| `gates.jsonl` | One line per gate: command, exit code, output tail, pass or fail |
| `run.md` | Readable summary: how it ended, totals per stage, timeline. Written for a stopped run too |
| `pr.md` | The PR's body |
| `proof.html` | The proof page: each Proof entry with the brief's item, the command, its output and exit code, or the e2e test and its screenshots, inlined, each beside its shot on the code the branch started from. One file, nothing outside it. The latest is copied to `.autopilot/proof/<slug>.html`, where `proof.py <slug>` run by hand writes too |

The PR body carries the summary table, and the proof as a line per entry
with where the page is. The raw logs, and the page, stay local: they hold
file contents and command output, so they may contain secrets.

**One gap against "exactly as it happened":** the CLI sends thinking blocks
with their text empty, so the log shows that a turn had thinking and how many
tokens it took, not what it said.

## Isolation and permissions

- Each run works in its own git worktree, named as the `worktree` skill does.
  The runner and its config are read from the checkout the user started it in,
  not from the worktree the agents can edit. A branch checked out elsewhere
  stops the run: the user switches that checkout away first.
- A fresh worktree has no installed dependencies. `setup` in `config.json` (for
  example `npm ci`) runs there at the start of every run, and in the
  temporary worktree the proof takes its before shots in.
- Agents run with `--permission-mode auto --permission-prompts none`: routine
  work goes through, risky actions are refused instead of asked about.
  `git push` and `gh` are denied to agents; only the runner uses them. Those
  rules match how a command starts (fact 13), so the sessions' environment
  also rewrites origin's address for pushes to one that doesn't exist, which
  catches `git -C . push` and `sh -c "git push"` too. Still open: `gh` run
  through `sh -c`, and a remote that has its own `pushurl`.
- `--strict-mcp-config`, so the user's personal connectors aren't in reach.
- A worktree is not a sandbox. Whether the project's code runs in one is the
  project's choice, `"sandbox"` in `config.json`, made the first time
  `/autopilot` prepares a run. Until it is made, `run.py` stops before
  anything starts. Its `false` is the old way: the code runs with the user's
  account, files and network, and the PR says so.

### The sandbox

With `"sandbox": true`, `sandbox.py` writes one policy into the run directory
once preflight has the worktree, before `setup` runs:

- **Writes:** the worktree, the git directory it commits into (the main
  checkout's `.git`), temp, and the paths in `writable`, such as a package
  cache, made first if they don't exist (fact 23). Not the git directory's
  `hooks` and `config`, which would run later in the user's own checkout.
- **Reads:** everything but the usual credential stores (`DENY_READ`:
  `~/.ssh`, `~/.aws`, `~/.config/gh`, `~/.claude` and others). A denied folder
  looks empty.
- **Network:** only the hosts in `network`. An empty list is no network.
- **Environment:** `GH_TOKEN`, `GITHUB_TOKEN`, `ANTHROPIC_API_KEY` and the
  AWS keys are kept from the project's commands.

Both kinds of process that run the project's code get it:

- **The agents' sessions** get it as `--settings` (`sandbox-claude.json`):
  Claude Code's own sandbox on every Bash command, which refuses to start
  rather than run without one (`failIfUnavailable`), ignores an agent's
  request to run a command outside it (`allowUnsandboxedCommands: false`),
  and refuses unlisted hosts without asking (`strictAllowlist`). The Read and
  Edit tools run outside the sandbox, so the same paths are denied to them as
  permission rules. A refusal is named in the agent's Bash result (fact 26).
- **The runner's own commands**, everything it runs of the project's after
  preflight has the policy (setup, Test, Lint, E2E, doc-check, the Proof
  commands, the before shots), go through `srt --settings
  sandbox-srt.json -c`. `shell.py` holds the run's sandbox for that. The
  auth checks run before it is set, and `git` and `gh` don't run through it.
  A failed command's output ends with the hosts `srt` logged as refused
  (fact 29). Lines that read like a refused write or host are quoted in its
  gate message, with the `config.json` key to widen (fact 23).

A command that is refused the same host 1,000 times is stopped then, since
npm would go on until the 30-minute limit (fact 28). Whenever the runner
stops a command, it sends SIGTERM first and SIGKILL 5 seconds later, and
counts the command as failed whatever its exit code (fact 30).

The run directory is in the main checkout's `.autopilot/`, outside every
writable path, so no agent can change its own policy. Preflight stops a
sandboxed run whose tools are missing (`srt`; on Linux also bubblewrap,
socat and ripgrep), and so do both sides, should one go missing later
(fact 27).

What it doesn't cover:

- Reads outside the deny list: an agent can still read other repos and
  files on the disk, and send them to an allowed host.
- A cache in `writable` is shared with the user's own work, so a run can
  write into it.
- The `claude` process runs outside it. Its tools other than Bash, Read and
  Edit, such as WebFetch and WebSearch, are governed by `auto` mode alone.
- A program that ignores `HTTP(S)_PROXY` can't connect at all, which shows
  up as a failure, not a leak.
- A refused read looks like a missing file, so the gate can't point at it.
- The main checkout's git directory stays writable, but for `hooks` and
  `config`, since a worktree commits into it. A command could move its refs
  or rewrite its index. Neither runs code.
- A main checkout inside the temp directory is writable whole, run
  directory included. Keep repos out of `/tmp`.
- `proof.py <slug>` run by hand doesn't use the sandbox.
- Native Windows: no sandbox, so `"sandbox": false` there.

## Checked against the CLI

Tried on Claude Code 2.1.346 with Haiku, 2026-12-14. Streams can rely on
these; the first four are traps.

1. **`output_tokens` on `assistant` events is a partial count** (22 summed,
   against 855 billed). The real count per turn is in the `message_delta`
   events (`--include-partial-messages`), which cover the main session only,
   or in the transcript under `~/.claude/projects/`, whose per-message counts
   summed exactly to the billed total. One message can span several events:
   count each message id once.
2. **After `--resume`, `total_cost_usd` and `modelUsage` are cumulative** for
   the session, while `usage` is for that call. Adding up costs across
   resumes double-counts.
3. **An agent with a `tools:` list ignores `--json-schema`** unless the list
   includes `StructuredOutput`. There is no error; the result is just missing.
4. **`skills:` in an agent's frontmatter didn't preload the skill** when the
   agent ran through `--agent`. The prompt has to tell it to load the skill,
   which also produces the log entry the skills gate needs.
5. `--max-turns` works but isn't in `--help`, so it could change. The result
   is `error_max_turns`; for money it is `error_max_budget_usd`.
6. SIGINT ends a session with a proper result event, cost included.
7. `AskUserQuestion` doesn't exist in `-p` mode, so agents can't ask.
8. No price table is needed for cost per turn, only ratios, scaled to the
   session's `costUSD`: input 1, 5-minute cache write 1.25, 1-hour cache write
   2, output 5. Cache read differs per model: 0.1, but 0.05 on Opus 5.5 and
   Sonnet 5.5, and 0.025 on Fable 5.1 and 5.2. Checked to the last digit for
   Haiku 5.5 and Sonnet 5.5; the Opus and Fable ratios are from the price list.
   Haiku 5.5 costs more per token above a 100K prompt, which the ratios don't
   model: its turns then share the cost unevenly, but the total holds.
9. `CLAUDE.md` loads with `--agent`, but never from a session scratchpad
   folder. Run live tests elsewhere.

10. `--max-budget-usd` and `--max-turns` count from zero on every call, a
    resume included. Each call has to be given what is left.
11. `model_usage_since_last_result` in the result event is the usage of that
    call alone, resumes and subagents included, so nothing has to be
    subtracted (fact 2).
12. `CLAUDE.md` and project hooks load in a worktree the user has never opened.
13. Denied tools are denied inside subagents too. But `Bash(git status *)`
    blocked `git status` and `git status --short`, and not `git -C . status`,
    `git --no-pager status` or `sh -c "git status"`.
14. A message cut off by an interrupt is billed, but the transcript lacks it or
    has a partial count. `turns.jsonl` gets a line without a message id for
    the difference, so the costs add up.
15. `num_turns` in the result event isn't the number of model turns (7 for 5).
    The runner counts messages.
16. `--json-schema` works across `--resume`: each call returns its own
    `structured_output` in the result event.
17. A plan agent told to load skills with the Skill tool read their files with
    `cat` instead. A prompt that has to satisfy the skills gate must name the
    skill and the tool, and the gate will need its retry.

18. A loaded skill shows as a `user` event with `tool_use_result`
    `{"success": true, "commandName": <name>}`; a failed call has a string
    there. The `init` event lists the session's skills, a plugin's as
    `plugin:skill`. It doesn't list every built-in one: `security-review` is
    missing there and loads all the same. So the review's skills are required
    outright, not only when listed.
19. Transcripts hold U+2028 unescaped inside strings, which JSON allows.
    Python's `splitlines()` splits there, so `jsonl.py` reads the logs.

### Sandbox facts

Tried on Claude Code 2.1.351 with Haiku, and `srt` 0.0.83 with bubblewrap
0.8.0, on Debian 12 under WSL2, 2026-12-17.

20. **`srt` refuses a settings file without `network.deniedDomains`**, even
    an empty one, rather than fall back to its defaults. It exits 1 without
    running the command. So does a missing bubblewrap. It passes the
    command's exit code through, and the environment too: a token in the
    runner's environment reaches the command unless the runner drops it.
21. `srt -c <command>` takes a shell string, as `sh -c` does.
22. A worktree commits under a policy whose writes are the worktree, the
    git common directory and temp. Denying `hooks` and `config` in the
    common directory leaves commits working.
23. **A refused write prints `Read-only file system`**, not `Operation not
    permitted`. So does a write to an `allowWrite` path that didn't exist when
    the sandbox started: it has to be made first. A refused host prints
    `CONNECT tunnel failed, response 403` (curl), or the proxy's reason, `403
    host is not on the allow list` (Python, npm). A denied read path is an empty folder, so a
    refused read looks like `No such file or directory`, and nothing in the
    output says the sandbox did it. A write into a denied read path goes to
    a throwaway layer and never reaches the disk.
24. Through `srt`'s proxy, `npm install`, `pip install` and `npx playwright
    install` work with their registries allowed. A server on 127.0.0.1 and
    Playwright's Chromium work with nothing extra allowed. Playwright
    downloads browsers from `cdn.playwright.dev`, with
    `playwright.download.prss.microsoft.com` as its fallback.
25. Claude Code takes the whole sandbox block through `--settings`:
    `strictAllowlist` refuses a host outside `allowedDomains` without
    asking, `allowUnsandboxedCommands: false` runs a command sent with
    `dangerouslyDisableSandbox: true` sandboxed all the same, and
    `credentials.envVars` with `mode: "deny"` leaves the variable empty in
    Bash. A `Read(~/…/**)` deny rule refuses the Read tool.
26. **In a session, a refusal is named**: the Bash result ends with a
    `<sandbox_violations>` block, such as `deny network-outbound
    example.com:443 (host is not on the allow list)`.
27. `failIfUnavailable: true` with bubblewrap missing: the session exits 1
    before any turn, with `sandbox required but unavailable`. Without it, it
    would run unsandboxed. The CLI also prints a warning about SSH
    credentials to stderr on every sandboxed start, which is harmless.

Facts 28 to 30 are from 2026-12-18, with npm 11.19.0.

28. **`npm ci` never gives up on a refused host.** It asks again at once,
    without end (202,322 times in 280 seconds), and prints nothing about it.
    `--fetch-retries=0` doesn't help, and it does the same behind any proxy
    that answers 403, so it isn't `srt`'s doing. `npm view`, `pip` and
    `curl` fail after a few tries.
29. With `SRT_DEBUG` set, `srt` logs each refused host to its stderr:
    `[SandboxDebug] Connection blocked to <host>:<port>`, or `HTTP request
    blocked to ...`. The command shares that stderr. `exec 2>&1` as its
    first line moves its own output to stdout and leaves stderr to `srt`.
30. **SIGKILL makes `srt` leave placeholder files in the working
    directory** (`.bashrc`, `.gitconfig`, `.mcp.json`, `.vscode` and
    others), which it makes to keep those paths read-only. On SIGTERM it
    removes them, and the command dies with it even if it ignores the
    signal. **But it then exits 0**, as if the command had passed.
31. **Stopping a background task of Claude Code sends SIGTERM, and SIGKILL
    about 1.4 seconds later.** The processes it started are gone then too, also
    those in a session of their own. A program started with `&` in a script ignores
    SIGINT, so that can't be relied on there.
32. `claude -p` works when it is started from inside a session: it starts,
    resumes and keeps its transcript as from a terminal.

## Decisions

1. Agents run in `auto` permission mode in a worktree. Each project chooses
   whether the project's code, the agents' commands and the runner's alike,
   also runs in Claude Code's sandbox and `srt`, at its first `/autopilot`.
   Not a container: no image per stack, and no credentials to pass in.
2. The plan check is always on, since no person approves the plan. It costs
   one extra session per run.
3. The runner opens the PR, as a draft, and never merges.
4. A `blocked` agent stops the run. The user fixes the brief or the plan.

## Not built

- Running in a container or a VM, for isolation beyond the sandbox's.
- A queue: work through all not-started briefs, or several at once, under a
  shared daily budget.
- Waiting out a usage window and continuing on its own.
- Following up after the PR opens: CI failures, review comments, conflicts.
- A notification when a run started in a terminal ends.
- Comparing runs over time: cost per stream, which gates fail most.
- Agents drafting briefs without the user.
