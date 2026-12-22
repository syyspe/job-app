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
open:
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
| [architecture](architecture.md) | Done | Where to look, parts, how they talk, entry points |
| [data-model](data-model.md) | Done | Tables, row and domain types, the two hand-kept type copies |
| [testing](testing.md) | Done | Where each kind of test lives, helpers and fakes, how to run them, port limits |

### Tier 2 — subsystems (`docs/subsystems/<name>/`)

| Doc | Status | Covers |
|---|---|---|
| [api-core](subsystems/api-core/README.md) | Done | Startup, mount order, errors, logging, configuration, migrations |
| [web-core](subsystems/web-core/README.md) | Done | App shell, API client, toasts, design tokens and CSS ownership |
| [accounts](subsystems/accounts/README.md) | Done | Login, sessions, roles, agent access, the Admin page, the seed |
| [applications](subsystems/applications/README.md) | Done | Applications, attachments and open questions, client and server |
| [ad-inbox](subsystems/ad-inbox/README.md) | Done | Ads and runs started from the UI, client and server |
| [mcp](subsystems/mcp/README.md) | Done | The MCP server Claude Desktop uses |
| [profile-corpus](subsystems/profile-corpus/README.md) | Done | The profile index, its search and its commands |
| [runner](subsystems/runner/README.md) | Done | The daily run, runner config and state, job-app client, sync, summary mail |
| [ad-sources](subsystems/ad-sources/README.md) | Done | Mailbox, connectors, title rules, page fetching |
| [model-steps](subsystems/model-steps/README.md) | Done | Pre-screen, evaluation and drafting; the two engines, spend caps, sandbox |

### Tier 3 — modules (`docs/subsystems/<name>/modules/`)

| Doc | Status | Covers |
|---|---|---|
| [migrations](subsystems/api-core/modules/migrations.md) | Done | Startup migrations: order, and the table rebuilds SQLite forces, including the seed's own, whose copy of `applications` lacks `archived` |
| [markdown-edits](subsystems/applications/modules/markdown-edits.md) | Done | Edited copies of `.md` attachments, and `[[ASK:qN]]` answers |
| [ad-states](subsystems/ad-inbox/modules/ad-states.md) | Done | Transitions, attempts, duplicates, and when stored text is cleared |
| [sandbox](subsystems/model-steps/modules/sandbox.md) | Done | How `claude -p` is confined, and the check that proves it |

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
2. Tier 2: all ten pages. Written.
3. Tier 3: all four pages. Written.

### Still to change outside `docs/`

Two files change when the baseline ships: `CLAUDE.md`'s Architecture section,
which still says there is no content plan, and any `README.md` text about
`docs/` that no longer holds.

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
| 2026-12-22 | `docs-baseline` | Pass 2, Tier 2, first part: seven pages written, `api-core`, `web-core`, `accounts`, `applications`, `ad-inbox`, `mcp`, `profile-corpus`; their old text removed from `architecture`. No rows added or removed, no corrections to Tier 1. Left in this tier: `ad-sources`, `model-steps`, `runner`, then its re-scan | exit 0; 112/172 covered, 60 more in open areas; 14 docs |
| 2026-12-22 | `docs-baseline` | Pass 2, Tier 2, second part: `ad-sources`, `model-steps` and `runner` written; the last old text removed from `architecture`, now Done; `open` emptied and the planned scope deleted. Re-scan of the tier: no rows added or removed, no corrections to Tier 1. Tier 2 is done; next Tier 3's four candidates | exit 0; 172/172 covered, 0 in open areas; 17 docs |
| 2026-12-22 | `docs-baseline` | Pass 2, Tier 3: `migrations`, `markdown-edits`, `ad-states` and `sandbox` written. Re-scan: no rows added or removed. One correction pushed up: `ad-inbox` now says that attempts are counted across steps. Pass 2 is done; next Pass 3, the audit | exit 0; 172/172 covered, 0 in open areas; 21 docs |
