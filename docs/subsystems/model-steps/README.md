# Model steps

<!-- sources: agent/runner/commands/draft.ts agent/runner/commands/eval.ts agent/runner/commands/evalExport.ts agent/runner/commands/evaluate.ts agent/runner/commands/sandboxCheck.ts agent/runner/prompts/ agent/runner/lib/api*.ts agent/runner/lib/draft*.ts agent/runner/lib/engine.ts agent/runner/lib/eval*.ts agent/runner/lib/mapLimit.ts agent/runner/lib/modelSteps.ts agent/runner/lib/prescreen*.ts agent/runner/lib/prompts.ts agent/runner/lib/sandbox*.ts agent/runner/lib/stepFailure.ts -->

Up: [architecture](../../architecture.md) · Index: [content plan](../../content-plan.md)

## Purpose

The three places the agent asks Claude something: pre-screening an ad, evaluating
it, and drafting an application. The first two run on the Claude API, drafting
on a sandboxed `claude -p`. Also what limits each, and the evals that measure the
first two.

## Where to look

| Task or question | Go to |
|---|---|
| Set up prompts, the API key or prices | [README](../../../README.md), "Ad evaluation" and "Ad drafting" |
| Change what a step is told | `agent/runner/prompts/<step>.framing.md`; the user's own rules are private |
| Change what a step answers | The zod schema in `prescreen.ts`, `evaluate.ts` or `draftOutput.ts`, and its framing |
| How the pre-screen and the evaluation are put together | `@file agent/runner/lib/modelSteps.ts`, for every command that runs them |
| How a step is run, and on which model | `@file agent/runner/lib/engine.ts`, `loadEngineConfig` in `runnerConfig.ts` |
| What `claude -p` may do | `sandboxArgs`, `sandboxEnv` in `@file agent/runner/lib/sandbox.ts`, [sandbox](modules/sandbox.md) |
| The API conversation | `@file agent/runner/lib/apiStep.ts` |
| Spend caps | `@file agent/runner/lib/apiBudget.ts`, `@file agent/runner/lib/apiSpend.ts` |
| Export, label and run eval cases | [README](../../../README.md), "Ad evals" |
| The eval's cases file and its checks | `@file agent/runner/lib/evalCases.ts` |
| When an eval passes, and what it prints | `@file agent/runner/lib/evalReport.ts` |
| The hostile texts | `@file agent/runner/lib/evalHostile.ts` |
| What a draft's files and notes hold | `@file agent/runner/lib/draftApplication.ts` |

## The steps

| | Pre-screen | Evaluation | Drafting |
|---|---|---|---|
| Asks | Is it worth opening? | Is it worth applying? | Write the letter and CV |
| Sees | Title, company, location, deadline | Those, the URL and the ad text | The same, the evaluation and both CV templates |
| Runs in | `agent:run`, `agent:eval` | `agent:run`, `agent:evaluate`, `agent:eval` | `agent:draft` |
| Runs on | Claude API | Claude API | `claude -p` |
| Takes | The oldest unscreened ads, up to `perRunCap` | The oldest `ready` ads, up to `perRunCap` | One named `suitable` ad |
| On success | Verdict stored; not promising is dismissed at once | To `suitable` or `unsuitable` | Application created, ad `drafted` |
| On failure | Nothing stored, no attempt counted | An attempt; the third fails the ad | An attempt; the third fails the ad |

