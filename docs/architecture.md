# Architecture

<!-- sources: index.html server/index.ts server/app.ts server/lib/agentRunner.ts mcp/index.ts agent/lib/paths.ts agent/runner/daily-run.sh agent/runner/commands/draft.ts agent/runner/commands/run.ts agent/runner/lib/dailyRun.ts agent/runner/lib/draftRun.ts -->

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
| How good the agent's verdicts are | [model-steps](subsystems/model-steps/README.md#the-evals) | `agent/runner/commands/eval.ts`, `agent/runner/lib/eval*.ts` |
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
              ──► Claude: the Claude API; `claude -p` for drafting
              ──► agent/profile/ ──► index file, Ollama on the LAN
```

- **Everything goes through the API.** The browser, `mcp/` and the runner each
  log in and send the session cookie. None of them opens the database.
- **The server starts runner commands** for the UI's run buttons
  (`@file server/lib/agentRunner.ts`): a fixed script per kind, no shell, and
  an allowlist of environment variables. The only request value on the command
  line is a draft's ad id.
- **A model step's only tool is `search_profile`.** For drafting, on
  `claude -p`, that is the MCP server in `agent/profile/`; for the pre-screen
  and evaluation, on the Claude API, the runner answers it in-process.

**Imports.** `server/`, `src/` and `agent/` import none of the other parts.
`mcp/` imports `server/types.ts` only. `agent/runner/` may import
`agent/profile/` and `agent/lib/`, never the reverse. The commands that check
this are in the content plan, "Project-specific checks".

## One ad, end to end

1. `agent:run` starts, from Windows Task Scheduler through
   `@file agent/runner/daily-run.sh` or from the inbox's "Run now". It prints
   each step and ad as it goes, to the day's log or the inbox's run panel.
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
production, `npm start` builds the app and the API serves `dist/` itself. The
favicon and the font come from `public/`, which Vite copies as it is.

## Where state and configuration live

| What | Where |
|---|---|
| Server settings | `.env` (see `.env.example`) |
| Database, attachment files | `DB_PATH`, `UPLOADS_DIR` |
| Agent settings, credentials, private prompts, labelled eval cases | `~/.config/job-agent/`: `config.json`, `env`, `prompts/`, `evals/cases.json` |
| Profile index | `~/.local/share/job-agent/profile.db`; can be rebuilt |
| Run lock, mail position, source counters, API spend, sandbox record, logs | `~/.local/state/job-agent/` |
| MCP server's login | `JOBAPP_*`, set by Claude Desktop |

`@file agent/lib/paths.ts` works out the three `job-agent` folders and follows
the `XDG_*_HOME` variables. The agent never reads the server's `.env`.

## Contracts and compatibility

- **The HTTP API has three clients**: `src/lib/api.ts`, `mcp/` and
  `agent/runner/lib/jobApp.ts`. A changed response can break any of them. Of
  their unit tests, only `mcp/`'s run against the real server.
- **A JSON body over 1 MB is a 413 for all three**: see
  [api-core](subsystems/api-core/README.md#a-request-in-mount-order).
- **An unknown path or method under `/api` is a JSON error for all three**, as
  any other failure is, never the web app's page: see
  [api-core](subsystems/api-core/README.md#a-request-in-mount-order).
- **The database outlives the code.** A schema change needs a migration: see
  [data-model](data-model.md#adding-a-field).
- **The agent's private config, ad states and draft format** are agreed in
  [job-search-agent](job-search-agent.md).
