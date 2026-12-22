# Documentation content plan

The index of everything under `docs/`. Read it before reading or writing a
doc, and update it in the same commit as the docs it describes. How docs are
written and checked: `.claude/skills/document/SKILL.md`.

## What these docs are for

1. **Claude, first:** plan a stream, make a change or answer a question about
   the app after reading as little as possible.
2. **A person, equally able to use them:** understand and navigate the code
   without Claude's help.

So, on top of the `document` skill's rules:

- **Route first.** `architecture.md` opens with a "Where to look" table, from
  a task or question to the one page and the files that answer it. Every
  subsystem page has the same for its own area.
- **One page per kind of work.** Subsystems follow features, client and server
  together, because that is how streams change the code. A typical stream
  should need the architecture page and one or two subsystem pages.
- **Short.** Stage 2 reads this file and `architecture.md` for every stream:
  aim for under 150 lines each, and under 200 for a subsystem page. Move
  detail down a tier rather than growing a page.
- **Say what the code can't show quickly:** which file owns what, flows across
  files, rules and their reasons. Don't restate what reading one short
  function would tell.
- **Tests are signposted, not described.** `testing.md` says where each kind
  of test lives and which helpers exist. Each subsystem page names its own
  test files and helpers in a line or two.

## Baseline

- Read at commit `4aa3d9c`, clean tree, 2026-12-22.
- Run there, all passing: `npm run build`, `npm run lint`,
  `npm test -- --maxWorkers=2` (133 files, 1323 tests).
- Not run: the Playwright suites, and every `agent:*`, `profile:*` and `mcp`
  command (they need private configuration, a mailbox, Ollama or an API key).
  What the docs say about those comes from reading the code.

## Inventory

The files the docs have to cover. `doc-check.py` reads this block. Values are
git pathspecs, separated by spaces: a directory ends in `/`, wildcards follow
git's pathspec rules. Binary files are never counted, whatever they're named.

```inventory
include: agent/ mcp/ server/ src/ index.html
exclude: *.test.ts *.test.tsx agent/test/ mcp/test/ server/test/ src/test/ agent/runner/lib/sources/fixtures/
open: agent/ mcp/ server/index.ts server/app.ts server/seed.ts server/lib/ server/middleware/ server/routes/ src/*.css src/App.tsx src/main.tsx src/components/ src/lib/
```

- `include` — where the product's own source lives.
- `exclude` — inside `include`, but deliberately not documented. Say why for
  each, below.
- `open` — areas known to need a doc that nobody has written yet. A file here
  has a home but isn't covered; the coverage line counts it separately.

That is 172 files, by `git ls-files` with these pathspecs: `agent/` 76,
`src/` 43, `server/` 42, `mcp/` 10 and `index.html`.

Excluded on purpose, so that a test edit never marks a doc stale:

- `*.test.ts`, `*.test.tsx` — unit tests, each beside the file it tests.
- `agent/test/`, `mcp/test/`, `server/test/`, `src/test/` — test helpers,
  fakes and setup. `testing.md` says what is there.
- `agent/runner/lib/sources/fixtures/` — synthetic alert mails and ad pages.

Outside the inventory: `e2e/`, `public/` and the root configs, which
`testing.md` and `architecture.md` mention, and `.claude/`, `brief/` and
`plans/`, which are the development process rather than the product.

## Entry points

Where the program starts, and where that is declared. Change this table when
a manifest, build config or CI file adds or removes one.

