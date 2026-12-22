# Architecture

<!-- sources: index.html server/index.ts server/app.ts server/lib/agentRunner.ts mcp/index.ts agent/lib/paths.ts agent/runner/daily-run.sh -->

Index: [content plan](content-plan.md)

## Purpose

job-app tracks one person's job applications and their documents, with
separate logins for anyone else on the same server. A job search agent feeds
it: it reads alert emails, picks out promising ads with Claude, and drafts
applications on request. The user edits and sends every application: nothing
here applies for a job.

## Where to look

| Task or question | Read | Code |
|---|---|---|
| Add or change an API route, error or log line | [api-core](subsystems/api-core/README.md) | `server/app.ts`, `server/routes/` |
| Add a column or change a type | [data-model](data-model.md) | `server/db/`, `server/models/` |
| Applications, attachments, a draft's questions | [applications](subsystems/applications/README.md) | `server/routes/{applications,attachments,questions}.ts`, `src/components/Application*` |
| The ad inbox, or runs started from it | [ad-inbox](subsystems/ad-inbox/README.md) | `server/lib/ads.ts`, `server/lib/agentRuns.ts`, `src/components/AdsView.tsx` |
| Login, users, roles, agent access | [accounts](subsystems/accounts/README.md) | `server/middleware/auth.ts`, `src/components/AdminView.tsx` |
| Page frame, styling, toasts, calls to the API | [web-core](subsystems/web-core/README.md) | `src/App.tsx`, `src/index.css`, `src/lib/api.ts` |
| Tools Claude Desktop can call | [mcp](subsystems/mcp/README.md) | `mcp/tools/` |
| The daily run, its config or its summary email | [runner](subsystems/runner/README.md) | `agent/runner/lib/dailyRun.ts` |
| A job site or its alert emails | [ad-sources](subsystems/ad-sources/README.md) | `agent/runner/lib/sources/` |
| Prompts, models, spend, the sandbox | [model-steps](subsystems/model-steps/README.md) | `agent/runner/lib/engine.ts`, `agent/runner/prompts/` |
| What the agent knows about the user | [profile-corpus](subsystems/profile-corpus/README.md) | `agent/profile/` |
| Write or run a test | [testing](testing.md) | — |
| Set something up or run a command | [README](../README.md) | `package.json` |
| Why the agent is built this way | [job-search-agent](job-search-agent.md), [in-app-agent](in-app-agent.md) | — |

## Parts

| Part | What it is | Why it is separate |
|---|---|---|
| `src/` | The React app | Runs in the browser |
| `server/` | The Express API. In production it also serves the built app | The only part that opens the database and the uploads folder |
| `mcp/` | An MCP server on stdio, for Claude Desktop | Started by Claude Desktop, with its own login to the API |
| `agent/runner/` | The job search agent's commands | Holds the mail, job-app and API credentials |
| `agent/profile/` | A search index of the user's own CVs and letters | It is what a model step can reach, so it holds no job-app credentials |

## How the parts talk

```text
 browser (src/) ──────┐
 Claude Desktop       │ HTTP /api, session cookie
   └ stdio ─ mcp/ ────┼────────────► server/ ──► SQLite, uploads/
 agent/runner/ ───────┘                │
      ▲                                │ spawns runner commands by path
      └────────────────────────────────┘

 agent/runner/ ──► alert mailbox (IMAP), summary mail (SMTP), job sites (HTTP)
              ──► Claude: `claude -p`, or the Claude API
              ──► agent/profile/ ──► index file, Ollama on the LAN
```

- **Everything goes through the API.** The browser, `mcp/` and the runner each
  log in and send the session cookie. None of them opens the database.
- **The server starts runner commands** for the UI's run buttons
  (`@file server/lib/agentRunner.ts`): a fixed script per kind, no shell, and
  an allowlist of environment variables. The only request value on the command
  line is a draft's ad id.
- **A model step's only tool is `search_profile`.** Under `claude -p` that is
  the MCP server in `agent/profile/`; on the Claude API the runner answers it
  in-process.

**Imports.** `server/`, `src/` and `agent/` import none of the other parts.
`mcp/` imports `server/types.ts` only. `agent/runner/` may import
`agent/profile/` and `agent/lib/`, never the reverse. The commands that check
this are in the content plan, "Project-specific checks".

## One ad, end to end

1. `agent:run` starts, from Windows Task Scheduler through
   `@file agent/runner/daily-run.sh` or from the inbox's "Run now".
