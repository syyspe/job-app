---
brief: brief/072-run-progress-log.md
branch: 072-run-progress-log
date: 2027-01-01
---

# The daily run logs its progress as it goes — Plan

## Context

`agent:run` prints only when it has finished, so the scheduled run that stopped
on 2026-12-31 left a log with just its header line. The run will print a
timestamped line as each step and each ad starts and ends. The day's log and
the run panel both show its stdout already, so neither needs new plumbing.

The brief's questions, answered by the user on 2027-01-01:

- **Ad lines:** before and after the work. Ads run in parallel, so only the
  second line shows which ones had finished.
- **Exit status:** yes, `daily-run.sh` logs it.
- **Other commands:** `agent:collect`, `agent:evaluate` and `agent:draft` stay
  exactly as they are.

What it prints (the closing lines are unchanged):

```text
20:00:03 collect started
20:00:07 collect finished
20:00:07 expire hand-overs started
20:00:07 expire hand-overs finished
20:00:07 Ollama check started
20:00:07 Ollama check finished
20:00:09 pre-screen started
20:00:09 pre-screen ad 412: Tester, Example Oy
20:00:14 pre-screen ad 412: promising
20:00:14 pre-screen finished
...
Read 1 new email.
...
summary: sent
api: $0.32 run, $4.62 month
```

| Event | Line, after `HH:MM:SS ` |
|---|---|
| Step starts, finishes | `<step> started`, `<step> finished` |
| Step fails with a `CliError` | `<step> failed: <message>` |
| Work on an ad starts | `<step> ad <id>: <adName>` |
| Pre-screen of an ad ends | `… ad <id>: promising`, `not_promising` or `failed: <category>` |
| Fetch of an ad ends | `… ad <id>: <FetchOutcome>`, such as `ready` or `blocked` |
| Evaluation of an ad ends | `… ad <id>: suitable`, `unsuitable` or `failed: <category>` |

`<step>` is the name `guarded` already uses: `collect`, `expire hand-overs`,
`sync`, `pre-screen`, `fetch`, `evaluate`, `API spend`, `news`, `summary`. The
Ollama check is not guarded, so it prints its own lines, as `Ollama check`. A
step that doesn't run prints nothing.

## Affected files

- `agent/runner/lib/progress.ts` — new.
  - `type Progress = (text: string) => void`
  - `createProgress(write: (line: string) => void, now: () => Date): Progress`
    writes `<local HH:MM:SS> <oneLine(text)>`. The time is
    `now().toTimeString().slice(0, 8)`.
  - `adStarted(step, ad)` and `adEnded(step, ad, outcome)` return the two ad
    texts. The name comes from `adName` in `story.ts`.
- `agent/runner/lib/dailyRun.ts` — `DailyRunOptions.progress: Progress`.
  `guarded` reports start, finish and failure; `modelSteps` does so for the
  Ollama check, and passes `progress` to the three ad steps.
- `agent/runner/lib/prescreenRun.ts`, `fetchRun.ts` — a required `progress`
  option (only the daily run calls them); two lines per ad. The second comes
  after the ad's last write to job-app.
- `agent/runner/lib/evaluationRun.ts` — the same, but `progress?` is optional:
  `agent:evaluate` doesn't pass it and prints what it does today.
- `agent/runner/commands/run.ts` — passes
  `createProgress(console.log, () => new Date())`.
- `agent/runner/daily-run.sh` — after `agent:run`, logs
  `== <date -Is> agent:run exited <status>` and exits with that status.
- `agent/test/dailyRunFixture.ts` — collects progress texts in
  `fixture.progress`; `Overrides.progress` replaces that.
- `agent/test/progressDemo.ts` — new, for the Proof: `runDaily` on
  `dailyRunFixture.ts`, printing through the real `createProgress` and then
  `runOutputLines`. With the argument `interrupted`, its evaluation kills the
  process with SIGKILL.
- `e2e/fixtures/runner/agent/runner/commands/run.ts` — the stub prints progress
  through the real `createProgress`, stays running for about 5 s, then prints
  closing lines with an `api:` line.
- Tests: see Tests.
- `brief/found-072-run-progress-log.md` — new, committed with this plan:
  - `agent/runner/lib/mapLimit.ts:16`: when one item's work throws, the step
    fails at once, but the other workers go on and start more items. For
    example, if job-app answers 500 to one verdict, the remaining ads are still
    pre-screened and paid for while fetch runs, and the report leaves them out.
    (found in Plan)

No change in `server/` or `src/`. The panel already shows a current run's lines,
polled every 3 s, and `runSpend` matches only a whole line starting with
`api: `, which a timestamped line can't be.

## Work order

