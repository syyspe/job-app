# Runner

<!-- sources: agent/runner/daily-run.sh agent/runner/commands/collect.ts agent/runner/commands/draft.ts agent/runner/commands/evaluate.ts agent/runner/commands/run.ts agent/runner/commands/sync.ts agent/runner/lib/counted.ts agent/runner/lib/dailyRun.ts agent/runner/lib/env.ts agent/runner/lib/handoverExpiry.ts agent/runner/lib/jobApp.ts agent/runner/lib/lock.ts agent/runner/lib/oneLine.ts agent/runner/lib/progress.ts agent/runner/lib/runnerConfig.ts agent/runner/lib/runOutput.ts agent/runner/lib/smtp.ts agent/runner/lib/state.ts agent/runner/lib/story.ts agent/runner/lib/summary.ts agent/runner/lib/sync.ts -->

Up: [architecture](../../architecture.md) · Index: [content plan](../../content-plan.md)

## Purpose

The daily run and what all runner commands share: config, credentials, the lock,
state files and the job-app client. Also the profile sync and the summary email.
Reading alerts is [ad-sources](../ad-sources/README.md); asking Claude is
[model-steps](../model-steps/README.md).

## Where to look

| Task or question | Go to |
|---|---|
| Set up or schedule the daily run | [README](../../../README.md), "Daily run" |
| The order of the steps, and what happens when one fails | `runDaily` in `@file agent/runner/lib/dailyRun.ts` |
| How the run's parts are put together | `@file agent/runner/commands/run.ts`; its two model steps in `modelSteps.ts`, see [model-steps](../model-steps/README.md) |
| A config key, its default or its check | `@file agent/runner/lib/runnerConfig.ts` |
| A credential | `@file agent/runner/lib/env.ts` |
| Call another job-app route | `@file agent/runner/lib/jobApp.ts` |
| Wording of the summary and the output | `@file agent/runner/lib/story.ts`, then `summary.ts` or `runOutput.ts` |
| The progress lines | `@file agent/runner/lib/progress.ts`; `guarded` prints each step's, the step itself each ad's |
| When a waiting ad is given up | `@file agent/runner/lib/handoverExpiry.ts` |
| Copying marked attachments into the corpus | `@file agent/runner/lib/sync.ts` |

## The commands

| Command | `run.lock` | Sandbox check |
|---|---|---|
| `agent:run` | Yes | — |
| `agent:collect` | Yes | — |
| `agent:draft` | Yes | Runs it if needed; failing exits 1 |
| `agent:evaluate` | No | — |
| `agent:eval`, `agent:eval-export` | No | — |
| `profile:sync` | No | — |

Each loads its config, prompts and credentials first, so a mistake there exits 2
before anything is touched.

## The daily run, end to end

`@file agent/runner/daily-run.sh` is what the scheduled task starts. It appends
to the day's log, starts job-app if nothing answers and waits up to about two
minutes for it, then runs `agent:run`. Last it logs `agent:run exited <status>`
and exits with that status. The inbox's "Run now" starts `run.ts` directly.
Then, in `runDaily`:

1. **Collect** the alert emails and apply the title rules.
2. **Expire hand-overs.** An ad in `awaiting_handover` is dismissed
   `handoverWaitDays` after it was first seen, or after its deadline day if that
   is sooner. Only a deadline written `YYYY-MM-DD` counts. A hand-over ad in
   `ready` or `suitable` past its deadline goes too.
3. **Check** Ollama. If it fails, steps 4 to 7 are skipped and no ad is touched.
4. **Sync** the profile, if `syncFolder` is set.
5. **Pre-screen** the new ads.
6. **Fetch** the promising ones. It comes here, so that a page is opened only in
   a run that can also evaluate it.
7. **Evaluate** the `ready` ads, then read the API spend.
8. **Gather news**: failed ads not yet reported, and recorded source failures.
9. **Send the summary** if there is news or `alwaysSend` is set. Once the mail
   server has accepted it, those ads are marked reported and those source
   failures cleared.

It never drafts.

**When a step fails.** `guarded` records a `CliError` as a failure and the later
steps still run. Any other error is a bug and ends the run with its stack.
The ads a failed step had started end before the next step starts. Ads that
finished before the failure keep their stored verdicts but aren't in the summary.

| Outcome | In the summary | Exit code |
|---|---|---|
| A step or the send failed | A problem | 1 |
| Model steps skipped, or stopped by a spend cap | A problem | 0 |
| Another run holds the lock | No summary | 1 |

## Summary and output

**While it runs**, `agent:run` prints a line as each step, and each ad it
pre-screens, fetches or evaluates, starts and ends:

```text
20:00:09 pre-screen started
20:00:09 pre-screen ad 412: Tester, Example Oy
20:00:14 pre-screen ad 412: promising
20:00:14 pre-screen finished
```

`createProgress` adds the local time and passes the text through `oneLine`. Ads
are worked on in parallel, so several can be open at once: an ad with no second
line is one the run stopped on, or whose work threw. Only the daily run prints
these; `agent:collect`, `agent:evaluate` and `agent:draft` don't.