| Entry point | Declared in | What starts there |
|---|---|---|
| `index.html` → `src/main.tsx` | Vite's default entry; `npm run dev`, `npm run build` | The React app |
| `server/index.ts` | `package.json`: `dev:server`, `start` | The API, which also serves `dist/` |
| `server/seed.ts` | `package.json`: `seed` | Creates the first user |
| `mcp/index.ts` | `package.json`: `mcp` | The job-app MCP server, on stdio |
| `agent/profile/index.ts` | `package.json`: `profile:mcp` | The `search_profile` MCP server, on stdio |
| `agent/profile/commands/build.ts` | `package.json`: `profile:index` | Builds the profile index |
| `agent/profile/commands/health.ts` | `package.json`: `profile:health` | Checks Ollama |
| `agent/profile/commands/search.ts` | `package.json`: `profile:search` | Searches the index from the shell |
| `agent/runner/commands/sync.ts` | `package.json`: `profile:sync` | Copies marked attachments and rebuilds the index |
| `agent/runner/commands/sandboxCheck.ts` | `package.json`: `agent:sandbox-check` | Probes the `claude -p` sandbox |
| `agent/runner/commands/evaluate.ts` | `package.json`: `agent:evaluate` | Screens and evaluates ads |
| `agent/runner/commands/draft.ts` | `package.json`: `agent:draft`; spawned by `server/lib/agentRunner.ts` | Drafts one application |
| `agent/runner/commands/collect.ts` | `package.json`: `agent:collect`; spawned by `server/lib/agentRunner.ts` | Reads alert mail into ads |
| `agent/runner/commands/run.ts` | `package.json`: `agent:run`; spawned by `server/lib/agentRunner.ts` | The daily run |
| `agent/runner/daily-run.sh` | The user's Windows scheduled task (README, "Daily run") | Starts job-app if it is down, then `agent:run` |

The only CI workflow, `.github/workflows/claude-review.yml`, reviews pull
requests. It builds and tests nothing.

## Index