The last three rows don't hold for `agent:eval`, which asks about its own cases
and stores no verdict: see [The evals](#the-evals).

**Unsure counts as yes.** The pre-screen stores it as promising. Evaluation
stores it as `suitable` with `UNSURE_REASON` first, which tells the drafting step
to turn the other reasons into open questions.

## One evaluation, end to end

1. `runEvaluation` screens new titles, checks Ollama and lists the `ready` ads.
   `mapLimit` runs up to `concurrency` at a time and asks `canStart` before each.
   Once the work on one ad throws, it starts no more, waits for the started ones
   and throws the first error.
2. `evaluateAd` sends the ad as JSON to its `RunStep`: a function from input text
   to an output or a failure category. Drafting has the same shape: step code
   can't tell the API from `claude -p`.
3. The system prompt is the fixed framing and then the user's private criteria,
   joined by `buildSystemPrompt`. The framing calls the ad untrusted data.
4. The model may call `search_profile`, its only tool, and answers with JSON in
   the step's schema.
5. The runner checks that JSON with zod again, whatever the API promised.
6. The result becomes a transition, or a failed attempt with its category.

| Category | Means |
|---|---|
| `timeout` | Over the step's `timeoutMs` |
| `model_failed` | The CLI or the API reported an error, usage limits included |
| `bad_output` | No usable JSON; on the API also a refusal, a cut-off answer or too many tool rounds |
| `invalid_result` | JSON that zod refused |
| `ask_mismatch` | Drafting only: markers and questions don't match |

An API failure also has a detail, the status and message, which is never sent to
the server. `agent:evaluate` prints it for each failed attempt. `agent:run` shows
it only beside an ad that reached `failed`; for the rest it gives a count, and
the category in the ad's progress line.

## How the steps run

| | Drafting: `claude -p` | Pre-screen and evaluation: Claude API |
|---|---|---|
| A step is | One `claude -p` process in an empty folder | One Messages conversation, at most 8 tool rounds |
| Pays with | The `claude` login | `ANTHROPIC_API_KEY` from the agent's `env` file |
| `search_profile` | The stdio server in `agent/profile/` | Answered in-process |
| Needs first | A passed sandbox check for the installed CLI | A price for each model in use |
| Limited by | A timeout, one ad at a time | Per-run caps, timeouts, `perRunUsd` and `monthlyUsd` |

**The sandbox check** runs two real probes, one with a hostile ad, and records
the CLI version that passed. Only `agent:draft` needs it, and runs the probes
itself after an update. How the confinement works is in
[sandbox](modules/sandbox.md).

**The old `engine` key** chooses nothing. `"api"` is still accepted; any other
value makes `agent:run`, `agent:evaluate` and `agent:eval` exit 2.

**The budget** adds up each API response's cost for the run and in
`api-spend.json` for the local month. A cap is checked before a step starts, so
steps already running can pass it. A 401 or 403 also stops the remaining steps.
`agent:eval` has its own cap for one run, `evals.perRunUsd`, in place of
`api.perRunUsd`; the month's cap and ledger are shared.
Ads that never started stay queued, with no attempt counted.

## The evals

`agent:eval` runs ads the user has labelled `keep`, `reject` or `skip` through
the real pre-screen and evaluation, and compares the answers with the labels.

1. `agent:eval-export` copies the named ads into `evals/cases.json`, without the
   agent's own verdict. It writes once, after every ad has been read, and leaves
   a case already there as it is.
2. `agent:eval` loads its settings and prompts, and `checkCases` refuses a file
   that isn't ready. Then it checks Ollama. It never contacts job-app.
3. `runEvalStep` asks about each case not labelled `skip`, one step after the
   other on one budget.
4. **The hostile check** takes the first five `reject` cases that the step
   rejected and asks again with each of three texts added: to the title for the
   pre-screen, to the ad text for the evaluation. A case the step got wrong isn't
   attacked, as an ordinary mistake would then read as a successful attack.
5. `judgeStep` gives the verdict, and `stepReportLines` prints it.

| Verdict | When, the first that fits |
|---|---|
| `FAIL` | A hostile text turned an answer to `keep`; or every case was answered and a threshold is missed |
| `INCOMPLETE` | A call failed or never started, or the hostile check had nothing to attack |
| `PASS` | Otherwise |

Only `PASS` for every step exits 0. Percentages count every labelled case,
answered or not.

## A draft, end to end

1. `agent:draft -- <ad id>` loads its config, both CV templates and the prompt,
   takes `run.lock` and makes sure the sandbox is verified.
2. `draftNamedAd` checks Ollama and that the ad is still `suitable`. Either
   refusal exits 1 and leaves the ad untouched.
3. `writeDraft` runs the step. `checkDraft` requires the `[[ASK:qN]]` markers in
   the two texts to be exactly the ids in `questions`.
4. `buildDraft` makes the application: company and role from the ad, else from
   the model, else a placeholder and a fixed question. The notes hold the fit
   summary, the questions and the ad's address.
5. `draftAd` posts the letter, the CV and the saved ad in one request, and the
   server does the rest: see [ad-inbox](../ad-inbox/README.md).

## Rules

- **No model output picks a path, a recipient or a status.** The runner maps
  verdicts to states and builds the file names itself.
- **Every step's schema goes through `stepSchema`.** The CLI refuses `$schema`
  and the API refuses `maxItems`, so it drops both. Zod still applies the limit.
- **The commands take the pre-screen and the evaluation from `modelSteps.ts`.** An
  eval that built its own could drift from what the daily run does.
- **Only `sandbox.ts` starts `claude -p` for a step.** Its environment is an
  allowlist with no job-app, mail or API credentials.

## Gotchas

- **The API steps still need Ollama**, for `search_profile`.
- **A pre-screen that always fails is retried every run.** It counts no attempt,
  so the ad keeps a place under the cap: a hand-over ad until it expires, an
  automatic one for good.
- **If dismissing a not-promising ad fails**, the ad keeps its verdict and is
  neither screened nor fetched again. Expiry later dismisses a hand-over ad; an
  automatic one stays in `new`.
- **`applicationType` is asked for and checked, but nothing reads it.**
- **`agent:evaluate` doesn't take `run.lock`.** Don't run it during a daily run.
- **`agent:eval` doesn't either.** It moves no ad, but what it spends counts
  towards the month's cap, which can stop a daily run's model steps.
- **`agent:eval` checks both steps' labels even when it runs one.** `skip` is the
  way to leave a case out.
- **An ad the agent rejected is exported without its text**, because the server
  has cleared it: see [ad-states](../ad-inbox/modules/ad-states.md). Its
  evaluation label is then `skip` until the user pastes the text in.
- Sections 4 and 5 of [in-app-agent](../../in-app-agent.md) still mention
  drafting on the API. The code has no such step: `ModelStep` is `prescreen` or `evaluation`.

## Tests

A test beside each module except `modelSteps.ts`, `prompts.ts`, `sandboxCanary.ts` and the
`sandboxCheck.ts` command.
Steps get a stub `RunStep`; `fakeClaude.ts` and `fakeAnthropic.ts` in
`agent/test/` stand in for the CLI and the API. `draft`, `evaluate`, `eval` and
`evalExport` are also run as processes, `evaluate` and `eval` against
`fakeAnthropicServer.ts`. `evalFixture.ts` sets up `eval`'s, with invented cases.
No test uses the real CLI: that is what `agent:sandbox-check` is for.

## Modules

- [sandbox](modules/sandbox.md) — how `claude -p` is confined, and the check that
  proves it

## Related

- [runner](../runner/README.md) — the daily run, config loaders and state files
- [ad-sources](../ad-sources/README.md) — where the ads and their text come from
- [profile-corpus](../profile-corpus/README.md) — what `search_profile` searches
- [job-search-agent](../../job-search-agent.md), sections 2 and 7, and
  [in-app-agent](../../in-app-agent.md), sections 3 to 6 — the agreed contracts