2. It reads new alert emails. The matching connector turns each into ads, and
   `POST /api/ads` stores them as `new`, or as `duplicate`.
3. Title rules reject some. Claude pre-screens the rest from the title,
   company, location and deadline, and unpromising ones are dismissed.
4. The runner fetches the pages it may fetch, and the ad becomes `ready`.
   Claude evaluates the text: `suitable` or `unsuitable`.
5. One summary email lists what was kept. The daily run ends here.
6. The user clicks Draft. `POST /api/agent/runs` spawns `agent:draft`, which
   has `claude -p` write a cover letter and CV and posts them to
   `/api/ads/:id/draft`.
7. In one transaction the server creates an application with status `draft`,
   attaches the three files and marks the ad `drafted`.
8. The user answers the draft's open questions in the UI or through Claude
   Desktop, edits it, and sends it themselves.

The step functions are in `agent/runner/lib/dailyRun.ts` and `draftRun.ts`.

## Entry points

The full list, with where each is declared, is in the
[content plan](content-plan.md#entry-points). The main ones:

| Runs as | Starts at |
|---|---|
| The web app | `@file index.html` → `src/main.tsx` |
| The API | `@file server/index.ts`, which builds the app in `@file server/app.ts` |
| The MCP server | `@file mcp/index.ts` |
| The daily run | `@file agent/runner/commands/run.ts` |
| One draft | `@file agent/runner/commands/draft.ts` |

In development, Vite serves the app on 5173 and proxies `/api` to 3001. In
production, `npm start` builds the app and the API serves `dist/` itself.

## Where state and configuration live

| What | Where |
|---|---|
| Server settings | `.env` (see `.env.example`) |
| Database, attachment files | `DB_PATH`, `UPLOADS_DIR` |
| Agent settings, credentials, private prompts | `~/.config/job-agent/`: `config.json`, `env`, `prompts/` |
| Profile index | `~/.local/share/job-agent/profile.db`; can be rebuilt |
| Run lock, mail position, source counters, API spend, sandbox record, logs | `~/.local/state/job-agent/` |
| MCP server's login | `JOBAPP_*`, set by Claude Desktop |

`@file agent/lib/paths.ts` works out the three `job-agent` folders and follows
the `XDG_*_HOME` variables. The agent never reads the server's `.env`.

## Contracts and compatibility

- **The HTTP API has three clients**: `src/lib/api.ts`, `mcp/` and
  `agent/runner/lib/jobApp.ts`. A changed response can break any of them. Of
  their unit tests, only `mcp/`'s run against the real server.
- **The database outlives the code.** A schema change needs a migration: see
  [data-model](data-model.md#adding-a-field).
- **The agent's private config, ad states and draft format** are agreed in
  [job-search-agent](job-search-agent.md).

---

## Old reference, being moved

Everything below predates this page and covers only `agent/runner/`. It lists
files one by one, and is deleted as the three pages for that folder are written
([ad-sources](subsystems/ad-sources/README.md),
[model-steps](subsystems/model-steps/README.md),
[runner](subsystems/runner/README.md)). Until then it is the only detail on
those files. Where it disagrees with the code, the code is right.

### `agent/runner/` — the runner

The part of `agent/` that talks to job-app. It reads its credentials from
`~/.config/job-agent/env` and never from `process.env`.

`commands/sync.ts` is `npm run profile:sync`. It requires `syncFolder`, checks
Ollama, then runs `syncProfile` and prints what it copied and the build
summary. `commands/sandboxCheck.ts` is `npm run agent:sandbox-check`: it runs
the probes, prints pass or fail per property and records the CLI version only
when all pass. `commands/evaluate.ts` is `npm run agent:evaluate`: config,
runner config, private prompt and env, then the version gate, then
`runEvaluation`. `commands/draft.ts` is `npm run agent:draft -- <ad id>`:
the id, then config, the `drafting` key, the private prompt and both CV
templates and env, then `run.lock`, then `ensureSandboxVerified` (the
probes, if the installed `claude` hasn't passed), then `draftNamedAd`. Its
step is always `cliStep`, whatever `engine` says. `commands/collect.ts` is `npm run agent:collect`:
the `sources` key, runner config and the mail and job-app env, then
`openMailbox` and `runCollect`, closing the mailbox whatever happens. It runs
no `claude -p`, so it has no version gate. `commands/run.ts` is
`npm run agent:run`: every config key, prompt and env value it needs (no
`drafting` key, CV templates or `draft.md`; exit 2 before anything else),
then `acquireRunLock`, the profile index only when `syncFolder` is set, and
`runDaily` with the real dependencies; it prints `runOutputLines`, the
summary's own sentences.
`daily-run.sh` is what the scheduled task runs: it logs to
`~/.local/state/job-agent/logs/`, starts job-app if it isn't answering, and
runs `agent:run`. Each line formatter (`formatCollectReport`,
`formatEvaluationReport`, `formatDraftReport`, `formatSyncResult`,
`runOutputLines`) lives in `lib/`, since a command file runs on import.

`prompts/evaluate.framing.md` is the fixed head of the evaluation system
prompt; `prompts/evaluate.example.md` a synthetic example of the private
criteria that follow it. `prompts/draft.framing.md` and
`prompts/draft.example.md` are the same pair for drafting.

`lib/`:

- `env.ts` — `loadJobAppEnv(path)`, `loadMailEnv(path)` and
  `loadSmtpEnv(path)`: `util.parseEnv` of the env file, which gives
  `{ baseUrl, username, password }` and `{ host, username, password }` (the
  IMAP or the SMTP host, with the shared mail login), and `loadApiKey(path)`
  for `ANTHROPIC_API_KEY`. A missing file or variable is exit 2.
- `jobApp.ts` — `createJobAppClient(config)`: `listPendingSync`,
  `downloadAttachment`, `clearProfileSync(id, storedName)` (false on 409,
  through the request's `allow` list), `listAds(state)`, `getAd(id)`,
  `transitionAd(id, body)`, `ingestAd(input)` (201 new, 200 existing),
  `draftAd(id, upload)` (multipart: the five fields
  and three `text/plain` files) and `markReported(ids)`. There is no other way to create or change an
  application. It logs in lazily, re-logs in once on a 401, and
  turns every failure into a `CliError(1, …)`. Ad responses are checked
  against only the fields the runner reads.
- `runnerConfig.ts` — `loadRunnerConfig(path)`: `titleRules.reject` and
  `evaluation.{concurrency, perRunCap, timeoutMs}`, with defaults;
  `loadDraftConfig(path)`: the `drafting` key, read only by `agent:draft`;
  `loadSourcesConfig(path, connectors)`: the `sources` key, with every
  connector present (missing means disabled) and the exit-2 refusals;
  `loadDailyRunConfig(path)`: `handoverWaitDays` and `summary.recipient`,
  read only by `agent:run`; `loadEngineConfig(path)`: `engine` and `api`
  (models, effort, `perRunUsd`, `monthlyUsd`, prices), refusing an unpriced model under
  `"api"`.
- `mapLimit.ts` — `mapLimit(items, {limit, canStart}, fn)`, order-keeping
  bounded concurrency for the runs; once `canStart` is false no further item
  starts, and only the started items are returned.
- `engine.ts` — `cliStep(env, spec)`, a sandboxed `claude -p` step, which
  drafting uses directly; `createEngine(config, deps)` and
  `loadEngine(env, profile)` for the pre-screen and evaluation:
  `stepFor(spec)` gives a step's `RunStep`, a sandboxed `claude -p` under
  `"cli"` (with the `UNLIMITED` budget) or the API step under `"api"` (with a
  run budget charging `<stateDir>/api-spend.json`). It builds objects only,
  with no network or file I/O.
- `apiStep.ts` — `createApiStep(options)`: one Messages conversation per
  call, `search_profile` its only tool and answered in-process, at most 8
  tool rounds, the whole call under one `timeoutMs` signal, and the SDK's
  errors mapped onto the failure categories (a 401 or 403 also stops the
  budget). Every non-timeout API error is `model_failed` with a `detail`:
  status, the API's message and the request id. `MessagesApi` is the narrow
  client a fake satisfies.
- `apiBudget.ts` — `responseCost(price, usage)`, the `StepBudget` interface,
  `UNLIMITED`, and `createRunBudget`, which charges each response to the run
  and the month's ledger and stops new steps on `stop(reason)`, at
  `perRunUsd`, or once the month reaches `monthlyUsd`, in that order.
  `spend()` gives the run's and the month's figures once a call was made.
- `apiSpend.ts` — `createSpendLedger(path, now)`: `monthTotal()` and
  `add(usd)` over `api-spend.json` (`{ months: { "YYYY-MM": usd } }`, local
  months), re-read on every call and written through `state.ts`'s
  `writeState`, keeping only the current and previous month.
- `prompts.ts` — `buildSystemPrompt(framing, rules)`: the fixed framing
  first, then the private rules.
- `titleRules.ts` — `matchesReject(title, phrases)` (whole-word,
  case-insensitive, Unicode letters as word characters) and
  `screenTarget(ad, phrases)`.
- `screen.ts` — `screenNewAds(jobApp, phrases)`, which both runs call.
- `mailbox.ts` — `openMailbox(config)`: INBOX over IMAP (TLS, port 993),
  read-only, with ImapFlow's logger off. `messagesAfter(uid)` yields
  `AlertMessage`s in UID order through `toAlertMessage`, and `connectError`
  maps a rejected login and an unreachable host to `CliError(1, …)`.
- `state.ts` — `createRunnerState(stateDir)`: the mail watermark, the daily
  source counters and the source failure list (`removeFailures` drops the
  ones a sent summary covered), each a JSON file written through a temp file
  and a rename; `localDate(now)`, and the `readState`/`writeState` helpers
  the spend ledger reuses.
- `lock.ts` — `acquireRunLock(stateDir)` → `release`: `run.lock` created
  exclusively with the pid; a holder whose `/proc/<pid>/cmdline` still names
  `agent/runner/commands/run.ts`, `collect.ts` or `draft.ts` is `CliError(1, …)`; any other holder (gone,
  reused by an unrelated process, or unreadable) is removed and the lock
  taken once more.
- `handoverExpiry.ts` — `handoverExpired(ad, { waitDays, now })` (UTC
  first-seen plus the wait, or past an ISO deadline's local day; an ad with a
  Fetch request and a deadline waits for the deadline) and
  `dismissExpiredHandovers(jobApp, options)`, which also dismisses hand-over
  ads in `ready` or `suitable` past their deadline.
- `smtp.ts` — `sendMail(message, config, transport)`: the hand-written SMTP
  exchange over implicit TLS on 465 (`EHLO`, `AUTH PLAIN`, `MAIL FROM`,
  `RCPT TO`, `DATA`, `QUIT`), every reply code checked, a base64 body, a 30 s
  timeout. Failures are `CliError(1, …)`: unreachable, login refused, or the
  command refused with its code.
- `story.ts` — `storyOf(report, appUrl)`: the run in plain sentences, the
  opening ones ("Read 2 new emails. …") and one per problem (a failed or
  skipped step, a budget stop, retries, a failed ad with this run's detail
  and its job-app link, an empty alert, a block), plus the promising,
  set-aside and kept ads. `storyLines` is what both outputs print,
  `hasNews` whether there is anything to send, `adLink(appUrl, id)` the
  `#ad-<id>` link and `adName` "title, company".
- `summary.ts` — `composeSummary({ story, apiSpend, appUrl, lanUrl })`:
  subject and plain-text body from the story: the opening, each kept ad with
  its job-site link, fit summary and job-app link (plus a LAN one when
  `lanUrl` is set), the set-aside ads with reason and job-site
  link, the problems and a `Claude API:` spend line. Ad text goes through
  `oneLine`.
- `runOutput.ts` — `runOutputLines(report, appUrl)`: `agent:run`'s stdout,
  the story's sentences, `Kept:` lines, the `summary:` line and the `api:`
  line last.
- `counted.ts` — `counted(n, noun)`: "1 email", "2 emails".
- `oneLine.ts` — `oneLine(value)`: control characters and line breaks become
  spaces, so untrusted text can't start a line of its own.
- `stepFailure.ts` — `FailedAttempt` (ad id, title, source, category,
  optional detail), `failedAttempt(ad, failure)` and
  `formatFailedAttempt(step, attempt)`, the `<step> failed: …` line the
  evaluation and drafting reports print per failed attempt.
- `dailyRun.ts` — `runDaily(options)`, every dependency injected: collect,
  expire, one health check and the gate (`ensureSandboxVerified`, or `null`
  under `"api"`), then sync, pre-screen, fetch and evaluation under the
  budget's `canStart`, the spend check (the budget's stop reason and its
  `spend()`, on `report.apiSpend`), `gatherNews` (unreported `failed` ads and
  source failures, on `report.news`), then the summary. It never drafts. A
  `CliError` in a step is recorded as a failure and the run goes on;
  anything else propagates.
- `politeHttp.ts` — `createPoliteHttp(options)`: the only network path a
  connector has. It checks scheme and host on the URL and every redirect,
  sends fixed headers, spaces requests by `minDelayMs`, counts each open
  before the request and ends the source's day at its cap or first block.
- `sources/` — the connectors. `types.ts` holds the section 6 interface,
  `html.ts` the dependency-free `htmlToText`, `linksOf` and `jobPostingOf`,
  `common.ts` the host check and the fetch-then-extract step, and
  `index.ts` the `CONNECTORS` registry. `academicWork.ts`, `valtiolle.ts` and
  `nordea.ts` are automatic, `duunitori.ts` is hand-over with a `fetchAd`
  over the page's JSON-LD. Every `fetchAd` is called only by `fetchRun.ts`. Each file opens with
  what identifies its alerts and where the ad id, title and text sit.
  `fixtures/` holds synthetic alert bodies and ad pages only.
- `collectRun.ts` — `runCollect`: alerts after the watermark into ingests,
  then `screenNewAds`; it fetches no page. It returns per-source counts, and
  `formatCollectReport` prints them as one sentence.
- `fetchOutcome.ts` — `applyFetch` (a fetch result into a transition: a
  failure is a same-state attempt from `new` or `awaiting_handover`) and
  `recordBlocked`, used by the fetch.
- `fetchRun.ts` — `runFetch`: each enabled source with a `fetchAd`, its
  waiting ads (`awaiting_handover` for a hand-over source, `new` for an
  automatic one) with a Fetch request or, under `fetch: "automatic"`, a
  promising verdict, oldest first, until the day ends.
- `prescreen.ts` / `prescreenRun.ts` — `prescreenAd(ad, runStep)`: title,
  company, location and deadline as JSON on stdin, `unsure` mapped to
  `promising`; `runPrescreen`: the unscreened hand-over ads in
  `awaiting_handover` and automatic ads in `new`, oldest first, up to
  `perRunCap` through `mapLimit`. A not-promising ad is dismissed at once and
  reported under `setAside`. A failure stores nothing.
- `sandbox.ts` — the one way the runner starts `claude -p`: `sandboxArgs`
  (the fixed flag list), `sandboxEnv` (the allowlist), `profileMcpConfig`,
  `stepSchema` (zod → JSON Schema without `$schema` or `maxItems`), `spawnSandboxed` (fresh
  empty cwd, stdin, timeout) and `runSandboxed`, which parses the JSON
  envelope into `ok` or a failure category.
- `sandboxProbes.ts` / `sandboxCanary.ts` — the gate's two real runs (benign
  with canary project files in the parent directory, hostile) and the judging
  of their `stream-json` events.
- `sandboxCheck.ts` — the `sandbox-check.json` record,
  `requirePassedCheck(claudeBin, stateDir)` for `agent:evaluate` and
  `agent:draft`, `verifySandbox` (probes, then the record only if all pass)
  and `ensureSandboxVerified`, `agent:run`'s gate, which probes only when the
  record doesn't match the installed version.
- `evaluate.ts` — `evaluateAd(ad, runStep)`: the ad as JSON on stdin, the
  output checked again with zod, `unsure` mapped to `suitable` with the fixed
  first reason.
- `evaluationRun.ts` — `runEvaluation`: screen `new` ads, check Ollama, then
  evaluate the oldest `perRunCap` ready ads through `mapLimit` at
  `concurrency`; a failure is a same-state transition with its category.
  `kept` lists the ads moved to `suitable` with their fit summary.
- `draftOutput.ts` — the drafting step's zod schema and `checkDraft`, which
  answers `ask_mismatch` unless the `[[ASK:id]]` markers in the cover letter
  and CV are exactly the question ids.
- `draft.ts` — `writeDraft(ad, templates, runStep)`: the ad, its evaluation
  and both CV templates as JSON on stdin, the output checked again.
- `draftApplication.ts` — `buildDraft(ad, output, naming)`: company and role
  fallbacks, `notes`, the file names (`fileComponent`) and the saved ad.
- `draftRun.ts` — `draftNamedAd(options, adId)`: check Ollama, read the ad
  and require `suitable` (either refusal is `CliError(1, …)`, touching no
  ad), then draft it; a failure is a same-state transition with its
  category. `formatDraftReport` is the one result line.
- `sync.ts` — `syncProfile({ jobApp, config, store, ollama })`: copies the
  marked attachments into `syncFolder` as `<id>-<safe name>`, rebuilds the
  index, then clears each mark with the `storedName` it listed, so a file
  replaced mid-run keeps its mark and is returned under `changed`. It does
  no health check.