1. `Step lines`: add `progress.ts` with `createProgress`, and report each step
   from `runDaily`, wired in `run.ts` — test: `progress.test.ts` `a line has
   the local time and stays one line`; `dailyRun.progress.test.ts` `each step
   reports its start and finish, in order`, `a failed step reports its message
   and the next step starts`, `an Ollama failure is reported and no model step
   starts`; `run.test.ts` `a stale lock is taken over, every step reports, and
   the lock is released`; e2e `Run now shows progress while the run is going,
   then its closing lines`
2. `Ad lines`: report each ad's start and outcome in pre-screen, fetch and
   evaluation — test: `dailyRun.progress.test.ts` `each ad is named before its
   work and reported after it`, `a failed attempt reports its category`, `an ad
   whose work throws has no second line`, `a line break in a title doesn't
   start a new line`
3. `Exit status`: `daily-run.sh` logs the status and passes it on — test:
   `daily-run.test.ts` `the log ends with the exit status, which is passed on`,
   `a killed agent:run is logged as 137`
4. `Demo for the proof`: add `progressDemo.ts` — test: none: no behaviour
   change

For the e2e red in step 1, `createProgress` is a stub that writes nothing and
the e2e runner stub already calls it, so the test fails on its assertion.

## Assumptions

- Times are local `HH:MM:SS`, without a date — the log's header and the panel's
  heading give the date, and long lines scroll sideways in the panel on a phone.
- An ad's line shows a failure's category, not its detail — the closing output
  and the email already show the detail where it matters.
- The ads that the title rules move get no lines of their own — the brief asks
  for pre-screen, fetch and evaluation only.
- Progress goes to stdout through `console.log` — Node writes synchronously to
  files and to pipes on Linux, so a kill loses no printed line.
- An unexpected error (a bug) prints no `failed` line — the run ends there, and
  its stack follows on stderr as today.
- 64 KiB is enough in the panel — at the default caps (40 pre-screened, 10
  evaluated, 20 fetched per source) a run prints about 200 lines, well under
  20 KiB. If larger caps exceed it, the oldest lines go and the `api:` line
  stays.

## Tests

- New: `agent/runner/lib/progress.test.ts`,
  `agent/runner/lib/dailyRun.progress.test.ts`, and
  `agent/runner/daily-run.test.ts`. The last runs the script with a temp HOME,
  an env file without `JOBAPP_API_URL` (so that it starts no server) and a stub
  `npm` first on `PATH`, which exits 3 or kills itself.
- New: in `e2e/agentRuns.spec.ts`, `Run now shows progress while the run is
  going, then its closing lines`. It attaches `run-in-progress` once the current
  run's log has text, and `run-finished` when the run is listed, each before the
  assertions on that screen.
- Updated: `run.test.ts`'s stale-lock test. Its stdout is now the timestamped
  lines, then exactly the closing lines it expects today. The tests where a run
  stops before its first step still expect an empty stdout.
- Updated: the `run` helper in `prescreenRun.test.ts` and `fetchRun.test.ts`
  passes `progress`.
- Unchanged, and must pass as they are: `runOutput.test.ts`, `summary.test.ts`,
  `story.test.ts`, `commands/evaluate.test.ts`, `commands/collect.test.ts`.
  They hold brief item 5 and the untouched commands.
- Verification command: `npm test -- --maxWorkers=4`, `npm run lint`,
  `npm run build`, then `npx playwright test` (check ports 5173 and 3001
  first).

## Docs

- Update: `docs/subsystems/runner/README.md` — "Summary and output" (progress
  lines), the `sources` line (`progress.ts`), `daily-run.sh` in "The daily run,
  end to end" (exit line), the gotcha "Fetching is mostly silent", and "Tests"
  ("`daily-run.sh` has none").
- Update: `docs/job-search-agent.md` section 9 — what the command prints, and
  the wrapper's exit line.
- Update: `README.md` "Daily run", "Command" — progress lines, the exit line,
  and how to read an interrupted log.

## Proof

1. `node agent/test/progressDemo.ts` — a timestamped `started` and `finished`
   line for each step, from `collect` to `summary`
2. `node agent/test/progressDemo.ts | grep ' ad '` — each ad named before its
   pre-screen, fetch and evaluation, and its outcome after
3. `f=$(mktemp); node agent/test/progressDemo.ts interrupted > "$f"; echo "exit $?"; cat "$f"` — exit 137, and a log that ends at the ad being evaluated
4. e2e `Run now shows progress while the run is going, then its closing lines` —
   progress lines under "Running: Daily run", then the finished run with its
   spend. For the log file, see item 3: `daily-run.sh` redirects the same stdout
5. `node agent/test/progressDemo.ts | grep -vE '^[0-9]{2}:[0-9]{2}:[0-9]{2} '` —
   only today's closing lines: the sentences, `Kept:` and `summary:`, and
   `api:` if the fixture spends anything

---

**Next stage:** run `/sdlc`.