**When it has finished**, it prints the closing lines. `storyOf` turns the
report into sentences once: what the run did, and one per problem.
`composeSummary` (the email) and `runOutputLines` (stdout, which the run panel
shows) both use them, so the two always agree. Text from ads and APIs passes
through `oneLine` in the problem sentences, the `Kept:` lines, the failure lines
on stderr (`failureLines`) and everywhere in the email, so it can't start a line
of its own there.

`sendMail` is a small SMTP client of our own: TLS on port 465, with the alert
mailbox's login as sender. It sends the body as base64.

## The profile sync

1. List the attachments marked "Add to profile" and copy each into `syncFolder`
   as `<id>-<safe name>`, replacing an earlier copy.
2. Rebuild the index: see [profile-corpus](../profile-corpus/README.md).
3. Clear each mark, naming the stored file that was copied. If the file was
   replaced meanwhile the server answers 409 and the mark stays for next time.

Marks are cleared only after the build, so a failed sync is repeated in full.

## Configuration and state

All of these read `config.json` and ignore the keys they don't own:

| Loader | Keys | Read by |
|---|---|---|
| `loadRunnerConfig` | `titleRules`, `evaluation`, `prescreen` | `run`, `collect`, `evaluate`, `eval` |
| `loadSourcesConfig` | `sources` | `run`, `collect` |
| `loadDailyRunConfig` | `handoverWaitDays`, `summary` | `run` |
| `loadEngineConfig` | `api`, and the old `engine`, which may only say `"api"` | `run`, `evaluate`, `eval` |
| `loadEvalConfig` | `evals` | `eval` |
| `loadDraftConfig` | `drafting` | `draft` |
| `loadProfileConfig`, in `agent/profile/` | `ollamaUrl`, `embeddingModel`, `corpus`, `syncFolder` | `run`, `evaluate`, `eval`, `draft`, `sync` |

Credentials come from the `env` file beside it. They are parsed, never loaded
into `process.env`, so no child process inherits them.

In `~/.local/state/job-agent/`:

| File | Holds | If deleted |
|---|---|---|
| `run.lock` | The running command's pid | Two runs could overlap |
| `mail-watermark.json` | The last email read | All of INBOX is read again |
| `source-counters.json` | Pages opened and blocks, today | Today's limits start over |
| `source-failures.json` | Source problems not yet reported | They are never reported |
| `api-spend.json` | Claude API spend, this month and last | The monthly cap starts over |
| `sandbox-check.json` | The CLI version that passed | The check has to pass again |
| `logs/` | Output of scheduled runs and of a server they started | — |

An invalid state file is a `CliError` that names the file: fix or delete it. Two
are exceptions: an unreadable `sandbox-check.json` counts as missing, and a
`run.lock` without a valid pid is replaced.

## Rules

- **The runner changes ads and applications only through
  `createJobAppClient`.** It logs in on first use and once more after a 401.
  Failures become `CliError(1)`, except two refusals the client returns as a
  value: a 409 on clearing a profile mark, and a 413 on storing an ad's text
  (`storeAdText`).
- **A stale lock is taken over.** The holder counts only while its pid still runs
  `run.ts`, `collect.ts` or `draft.ts`. A new command that takes the lock must be
  added to `RUN_SCRIPTS`.
- **Days are local, server times are UTC.** `localDate` gives the user's day;
  `firstSeenAt` is parsed as UTC.

## Gotchas

- **A new `guarded` step needs a label in `STEP_LABELS`** in `story.ts`, or its
  failure reads "undefined failed".
- **`runSpend` in `@file src/lib/agentRuns.ts` parses the `api:` line** that
  `runOutput.ts` prints last. Its text is `formatSpend` in
  `@file agent/runner/lib/apiBudget.ts`. Change both together.
- **The closing lines and the email leave fetching out.** The report holds
  counts for fetches, expired hand-overs and synced files, but neither prints
  them. A failed fetch shows there only as a block or once the ad has failed.
  Each ad's progress line does show its outcome.
- **The summary says "failed three times" for every failed ad**, also one that
  failed at once because its page was gone. The category in brackets tells.
- **A promising title counts as news, but the email doesn't list it.** If
  evaluation then keeps none, the subject can say "nothing new".
- **Ollama being down also stops fetching**, not just the model steps.
- **Automatic sources' ads never expire.** Only hand-over ads are dismissed by
  date.

## Tests

`dailyRun.test.ts` and `dailyRun.budget.test.ts` run every step on
`agent/test/dailyRunFixture.ts`. `run` and `sync` are also run as processes, and
`smtp`, `jobApp` and `lock` have tests on local fakes.
`dailyRun.progress.test.ts` covers the progress lines. `daily-run.test.ts` runs
the script with a stub `npm` and checks its exit line; starting job-app has no
test.

## Related

- [ad-sources](../ad-sources/README.md) and
  [model-steps](../model-steps/README.md) — the steps themselves
- [ad-inbox](../ad-inbox/README.md) — runs started from the UI
- [applications](../applications/README.md) — the "Add to profile" mark
- [job-search-agent](../../job-search-agent.md), sections 3 and 9 — the agreed
  contracts