Status: **Planned** (agreed, file not written yet — links to it are reported
as pending, not broken), **In progress** (a draft that's incomplete), **Done**
(read against the code it describes). `doc-check.py` reports a Done doc whose
sources changed since its last commit as STALE; there's no Outdated status to
keep by hand.

### Tier 1 — system (`docs/`)

| Doc | Status | Covers |
|---|---|---|
| [architecture](architecture.md) | In progress | Where to look, parts, how they talk, entry points. The page is written; old text still to be moved sits below it: see "Replacing the old architecture page" |
| [data-model](data-model.md) | Done | Tables, row and domain types, the two hand-kept type copies |
| [testing](testing.md) | Done | Where each kind of test lives, helpers and fakes, how to run them, port limits |

### Tier 2 — subsystems (`docs/subsystems/<name>/`)

| Doc | Status | Covers |
|---|---|---|
| [api-core](subsystems/api-core/README.md) | Planned | Startup, mount order, errors, logging, configuration, migrations |
| [web-core](subsystems/web-core/README.md) | Planned | App shell, API client, toasts, design tokens and CSS ownership |
| [accounts](subsystems/accounts/README.md) | Planned | Login, sessions, roles, agent access, the Admin page, the seed |
| [applications](subsystems/applications/README.md) | Planned | Applications, attachments and open questions, client and server |
| [ad-inbox](subsystems/ad-inbox/README.md) | Planned | Ads and runs started from the UI, client and server |
| [mcp](subsystems/mcp/README.md) | Planned | The MCP server Claude Desktop uses |
| [profile-corpus](subsystems/profile-corpus/README.md) | Planned | The profile index, its search and its commands |
| [runner](subsystems/runner/README.md) | Planned | The daily run, runner config and state, job-app client, sync, summary mail |
| [ad-sources](subsystems/ad-sources/README.md) | Planned | Mailbox, connectors, title rules, page fetching |
| [model-steps](subsystems/model-steps/README.md) | Planned | Pre-screen, evaluation and drafting; the two engines, spend caps, sandbox |

### Tier 3 — modules (`docs/subsystems/<name>/modules/`)

Candidates. Pass 2 confirms each or drops it.

| Doc | Status | Covers |
|---|---|---|
| [migrations](subsystems/api-core/modules/migrations.md) | Planned | Startup migrations: order, and the table rebuilds SQLite forces, including the seed's own, whose copy of `applications` lacks `archived` |
| [markdown-edits](subsystems/applications/modules/markdown-edits.md) | Planned | Edited copies of `.md` attachments, and `[[ASK:qN]]` answers |
| [ad-states](subsystems/ad-inbox/modules/ad-states.md) | Planned | Transitions, attempts, duplicates, and when stored text is cleared |
| [sandbox](subsystems/model-steps/modules/sandbox.md) | Planned | How `claude -p` is confined, and the check that proves it |

### Stream contracts and records (`docs/`)

Not tiers: these record what multi-stream work agreed on, and why. They are
the authority for those decisions, so they stay where they are, under their
own names (code, briefs and plans cite them by path and section). The
baseline and audits don't rewrite, merge or remove them. A stream that
changes a contract edits it in its own PR. They have no `sources` line, so
`doc-check` checks their links but never calls them stale. Subsystem pages
link to them instead of restating them.

| Doc | Status | Covers |
|---|---|---|
| [job-search-agent](job-search-agent.md) | Kept | Contracts of streams 033–040: pipeline, permissions, private config, ad data, connectors, daily run |
| [in-app-agent](in-app-agent.md) | Kept, live: 052 is open | Contracts of streams 048–052: engines, spend, runs from the UI, cut-over |
| [ad-inbox-review](ad-inbox-review.md) | Kept | The 2026-11-23 review that led to the later inbox streams |

### Generation order

1. Tier 1: `architecture`, `data-model`, `testing`. Written.
2. Tier 2, shared areas first: `api-core`, `web-core`, `accounts`,
   `applications`, `ad-inbox`, `mcp`, `profile-corpus`, `ad-sources`,
   `model-steps`, `runner`.
3. Tier 3, in the order of their parents.

### Planned scope

The pages each file is planned to go to; every inventory file is in exactly
one line. When a page is written these become its `sources`: delete its line
here and narrow `open` to what is left. Tier 3 pages describe files that stay
in their parent's line.

A page's `sources` may also name a file another page is home to, when it
makes claims about it. `architecture.md` does this for the entry files, so
`doc-check` counts those as covered already. They stay in `open` and in the
lines below until their own page is written.

```planned-scope
api-core: server/index.ts server/app.ts server/middleware/contentType.ts server/middleware/errors.ts server/middleware/requestLogging.ts server/routes/config.ts server/lib/config.ts server/lib/httpError.ts server/lib/logger.ts server/lib/migrations.ts
web-core: src/main.tsx src/App.tsx src/App.css src/index.css src/components/NavBar.tsx src/components/ToastHost.tsx src/components/ToastProvider.tsx src/lib/api.ts src/lib/apiAction.ts src/lib/toast.ts src/lib/dates.ts src/components/Pagination.tsx src/lib/paging.ts
accounts: server/seed.ts server/lib/seed.ts server/lib/users.ts server/lib/passwords.ts server/lib/cookies.ts server/middleware/auth.ts server/routes/auth.ts server/routes/users.ts src/admin.css src/components/LoginForm.tsx src/components/AdminView.tsx src/components/User*.tsx src/lib/roles.ts
applications: server/routes/applications.ts server/routes/attachments.ts server/routes/questions.ts server/lib/applications.ts server/lib/askMarkers.ts server/lib/files.ts server/lib/markdownEdits.ts server/lib/uploads.ts server/lib/validation.ts src/applications.css src/components/Application*.tsx src/components/ArchivedToggle.tsx src/components/Attachment*.tsx src/components/OpenQuestions.tsx src/lib/sorting.ts src/lib/status.ts
ad-inbox: server/routes/ads.ts server/routes/agentRuns.ts server/lib/ad*.ts server/lib/agent*.ts src/ads.css src/components/Ad[LRs]*.tsx src/components/AgentRunPanel.tsx src/lib/ad*.ts src/lib/agentRuns.ts src/lib/useAgentRuns.ts src/lib/sources.ts
mcp: mcp/
profile-corpus: agent/lib/ agent/profile/
ad-sources: agent/runner/commands/collect.ts agent/runner/lib/sources/ agent/runner/lib/collectRun.ts agent/runner/lib/mailbox.ts agent/runner/lib/politeHttp.ts agent/runner/lib/fetch*.ts agent/runner/lib/screen.ts agent/runner/lib/titleRules.ts
model-steps: agent/runner/commands/draft.ts agent/runner/commands/evaluate.ts agent/runner/commands/sandboxCheck.ts agent/runner/prompts/ agent/runner/lib/api*.ts agent/runner/lib/draft*.ts agent/runner/lib/engine.ts agent/runner/lib/eval*.ts agent/runner/lib/mapLimit.ts agent/runner/lib/prescreen*.ts agent/runner/lib/prompts.ts agent/runner/lib/sandbox*.ts agent/runner/lib/stepFailure.ts
runner: agent/runner/daily-run.sh agent/runner/commands/run.ts agent/runner/commands/sync.ts agent/runner/lib/counted.ts agent/runner/lib/dailyRun.ts agent/runner/lib/env.ts agent/runner/lib/handoverExpiry.ts agent/runner/lib/jobApp.ts agent/runner/lib/lock.ts agent/runner/lib/oneLine.ts agent/runner/lib/runnerConfig.ts agent/runner/lib/runOutput.ts agent/runner/lib/smtp.ts agent/runner/lib/state.ts agent/runner/lib/story.ts agent/runner/lib/summary.ts agent/runner/lib/sync.ts
```

### Replacing the old architecture page

The lower half of `architecture.md`, "Old reference, being moved", is a
file-by-file reference from before this plan. When a subsystem page is
written, move the old text it takes over into it, re-read against the code,
and delete that text in the same commit. Nothing is dropped only because it
was long. When the last of it is gone, delete the heading too and set the row
to Done.

Two files outside `docs/` change when the baseline ships: `CLAUDE.md`'s
Architecture section, which still says there is no content plan, and any
`README.md` text about `docs/` that no longer holds.

## Project-specific checks

Checks that depend on this stack, which `doc-check.py` deliberately doesn't
know. `/document audit` shows them to the user before running any.

**Import direction.** Relative imports in this TypeScript code always name
the path, so a search shows them. Which part may import which:

- `server/`, `agent/` and `src/` import none of the other parts.
- `mcp/` imports only `server/types.ts`, for types and the `AD_STATES` and
  `STATUSES` constants. Its tests also start the real server.
- `agent/runner/` may import `agent/profile/` and `agent/lib/`, never the
  reverse.

Clean is no output from any line (run from the repo root; `git grep` exits 1
when it finds nothing):

```bash
git grep -nE "(from|import\(|import) ?['\"]\.[^'\"]*/(agent|mcp|src)/" -- server
git grep -nE "(from|import\(|import) ?['\"]\.[^'\"]*/(server|mcp|src)/" -- agent
git grep -nE "(from|import\(|import) ?['\"]\.[^'\"]*/(server|mcp|agent)/" -- src
git grep -nE "(from|import\(|import) ?['\"]\.[^'\"]*/runner/" -- agent/profile agent/lib
git grep -nE "(from|import\(|import) ?['\"]\.[^'\"]*/(server|agent|src)/" -- mcp ':(exclude)*.test.ts' ':(exclude)mcp/test/' | grep -v 'server/types.ts'
```

The searches can't show the couplings that aren't imports: `server/` starts
runner commands by path (`server/lib/agentRunner.ts`), and `src/`, `mcp/` and
`agent/runner/` depend on the API over HTTP.

## Pass log

One line per documentation change that wasn't part of a feature's Ship step:
the baseline, audits, larger restructurings.

| Date | Branch | What changed | doc-check |
|---|---|---|---|
| 2026-12-22 | `docs-baseline` | Pass 1: inventory and plan; the stream contracts indexed as they are | exit 0; 0/172 covered, 172 in open areas; 5 docs |
| 2026-12-22 | `docs-baseline` | Pass 2, Tier 1: `data-model` and `testing` written; `architecture` written above its old text, minus the parts the two new pages took over. No rows added or removed | exit 0; 15/172 covered, 157 more in open areas; 7 docs |
