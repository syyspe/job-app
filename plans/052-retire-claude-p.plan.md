---
brief: brief/052-retire-claude-p.md
branch: 052-retire-claude-p
date: 2026-12-22
---

# Retire the `claude -p` engine for the pre-screen and evaluation — Plan

## Context

The pre-screen and evaluation can run on `claude -p` (`"cli"`, still the
default) or on the Claude API. The user's config has said `"api"` since late
November and the daily runs have worked on it since. This removes the unused
`"cli"` path. Drafting keeps running on `claude -p` and is not changed, so
`cliStep`, `sandbox.ts`, the probes and canary, the version record,
`ensureSandboxVerified`, `agent:sandbox-check` and `fakeClaude.ts` all stay.

## Affected files

Code, under `agent/runner/`:

- `lib/runnerConfig.ts` — `engine` accepts only `"api"`, or no key.
  `loadEngineConfig` returns the `ApiConfig` and always requires prices.
- `lib/engine.ts` — `cliEngine`, `Engine.kind` and `EngineDeps.env` go;
  `createEngine` takes an `ApiConfig`. `cliStep` stays, for drafting.
- `lib/sandboxCheck.ts` — `requirePassedCheck` goes; fix the comment on
  `ensureSandboxVerified`, which is now `agent:draft`'s gate.
- `lib/dailyRun.ts` — `gate`, `passGate` and `report.sandbox` go; `budget`
  becomes required.
- `lib/apiBudget.ts` — `UNLIMITED` goes: nothing uses it any more.
- `lib/story.ts` — the "Sandbox re-verified" sentence goes.
- `commands/evaluate.ts`, `commands/run.ts` — the gate and its imports go.
- `commands/sandboxCheck.ts`, `commands/draft.ts`, `lib/env.ts`,
  `lib/apiSpend.ts` — comments that mention the engine choice or say the
  record is for `agent:evaluate`.

Tests:

- `agent/test/fakeAnthropicServer.ts` — new: a local HTTP server that answers
  `POST /v1/messages`, for commands run as processes.
- `agent/test/dailyRunFixture.ts` — no `gate`; a default budget.
- `lib/{runnerConfig,engine,sandboxCheck,dailyRun,dailyRun.budget,story,runOutput,apiBudget}.test.ts`,
  `commands/{evaluate,run,draft}.test.ts`.

Docs outside `docs/`: `README.md`, `CLAUDE.md`.

## Work order

1. `Command tests on the API`: move `evaluate.test.ts` and `run.test.ts` to
   `engine: "api"`, so they no longer depend on the path being removed.
   - Add `startFakeAnthropicServer()`, shaped like `startFakeOllama`
     (`createServer`, port 0, `url`, `close`). It answers every
     `POST /v1/messages` with `message('end_turn', [text('{}')])` from
     `fakeAnthropic.ts`.
   - The SDK reads `ANTHROPIC_BASE_URL` from the process environment, so the
     test passes the fake's URL there. No production code changes for this.
   - Both tests' configs get `engine: "api"` and prices for the two default
     models, and their env files get `ANTHROPIC_API_KEY=sk-test`.
   - `evaluate.test.ts` keeps `fakeClaude` only for the "unverified CLI
     version" test, which writes its own `"cli"` config until step 2.

   — test: none: no behaviour change
2. `API is the only engine`: remove the `"cli"` choice.
   - In the schema: `engine: z.literal('api', { error: 'only "api" is
     supported: remove the key' }).optional()`.
   - `loadEngineConfig` returns `config.api` after the price check, which now
     always runs. `createEngine(api, deps)` builds the API engine directly;
     drop `cliEngine`, `kind` and `EngineDeps.env`. `run.ts`'s `gate` becomes
     `async () => null` until step 3.
   - Remove the gate from `evaluate.ts`, then `requirePassedCheck` and its
     tests. Keep "a missing CLI exits 2 naming it" by testing it through
     `ensureSandboxVerified`, and keep the record's read/write assertion.
   - Delete the `"cli"` tests in `engine.test.ts` and `runnerConfig.test.ts`,
     and the "unverified CLI version" test. Drop `fakeClaude` and the check
     record from `evaluate.test.ts`.

   — test: `runnerConfig.test.ts`: `engine "cli" is an exit-2 error saying to
   remove the key`, `no engine key loads the API settings`, `no engine key
   and no prices is an exit-2 error naming the model`; `evaluate.test.ts`:
   `a config that still says "cli" exits 2 before logging in to job-app`
3. `Daily run without the gate`: remove the sandbox from `runDaily`.
   - Drop `gate`, `passGate`, `DailyReport.sandbox` and the story sentence,
     then `gate()`, `CLAUDE_BIN` and the sandbox imports in `run.ts`.
   - Make `budget` required and delete `UNLIMITED` with its test. The
     fixture's default is a `createRunBudget` on `memoryLedger()`, whose
     `spend()` is null until something is charged, as now.
   - Red: take `'gate'` out of the expected step lists in `dailyRun.test.ts`
     and `dailyRun.budget.test.ts`. They fail while the fixture's gate is
     still called.
   - With the code: delete the two gate tests, the re-verified story test,
     and `sandbox: null` from the `story` and `runOutput` tests' reports.

   — test: `dailyRun.test.ts`: `steps run in order, nothing is drafted, and
   the kept ad is in the summary`
4. `README and CLAUDE.md`: describe the API for the pre-screen and
   evaluation, and `claude -p` for drafting only.
   - README "Profile corpus": `search_profile` is the only tool of every
     model step, not only of `claude -p` steps.
   - README "Ad evaluation": the API key and prices become part of Setup. The
     sandbox-check step and the `agent:sandbox-check` command move to "Ad
     drafting". "Engine" becomes "Claude API": no `"cli"`, no "going back is
     one edit", and `engine` is gone from the example.
   - README "Ad drafting", "Alert sources" and "Daily run": drop the engine
     conditions, and the sandbox check from the daily run.
   - CLAUDE.md's "Ad evaluation" command entry, including `agent:run`'s
     "re-runs the sandbox check itself".
   - The code comments listed under Affected files.

   — test: none: no behaviour change

## Assumptions

- The `engine` key goes, although the brief's item 1 says it stays — with one
  value left it chooses nothing. `docs/in-app-agent.md` §8 already says 052
  removes it, and the user agreed on 2026-12-22.
- `"engine": "api"` is still accepted — the user's config has it, and the next
  scheduled run must work without an edit. The docs stop mentioning the key.
- `"engine": "cli"` exits 2 instead of being ignored — otherwise a config that
  asks for the subscription would silently spend API credits.
- `agent:draft` and `agent:collect` still ignore the key, whatever it says —
  they never read it.
- The brief's two-week condition counts as met — the logs show API spend from
  27 November to 20 December. The days without it had Ollama down (9
  December), no network (19 December) or nothing to screen (21 December).
- Losing the fallback is accepted — in an API outage, ads stay queued or are
  retried, and the third failed evaluation attempt fails an ad, which can be
  retried from the inbox. Going back means reverting the PR.

## Tests

- New: the four tests named in step 2.
- Updated: the step lists in `dailyRun.test.ts` and
  `dailyRun.budget.test.ts`; `evaluate.test.ts` and `run.test.ts` on the API;
  `engine.test.ts` without `kind`; `draft.test.ts`'s `engine "api" in config
  still drafts on claude -p` stays and must pass unchanged.
- Failure cases: `engine` set to anything but `"api"`, or a model without a
  price → `CliError(2)`, one stderr line naming the file and field, before the
  lock and before any job-app login.
- Verification command: `npm test -- --maxWorkers=2`, `npm run build`,
  `npm run lint`, `npm run test:e2e` (check ports 5173 and 3001 first).

## Docs

- Update: `docs/in-app-agent.md` — the diagram, §3, §4's "CLI engine only"
  remark, §6's "required only under", §8, and the Streams row to `done`. The
  plan commit sets that row to `in progress`, as the Streams rules ask.
- Update: `docs/job-search-agent.md` — the diagram, §1's table and fan-out,
  §2 (the `claude -p` rules and the gate apply to drafting only), the failure
  categories' `engine: "api"` remark, §9 (step 3 and the re-verification
  sentence) and §10's pre-screen bullet.
- Update: `docs/subsystems/model-steps/README.md` — "The two engines" becomes
  how each step runs; the engine row and the sandbox check paragraph.
- Update: `docs/subsystems/model-steps/modules/sandbox.md` — the callers table
  and the engine remark below it.
- Update: `docs/subsystems/runner/README.md` — the commands table, daily run
  step 3 and the `loadEngineConfig` row.
- Update: `docs/architecture.md` and `docs/content-plan.md` — wording on the
  engines, and "052 is open".
- Leave: `docs/ad-inbox-review.md` — a dated review, so history.
- New: none.

## Proof

1. `d=$(mktemp -d); mkdir -p $d/.config/job-agent; echo '{"ollamaUrl":"http://127.0.0.1:1","embeddingModel":"m","corpus":[{"path":"/tmp","label":"facts"}],"engine":"cli"}' > $d/.config/job-agent/config.json; env -u XDG_CONFIG_HOME HOME=$d node agent/runner/commands/evaluate.ts; echo "exit $?"`
   — one line saying only `"api"` is supported, then exit 2
2. `npx vitest run --reporter=verbose agent/runner/lib/dailyRun.test.ts agent/runner/lib/sandboxCheck.test.ts agent/runner/commands/evaluate.test.ts agent/runner/commands/draft.test.ts`
   — the daily run and evaluation pass with no sandbox check, and drafting's
   re-verification tests pass
3. None — done by 054.
4. `npx vitest run --reporter=verbose agent/profile/index.test.ts agent/profile/server.test.ts`
   — the `search_profile` stdio server's tests pass
5. `grep -rn 'claude -p' README.md CLAUDE.md docs`
   — every hit is about drafting, its sandbox check, or history
6. `npm test -- --maxWorkers=2`
   — `Test Files N passed`, `Tests N passed`; the E2E run is in Verification

---

**Next stage:** run `/sdlc`.
