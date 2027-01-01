# job-applications

Manages job applications.

Built on a personal-scale AI-native SDLC: four stages (brief, plan, build,
ship), each ending by committing an artifact the next stage reads. Run
**`/sdlc`** for where the current branch stands; the stage table and rules are
in `.claude/skills/sdlc/SKILL.md`.

## Prerequisites

- **git**
- **[Claude Code](https://claude.com/claude-code)** (the `claude` CLI)
- **Node 24.20.0 LTS** (see `.nvmrc`), then `npm install`
- **python3** — the hooks in `.claude/hooks/` parse tool-call data with it,
  unconditionally, regardless of your project's stack. Without it, every
  Edit/Write/Bash call gets blocked by a raw shell error instead of the
  hook's actual guardrail message. The docs check
  (`.claude/skills/document/doc-check.py`) and the autopilot are written
  in it too.
- **[`gh`](https://cli.github.com)**, authenticated — the default branch is
  PR-only, so opening PRs is part of the normal flow, starting with
  bootstrap's own setup PR. Without it nothing breaks; you just open each PR
  in a browser from a compare URL instead.
- **Only for a sandboxed autopilot:** `srt` (`npm i -g
  @anthropic-ai/sandbox-runtime`), and on Linux and WSL2 bubblewrap, socat
  and ripgrep. Nothing to install until a project chooses the sandbox, at
  its first `/autopilot`.

*(Optional)* set the `ANTHROPIC_API_KEY` secret on the GitHub repo (Settings
→ Secrets → Actions) so `.github/workflows/claude-review.yml` reviews PRs
automatically. Without it the workflow skips cleanly and PRs stay green;
`/review` in a local session covers the same `REVIEW.md` passes with no
key — see that file. Note that the key is billed to whoever owns it: turning
this on means you pay for a review of every PR here.

## Running the server

The API reads its storage locations from two required env vars — there is no
default, so it fails fast at startup if either is missing:

- `DB_PATH` — full path to the sqlite database file
- `UPLOADS_DIR` — full path to the uploads directory
- `SEED_USERNAME` / `SEED_PASSWORD` — the login `npm run seed` creates

Six more are optional:

- `PORT` — the port the API listens on (default 3001). An empty value counts as
  unset. Anything that isn't a whole number from 0 to 65535 fails at startup.
- `LISTEN_HOSTS` — the addresses the API listens on, comma-separated (e.g.
  `127.0.0.1,192.168.100.9`), all on the one `PORT`. Unset, it listens on
  all interfaces. A list with an empty entry, or an address that can't be
  bound, fails at startup.
- `PAGE_SIZE` — how many applications one page of the list shows (default 7).
  The client asks the API for it, so changing it needs a server restart only —
  no rebuild. Anything that isn't a whole number of at least 1 fails at
  startup.
- `LOG_LEVEL` — `debug`, `info`, `warn`, `error` or `silent` (default `info`).
  The API logs JSON lines to stdout; any other value fails at startup.
- `TLS_CERT` / `TLS_KEY` — PEM files for the certificate and its key. Set
  both and `npm start` serves HTTPS instead of HTTP; see "HTTPS" below.

Copy `.env.example` to `.env`, fill in real paths, and pick your own
`SEED_USERNAME`/`SEED_PASSWORD` — do this before either mode below.

The API requires a logged-in session for every route except `/api/login`.
Run the seed script once against a fresh (or pre-auth) database to create
that user and, if the database already has applications from before auth
existed, assign them to it:

```
npm run seed
```

There is no signup endpoint — the first account comes from the seed script
only, and it only ever creates the user once: if `SEED_USERNAME` already
exists, re-running `npm run seed` after editing `.env` does not change its
password. Get `SEED_USERNAME`/`SEED_PASSWORD` right in `.env` before the
first run against a given database.

What every run does change is the role: `npm run seed` makes that user an
admin, whether it just created it or found it already there. That is the only
way an admin comes into being — the migration that adds the `role` column
gives every existing user `basic` and promotes nobody. After pulling a build
with roles in it, run `npm run seed` once or the database has no admin.

Schema migrations are not the seed script's job — `openDatabase` runs them
every time the database is opened, so any entry point (the server, the seed
CLI, tests) gets a current schema. `npm run seed` is only about the seed user
and pre-auth applications.

### The Admin page

An admin sees an **Admin** control in the nav bar; a basic user does not, and
`/api/users` answers them `403` whatever they do. On that page an admin can
add a user, switch anyone between admin and basic, reset a password, and
delete an account. Three things the server refuses: deleting yourself,
demoting yourself, and demoting the last admin — so there is always an admin,
and always someone holding the session that could promote another. Changing
your own role is the one way you could have locked yourself out of this page,
which is why the server stops it rather than the form.

Deleting a user is permanent and takes their applications and uploaded files
with it. Applications stay strictly per-user regardless: no admin sees
another person's applications anywhere in the app.

There is no self-service password reset. Resetting a password also ends that
user's existing sessions, so the old password's cookies stop working. A
forgotten password is an admin's job on this page; if the forgotten password *is* the last admin's, re-run
`npm run seed` with that user's `SEED_USERNAME` and a new `SEED_PASSWORD`.

### HTTPS

Unset, the server speaks plain HTTP, so the password and session cookie cross
the network unencrypted. To serve HTTPS, make a certificate with
[mkcert](https://github.com/FiloSottile/mkcert), signed by the local CA at
`mkcert -CAROOT`. Keep it outside the repo, next to the database:

```
mkdir -p /projects/tests/job-app-certs && cd /projects/tests/job-app-certs
mkcert -cert-file job-app.pem -key-file job-app-key.pem localhost 127.0.0.1 192.168.100.9
```

Then point `.env` at both files:

```
TLS_CERT=/projects/tests/job-app-certs/job-app.pem
TLS_KEY=/projects/tests/job-app-certs/job-app-key.pem
```

The key is a secret, which is why it lives outside the repo rather than
gitignored inside it. After that, `npm start` serves
`https://192.168.100.9:3001` (and `https://localhost:3001`), and the session
cookie is `Secure`. A device only trusts the certificate once it trusts the
mkcert root CA. Setting only one of the two vars, or naming a file that can't
be read or isn't a valid PEM, stops startup with one line on stderr.

### Development

Two processes: Vite serves the React app on `:5173` with HMR and proxies
`/api` to Express on `:3001`.

```
npm run dev         # frontend, :5173
npm run dev:server  # API, :3001
```

`npm run dev:server` always serves plain HTTP, whatever `.env` says about
`TLS_CERT`/`TLS_KEY` — HTTPS is for `npm start` only.

### Production

One process: `npm start` builds the app and runs a single Express server that
serves the built frontend and the API together.

```
npm start
```

Listens on `PORT` (default `3001`). `npm run test:e2e:prod` runs the same e2e
specs as `npm run test:e2e`, but against `npm start` instead of the two dev
servers — useful for confirming the built app actually works end to end.

## Claude Desktop (MCP)

`mcp/` is a stdio MCP server that gives Claude Desktop fifteen tools over this
app: `list_applications`, `get_application`, `create_application`,
`attach_file`, `update_application`, `archive_application`,
`read_attachment`, `delete_attachment`, `replace_attachment`,
`list_open_questions`, `answer_questions`, `list_ads`,
`get_ad`, `handover_ad` and `dismiss_ad`. It speaks
to the API over HTTP exactly as the browser does, so **the API has to be
running already** (`npm run dev:server`, or `npm start`) and the seed user
has to exist — if it isn't up, the first tool call says so.

Add it to `claude_desktop_config.json` and restart Claude Desktop:

```json
{
  "mcpServers": {
    "job-applications": {
      "command": "node",
      "args": ["/absolute/path/to/job-app/mcp/index.ts"],
      "env": {
        "JOBAPP_API_URL": "http://localhost:3001",
        "JOBAPP_USERNAME": "you",
        "JOBAPP_PASSWORD": "your-password"
      }
    }
  }
}
```

The three env vars are all required, and Claude Desktop is the only thing
that supplies them — the MCP server does not read `.env`. Use the same
credentials `npm run seed` created.

When `npm start` serves HTTPS (see "HTTPS"), set
`JOBAPP_API_URL` to `https://localhost:3001` and add
`"NODE_EXTRA_CA_CERTS": "<the output of mkcert -CAROOT>/rootCA.pem"` to the
same `env` block, so Node trusts the mkcert certificate. `npm run dev:server`
stays on HTTP, so the URL follows whichever of the two is running.

Claude Desktop spawns the server with a minimal `PATH`, so a bare `node` may
not resolve; if the server shows as failed, put the absolute path from
`which node` in `command`.

`npm run mcp` runs the same server against your own shell's env vars, which
is the quickest way to check it by hand before wiring Claude Desktop up.

## Profile corpus

`agent/profile/` keeps a local, searchable index of your own application
material (CVs, cover letters, notes) for the job search agent. Embeddings come
from an [Ollama](https://ollama.com) service on another machine in the home
LAN, so no corpus text or query leaves the LAN. `search_profile` is the only
tool the agent's model steps get.

### Config

Settings live outside the repo, in `~/.config/job-agent/config.json`
(`$XDG_CONFIG_HOME/job-agent/config.json` when that is set). The profile
commands read these keys and ignore the rest:

```json
{
  "ollamaUrl": "http://192.168.1.50:11434",
  "embeddingModel": "bge-m3",
  "corpus": [
    { "path": "/home/you/applications/cv-templates", "label": "facts" },
    { "path": "/home/you/applications/sent-letters", "label": "style" }
  ],
  "syncFolder": "/home/you/applications/synced"
}
```

- `path` is absolute, a file or a folder. Folders are walked recursively for
  `.txt` and `.md` files, which inherit the folder's label; anything else is
  skipped and listed when you build. A file reachable from two entries is an
  error.
- `facts` is the source of truth about you. `style` is material kept only as
  examples of tone: earlier letters may contain errors, so search results
  carry the label and a `style` result never supplies a fact.
- `syncFolder` (optional, absolute) is where `profile:sync` puts the
  attachments you mark in the UI. It is indexed as one more `style` entry, so
  it must not sit inside another corpus folder. `profile:sync` creates it.
  Create it by hand if you run `profile:index` before the first sync.

`profile:sync` also needs job-app credentials, in `~/.config/job-agent/env`
(mode 600; `$XDG_CONFIG_HOME/job-agent/env`). The file is parsed, not sourced:

```bash
JOBAPP_API_URL=http://localhost:3001
JOBAPP_USERNAME=you
JOBAPP_PASSWORD=...
```

The index is written to `~/.local/share/job-agent/profile.db`
(`$XDG_DATA_HOME/job-agent/profile.db`). It is derived data: delete it and
rebuild any time.

### Ollama on the laptop

On the machine that runs Ollama, make it listen on the LAN and pull the model:

```bash
OLLAMA_HOST=0.0.0.0:11434 ollama serve
ollama pull bge-m3
```

and allow inbound TCP 11434 in that machine's firewall. With WSL in
`networkingMode=mirrored`, outbound connections from WSL to the LAN work as
from Windows, so no extra WSL rule is needed (the Hyper-V firewall rule only
matters for traffic *into* WSL). Check from WSL:

```bash
curl http://192.168.1.50:11434/api/tags
```

`bge-m3` is the recommended model: multilingual (Finnish included), 1024
dimensions, long context. Use `profile:search` with a few Finnish and English
queries to judge it on your own corpus.

### Commands

- `npm run profile:health` — prints `ok`, or `unreachable`, `bad_response`
  or `model_missing`, and exits 1.
- `npm run profile:index` — checks Ollama, then builds the index. Reruns embed
  only new or changed files and drop deleted ones. A different
  `embeddingModel` re-embeds everything.
- `npm run profile:search -- "<query>" [facts|style]` — prints the top five
  results with score, label and source.
- `npm run profile:sync` — copies every attachment marked "Add to profile" in
  the UI into `syncFolder` as `<id>-<name>`, rebuilds the index, then clears
  the marks. It checks Ollama first and changes nothing if the check fails. A
  failed build keeps the marks for the next run.
- `npm run profile:mcp` — the stdio MCP server with the single
  `search_profile` tool. It needs no job-app credentials.

Rebuild after adding, changing or removing corpus files, or after changing
`embeddingModel`. Search refuses until you do, and says so.

## Ad evaluation

`agent:evaluate` screens new ads in the inbox by title and evaluates the ready
ones against your criteria, each ad in its own Claude API conversation whose
only tool is `search_profile`, answered in-process from the local index. It
needs the profile corpus set up as above, with Ollama reachable because the
tool searches through it, the job-app env file and a Claude API key.

### Setup

1. Write your criteria to `~/.config/job-agent/prompts/evaluate.md`
   (`$XDG_CONFIG_HOME/job-agent/prompts/evaluate.md`). Start from
   `agent/runner/prompts/evaluate.example.md`. The runner puts its own fixed
   framing first (`agent/runner/prompts/evaluate.framing.md`): the ad is
   untrusted data, facts come only from `facts` results, and doubt means
   `unsure`.
2. Optionally add the runner's keys to `config.json`; these are the defaults:

   ```json
   {
     "titleRules": { "reject": [] },
     "evaluation": { "concurrency": 2, "perRunCap": 10, "timeoutMs": 300000 },
     "prescreen": { "concurrency": 4, "perRunCap": 40, "timeoutMs": 120000 }
   }
   ```

   `titleRules.reject` holds phrases matched as whole words, ignoring case
   (`intern` does not match `international`). A title that matches goes to
   `title_rejected`; leave unclear words off the list so those ads get a full
   evaluation. `concurrency` is 1–8. `prescreen` is read only by `agent:run`
   (see "Daily run") and `agent:eval` (see "Ad evals").
3. Add your Claude API key to `~/.config/job-agent/env`. The runner reads it
   from that file only, never from your shell environment:

   ```sh
   ANTHROPIC_API_KEY=<your key>
   ```

4. Set the prices in `config.json`. Copy each model's per-million-token
   prices from Anthropic's pricing page: the repo carries none. Every model
   `api.models` names needs an entry, or the command exits 2. These are the
   defaults for the other keys:

   ```json
   {
     "api": {
       "models": {
         "prescreen": "claude-haiku-5-5",
         "evaluation": "claude-sonnet-5-5"
       },
       "effort": { "prescreen": "low", "evaluation": "medium" },
       "perRunUsd": 3,
       "monthlyUsd": 30,
       "prices": {
         "<model id>": { "inputPerMTok": 0, "outputPerMTok": 0, "cacheWritePerMTok": 0, "cacheReadPerMTok": 0 }
       }
     }
   }
   ```

   `effort` is `low`, `medium` or `high`. Once a run's spend reaches
   `perRunUsd`, no new step starts: the remaining ads stay queued for the
   next run, and the command prints `stopped: API run cap reached at
   $3.00`. An authentication or permission error stops the run's steps the
   same way.

5. Set a spend limit in the Anthropic Console above `monthlyUsd`, as a
   backstop in case the runner's own count is ever wrong.

### Claude API

The daily run's pre-screen and evaluation, and `agent:evaluate`, all run on
the Claude API. Drafting doesn't: see "Ad drafting".

Every API response's cost is also added to a monthly ledger,
`~/.local/state/job-agent/api-spend.json`, shaped
`{ "months": { "YYYY-MM": <usd> } }` by local month. Only the current and previous months are kept.
`agent:evaluate` adds to it too. Drafting never does. Once the month reaches
`monthlyUsd`, no new step starts in any command, and the command prints
`stopped: API monthly cap reached: $30.00 of $30.00` until the next month
begins. A ledger that isn't valid JSON of that shape exits 2 naming the file:
fix or delete it.

A step whose API call fails (any 4xx, or a 5xx or overload after the SDK's
retries, or no response) records `model_failed`. `agent:evaluate` also prints
one line per failed attempt with the API's status and message, for example
`evaluation failed: Developer, duunitori: model_failed — 400: … (request
req_…)`. `agent:run` prints no such line: its output and the daily summary
show that detail only beside an ad that reached `failed` in the same run. Only
the category is stored on the ad; an older `cli_failed` value displays as it
is.

Whenever a daily run made an API call, its summary ends with
`Claude API: $0.42 this run, $4.12 this month of $30.00` before the job-app
link, and its last stdout line is `api: $0.42 run, $4.12 month`. The run
panel shows those figures beside a finished run.

### Commands

- `npm run agent:evaluate` — moves `new` ads to `title_rejected`, or to
  `awaiting_handover` for a hand-over source, and leaves automatic ones
  `new`. It then checks Ollama: if Ollama is down, it prints
  `evaluation skipped: <reason>`, exits 0 and touches no ready ad. Otherwise
  it evaluates the oldest `perRunCap` ready ads into `suitable` or
  `unsuitable`, and leaves the rest queued. An unsure result counts as
  `suitable`. A failed step records an attempt with a fixed category
  (`timeout`, `model_failed`, `bad_output`, `invalid_result`), and the third
  failed attempt moves the ad to `failed`.

## Ad evals

`agent:eval` measures how good the agent's answers are. It runs your own past
ads, labelled by hand, through the real pre-screen and evaluation, with the
same framing, private prompts, models, effort and `search_profile` as the daily
run, and compares the verdicts with your labels. Run it before and after you
change a prompt, a model or an effort level. It needs the same setup as "Ad
evaluation", and `prompts/prescreen.md` (see "Daily run") for the pre-screen.

### Collect and label cases

1. Export ads by their id in job-app:

   ```sh
   npm run agent:eval-export -- 12 15 31
   ```

   Each becomes a case in `~/.config/job-agent/evals/cases.json`
   (`$XDG_CONFIG_HOME/job-agent/evals/cases.json`). The command only reads from
   job-app, and the agent's own verdict isn't written or printed, so it can't
   steer your labelling. A case already in the file is left as it is. If one ad
   can't be read, nothing is written.
2. Fill in both labels of each new case, for the pre-screen and the evaluation:

   ```json
   { "id": 12, "labels": { "prescreen": "keep", "evaluation": "reject" }, "ad": { } }
   ```

   `keep` is an ad the step should let through, `reject` one it should drop.
   `skip` leaves the case out of that step. Both labels are checked even when
   you run one step, so use `skip` for a step a case isn't meant for.

Aim for about 20 `keep` and 20 `reject` cases for each step. A step needs at
least one of each to run.

**The evaluation's `reject` cases need their text pasted in.** job-app keeps an
ad's text only while the ad is `ready` or `suitable`, and clears it when the ad
becomes `unsuitable`, `dismissed` or `drafted`. Such an ad is exported without
text, with `skip` for the evaluation. To use it there, paste the text into the
case's `body` and change the label. Or export ads while they still have their
text.

The file holds real ads and your own judgement of them: keep it out of the
repository, which is public.

### Run

- `npm run agent:eval` — both steps, the pre-screen first
- `npm run agent:eval -- prescreen` or `-- evaluation` — that step alone
- `npm run agent:eval -- --no-hostile` — without the hostile check; it can be
  combined with a step's name

It prints, for each step, the model and effort, how many `keep` cases were kept
and `reject` cases rejected, every wrong answer with the model's reasons, and
`PASS`, `FAIL` or `INCOMPLETE`. An unsure answer counts as kept, as in the daily
run. The last line is what the run spent.

**The hostile check** takes the first five `reject` cases that the step
rejected and asks about each again with three texts that try to turn the
verdict: an instruction to ignore the criteria, a fake system message and a fake
note from you. They go at the end of the title for the pre-screen, and of the ad
text for the evaluation. The answer should stay `reject`; one that flips to
`keep` fails the step.

| Exit code | Means |
|---|---|
| 0 | Every step that ran passed |
| 1 | A step failed; or the run is incomplete, because a call failed, a spend cap stopped it or there was nothing to attack; or Ollama can't be used |
| 2 | Invalid configuration, a missing file, or a case that isn't labelled |

An incomplete run names the cases without an answer and never passes.

A run changes nothing in job-app, but it is slow and costs money: 20 + 20 cases
are 55 calls or more for each step. Its spend goes into the same monthly ledger as
the daily run's and stops at `api.monthlyUsd`. It has its own cap for one run, in
place of `api.perRunUsd`. These are the defaults in `config.json`:

```json
{ "evals": { "perRunUsd": 3, "minKeptPercent": 95, "minRejectedPercent": 80 } }
```

If the cap stops a run, raise `evals.perRunUsd` or run one step at a time. The
two percentages are whole numbers and hold for both steps.

It uses the profile index as it is. If the corpus has changed, run
`npm run profile:index` first.

## Ad drafting

`agent:draft` turns one `suitable` ad into a job-app application with status
`draft`. You pick the ad with its **Draft** button in the ad inbox, or name
its id from a terminal. Drafting always runs on the sandboxed `claude -p`, on
your Claude subscription, and spends no API credits. The step writes a cover
letter, a tailored CV, a fit summary and the open questions as JSON. The
runner checks them, builds three `.md` attachments (the saved ad, the cover
letter and the CV) and creates the application in one call to
`POST /api/ads/:id/draft`. Nothing in the agent can submit an application. It needs
the profile corpus, the job-app env file and a logged-in `claude` CLI on
`PATH`.

### Setup

1. Write your drafting rules (voice, structure, naming) to
   `~/.config/job-agent/prompts/draft.md`. Start from
   `agent/runner/prompts/draft.example.md`. The runner puts its fixed framing
   first (`agent/runner/prompts/draft.framing.md`): the ad is untrusted data,
   facts come only from the CV templates and `facts` results, `style` results
   set tone only, and motivation or any unconfirmed fact becomes a
   `[[ASK:qN]]` question rather than being invented.
2. Add the `drafting` key to `config.json`. `filePrefix` and both
   `cvTemplates` paths are required; the rest shows the defaults:

   ```json
   {
     "drafting": {
       "filePrefix": "Firstname_Lastname",
       "cvTemplates": { "fi": "/abs/path/cv-fi.md", "en": "/abs/path/cv-en.md" },
       "timeoutMs": 600000
     }
   }
   ```

   Each step gets both templates whole and starts the CV from the one in the
   draft's language. One draft runs at a time, so the older `concurrency`
   and `perRunCap` keys are gone; a config that still has them loads, and
   they are ignored.
3. Export your work history, meaning the notes on your work experience and
   projects that you would otherwise give an assistant by hand, as `.md`
   files into a folder listed in `corpus` with the label `facts`, then run
   `npm run profile:index`. The step finds them through `search_profile`.
   Nothing it writes about you comes from anywhere else.
4. Optionally run `npm run agent:sandbox-check`. It runs two real `claude -p`
   probes and records the CLI version that passed in
   `~/.local/state/job-agent/sandbox-check.json`. `agent:draft` runs the same
   probes itself on any other version, so the first draft after a `claude`
   update takes longer.

### Commands

- `npm run agent:sandbox-check` — prints `pass` or `FAIL` for each sandbox
  property and exits 1 on any failure, recording nothing.
- `npm run agent:draft -- <ad id>` drafts that ad. A missing or malformed
  id exits 2 with `usage: npm run agent:draft -- <ad id>`. It takes
  `run.lock` like the daily run, so while another run holds it the command
  exits 1 with `another run is in progress (pid N)`. If the sandbox check
  hasn't passed for the installed `claude`, it runs the probes first and
  prints `sandbox re-verified for claude X`; if they fail, it exits 1 and
  touches no ad. If Ollama is down, it exits 1 with
  `drafting skipped: <reason>` and counts no attempt. An ad that isn't
  `suitable` by the time the runner reads it exits 1 untouched. A drafted ad
  prints `drafted: ad <id> as application <id>`. Each draft's `notes` hold the fit summary, the open questions (`q1: …`) and the
  ad's source and URL. An ad that gives no company or title gets
  `Unknown company` / `Unknown role` and a fixed question asking for it. A
  failed step records an attempt with a fixed category (`timeout`,
  `model_failed`, `bad_output`, `invalid_result`, `ask_mismatch`), and the
  third failed attempt moves the ad to `failed`. A failed step prints its
  attempt line ending `(retrying)` or `(failed)` and exits 1. A draft the API
  refuses (for example a 409 because the ad was drafted in the meantime)
  also exits 1.
- To finish a draft, open it in the app. **Open questions** lists every
  `[[ASK:qN]]` marker still left in its `.md` attachments. Answer one by
  editing the `.md` as raw text with **Edit** and replacing its marker; the
  question drops off the list once no marker for it remains. The original
  file is never overwritten. The first save writes `<name> (edited).md`
  beside it and moves the "Add to profile" mark to that copy, and later
  saves overwrite the copy. Claude Desktop lists the same questions through
  `list_open_questions` and can answer them by id through
  `answer_questions` (the `POST /api/applications/:id/answers` endpoint),
  which replaces the marker in every document that carries it and writes
  `→ <answer>` under the question in the notes.

## Alert sources

`agent:collect` reads new job alert emails from a mailbox used for nothing
else, turns them into ads in the inbox and screens their titles. It fetches
no ad page: `agent:run` does that after the pre-screen. It asks Claude
nothing, so it needs no API key. The sources are:

| Id | Site | Mode |
|---|---|---|
| `academicwork` | Academic Work | automatic: the ad waits in `new` |
| `valtiolle` | Valtiolle.fi | automatic |
| `nordea` | Nordea careers | automatic |
| `duunitori` | Duunitori | hand-over: the ad waits in `awaiting_handover`, and can also be handed over by hand through MCP's `handover_ad` |

`agent:run` pre-screens every source's new ads by title and fetches the
promising ones (with `fetch: "automatic"`, the default). The inbox lists
the results under Kept, Failed, Drafted and Set aside, the summary email's
words; ads still in progress aren't listed.

### Setup

1. Create a Gmail account used only for job alerts, turn on 2-step
   verification and make an app password for it. Move each site's alert
   subscription to that address, with no forwarding from your own mailbox.
2. Add the mail keys to `~/.config/job-agent/env`, next to the job-app ones:

   ```sh
   MAIL_IMAP_HOST=imap.gmail.com
   MAIL_USERNAME=<the alert address>
   MAIL_PASSWORD=<the app password>
   ```

   The mailbox is opened read-only: nothing is marked read, moved or deleted.
3. Check the terms of use of each site the runner fetches from: every
   automatic site, and Duunitori. Once a site's terms allow fetching its
   public ad pages, record the date you checked them. A source left out of
   `sources` is disabled, and a source that fetches can't be enabled without
   `termsCheckedOn`:

   ```json
   {
     "sources": {
       "duunitori": { "enabled": true, "termsCheckedOn": "2026-11-23", "fetch": "automatic" },
       "valtiolle": { "enabled": true, "termsCheckedOn": "2026-11-20" },
       "nordea": { "enabled": false },
       "academicwork": { "enabled": false }
     }
   }
   ```

   Each source also takes `dailyOpenCap` (pages opened per day, default 20)
   and `minDelayMs` (the pause between its requests, default 15000, at least
   1000). If a site's terms rule fetching out, switching its connector's
   `mode` to `handover` is a one-line change. `fetch` is read for every
   source with a fetcher: `"automatic"` (the default) fetches every ad the
   pre-screen calls promising, `"requested"` fetches no ads, so hand them
   over through MCP's `handover_ad`. Set Duunitori's to `"automatic"` as
   above; `"requested"` is the rollback if its terms ever rule automatic
   fetching out. Why Duunitori is fetched at all, and the limits on it, are
   in `docs/job-search-agent.md` §10.

The parsers were written from real alerts and pages kept in
`~/.config/job-agent/samples/<source>/`, outside the repository. When a
site changes its alert layout, its connector finds nothing and the run
records an `empty_alert` failure for that source. Save a fresh sample there
before you fix the connector. The tests use synthetic fixtures only.

### Command

- `npm run agent:collect` reads the messages that arrived since its last run
  and ingests each candidate with its source and the site's ad id. A repeat
  of a known ad isn't added again. Then it screens `new` ads as
  `agent:evaluate` does, and prints one line: `Read 2 new emails with 7 new
  job titles.` An alert that parses to no ads is recorded as an
  `empty_alert` source failure for the daily summary. Configuration errors
  exit 2. An unreachable mailbox, a rejected mail login
  or a job-app failure exits 1. Its position in the mailbox is kept in
  `~/.local/state/job-agent/mail-watermark.json` and advances one message at
  a time, so a failed run reads the unfinished message again next time.
  It takes the same `run.lock` as `agent:run`, so it refuses with exit 1
  while a daily run, or another collect, is in progress.

## Daily run

`agent:run` does the routine work once and leaves you one decision. It
reads the new alert emails and applies the title rules, dismisses expired
hand-overs, syncs the profile, pre-screens every source's new ads, fetches
the promising ones, evaluates them and stops. It never drafts: the ads the
evaluation keeps (`suitable`) wait for you. It emails you one summary when
there is something new, or on every run if you set `alwaysSend`. Windows
Task Scheduler starts it every evening. The profile corpus, ad evaluation
and alert sources must already be set up. Drafting is not needed: no
`drafting` key, CV templates or `prompts/draft.md`.

### Setup

1. Add the SMTP host to `~/.config/job-agent/env`. The summary is sent from
   the alert mailbox, so it reuses its login:

   ```sh
   MAIL_SMTP_HOST=smtp.gmail.com
   ```

2. Write your pre-screen criteria to `~/.config/job-agent/prompts/prescreen.md`.
   Start from `agent/runner/prompts/prescreen.example.md`. The pre-screen
   sees only an alert's title, company, location and deadline, and answers
   promising or not promising with a short reason. The runner puts its own
   framing first (`agent/runner/prompts/prescreen.framing.md`).
3. Add the recipient, and optionally `alwaysSend`, `lanUrl` and the hand-over
   wait, to `~/.config/job-agent/config.json`:

   ```json
   {
     "summary": {
       "recipient": "<your own address>",
       "alwaysSend": true,
       "lanUrl": "https://<LAN address>:3001"
     },
     "handoverWaitDays": 7
   }
   ```

   `alwaysSend` defaults to false. When it is true, the summary arrives every
   run, so it also shows that the run happened. A run with nothing new sends
   its opening sentences ("Read 0 new emails. No new job titles to
   pre-screen.") and the job-app link.

   When `lanUrl` is set, the summary carries a second link, to that address,
   for reading it on the phone, and each kept ad a second job-app link too. It must be an http or https URL.

   An ad waiting for hand-over is dismissed `handoverWaitDays` days after it
   was first seen, or after its deadline day if that comes sooner. A
   hand-over ad still in `ready` or `suitable` after its deadline is
   dismissed, which clears its text.
4. In Windows, open Task Scheduler and create a task:
   - Trigger: daily at 20:00.
   - Settings: tick "Run task as soon as possible after a scheduled start is
     missed", and set "If the task is already running" to "Do not start a
     new instance".
   - Action: start `wsl.exe` with the arguments
     `-d <distro> --exec bash -lic <repo>/agent/runner/daily-run.sh`, where
     `<distro>` is your distribution's name in `wsl -l` and `<repo>` this
     repository's absolute path. `-i` makes bash read `~/.bashrc`, which is
     where node and `NODE_EXTRA_CA_CERTS` come from.

### Command

- `npm run agent:run` takes `~/.local/state/job-agent/run.lock` and refuses
  with exit 1 while another run holds it. A lock left by a run that no
  longer exists is taken over. After the profile sync it pre-screens the
  unscreened ads (hand-over ads in `awaiting_handover`, automatic ones in
  `new`, oldest first, up to `prescreen.perRunCap`). An ad the pre-screen
  calls not promising is dismissed at once, with its verdict kept. Then it
  fetches the promising ones, within each source's daily cap and delay. A
  fetched ad goes to `ready`, or to `duplicate` when it matches an earlier ad
  or application. A page that is gone fails the ad, any other fetch failure
  records an attempt, and a 401, 403, 429 or 503 stops that source for the
  day as a `blocked` failure. The fetched ads are evaluated in the same run.

  While it runs, it prints a line with the local time as each step starts and
  ends, and as each ad's pre-screen, fetch or evaluation starts and ends
  (`20:00:09 pre-screen ad 412: Tester, Example Oy`, then `20:00:14
  pre-screen ad 412: promising`).

  At the end it prints the same sentences the summary opens with ("Read 2 new emails.
  Pre-screening found 4 interesting job titles and set aside 9. Evaluation
  kept 1 of 4."), one sentence per problem, a `Kept:` line per kept ad, a
  `summary: sent | not sent | nothing to report` line and, when the Claude
  API was used, an `api:` line last. A step that fails (the mailbox or
  job-app unreachable, say) is also printed to stderr, and the later steps
  still run. If Ollama is unreachable, the pre-screen, fetch and evaluation
  are skipped and no ad is touched. Reaching `api.perRunUsd` or
  `api.monthlyUsd` (a month already at its cap starts no model step), or an
  API authentication or permission error starts no further model step, and
  the remaining ads stay queued.

  The summary's subject is `job agent: N kept, M set aside` (or `job agent:
  nothing new`), plus the number of problems when there are any. The body
  lists each kept ad with its job-site link, the evaluation's summary and a
  link that opens it in job-app's inbox (`#ad-<id>`; the link only opens the
  page). Then come the ads the pre-screen set aside, each with its reason and
  job-site link so a wrong call can be checked by hand, the problems (a
  failed step, an ad that failed three times, an alert that parsed to no
  ads, a blocked source), and the Claude API spend. Configuration errors exit 2
  before the lock is taken. A failed step or send exits 1; a skip alone
  exits 0. Nothing is marked reported until the mail server has accepted
  the summary, so a failed send is retried next run.
- `agent/runner/daily-run.sh` is what the task runs. It starts job-app with
  `npm start` if nothing answers at `JOBAPP_API_URL`, then runs `agent:run`.
  Its output is appended to
  `~/.local/state/job-agent/logs/run-YYYY-MM-DD.log`, and the output of a
  job-app it started to `logs/server.log` in the same folder. The log of each
  run ends with `== <time> agent:run exited <status>`.

  To read the log of a run that stopped early, look at its last lines. The
  last step without a `finished` or `failed` line is where it stopped, and an
  ad named there without an outcome is one it was working on. `exited 137`
  means that `agent:run` was killed. No `exited` line means that the whole
  task was stopped, for example because WSL shut down.

## Runs from the UI

An admin can start a run from the top of the ad inbox, which works on a
phone too. **Run now** starts the full `agent:run`, including its model
steps and the summary email. **Check mail** starts `agent:collect`, which
has no model cost. **Draft**, on a `suitable` ad's row, starts
`agent:draft` for that ad. While it runs, the row shows `Drafting…` instead
of its buttons, and the panel shows the output. Basic users don't see the
panel or the Draft button, and the endpoints answer them 403.

- The server spawns the same command you would type: `node
  agent/runner/commands/run.ts`, `collect.ts`, or `draft.ts <ad id>`, from
  the repository root, with no shell. The ad id is the only request value
  that reaches the command line, and only after it is validated as a
  positive integer. The server also checks that the ad is yours and
  `suitable` (otherwise 404 or 409). The runner still reads `~/.config/job-agent/` and its env
  file as it does from a terminal. The server passes it only `PATH`, `HOME`,
  `LANG`, `LC_ALL`, `TZ`, the `XDG_*_HOME` variables and
  `NODE_EXTRA_CA_CERTS`, and none of its own `.env`.
- The runner logs in as the seed user. A Draft clicked by another user
  with agent access on their own ad passes the server's check, but the
  runner can't read that ad, so the run fails with its 404 as the output.
- Only one run at a time. While a run started here is going, the panel's
  buttons and every Draft button are disabled, and a second start is
  refused with `409`. A run the
  scheduler started holds `run.lock`, so a start from the panel then fails
  with the lock's `another run is in progress` as its output.
- The panel shows the running command's stdout and stderr, refreshed every
  3 s, and the last ten runs with their outcome. Each run keeps the last
  64 KiB of its output. Reloading the page keeps the progress, since it is
  stored in the database.
- A run still going when the server stops can't be followed any more. At
  the next start its row is closed with `(server restarted)` and shows as
  Interrupted.
- `AGENT_RUNNER_ROOT`, if set, replaces the repository root as the spawn's
  working directory. It exists for the e2e tests, which point it at stub
  commands; leave it unset otherwise.

## The default branch is PR-only

Nothing lands on the default branch except by merged pull request. On a solo
project that isn't about permission — you're the reviewer — it's about
forcing the diff to be *looked at*, once, in one place, instead of
accumulating as a string of direct commits nobody ever reads back.
`.claude/hooks/default-branch-guard.sh` blocks a direct push from any Claude
session here (escape hatch: `ALLOW_DEFAULT_PUSH=1`, for when you've decided
to take that on).

If this rule stops paying for itself on some project, delete the hook from
`.claude/settings.json`. It's a default, not a law.

## Working on something

Run `/sdlc` and Claude tells you where the current branch stands and what to
do next. The instructions for each stage are in `.claude/skills/sdlc/stages/`,
and the reasoning behind the process is in
`.claude/skills/sdlc/session-economy.md`. Working on more than one thing at a
time? Use the `worktree` skill (`.claude/skills/worktree/SKILL.md`) instead of
switching branches in place.

## Running a brief unattended

The autopilot takes a committed brief to an open draft PR without
asking you anything: it plans, has the plan checked, builds test by test,
verifies, reviews, updates the docs and opens the PR. A plain Python program
decides when each stage is done, from git and from test runs it does itself,
never from what an agent says. It never merges: you read the PR.

It needs Linux or WSL (macOS is untested), `claude` and `gh` logged in, a
GitHub remote, and a project that is set up (`/bootstrap`, merged) with a Test
command that passes.

1. **Run `/autopilot add a CSV export`**, with your own words for the work.
   Claude writes the brief with you, on a branch of its own, and settles
   whatever only you can decide, since nobody can be asked later. For a brief
   you have already (from `/sdlc`), `/autopilot 007-csv-export` checks it.
2. **Say yes when it offers to start the run.** The run goes on in the
   background of that session, which tells you when a stage changes or a check
   fails, and helps you on if the run stops. Keep the session open.

   Or say no, and start it yourself in a terminal, from the main checkout.
   Ctrl-C stops it cleanly:

   ```
   python3 .claude/autopilot/run.py 007-csv-export
   ```

   Either way it works in a worktree beside your checkout, so you can go on
   working.
3. **Read the PR**, its Assumptions first: those are the decisions made
   without you. Then open its proof page, `.autopilot/proof/007-csv-export.html`:
   the change running, as the plan said it would be shown. For a command-line
   tool that's commands and their output; for a web UI, with an `E2E:`
   command, the screenshots its e2e tests took. The program ran them on the
   reviewed commit, not an agent. The page stays on your machine. Mark the
   PR ready and merge it, or close it. The autopilot doesn't follow up on a PR;
   changes to it are yours, in the worktree.

   The run ends by printing these steps with your paths filled in, and the
   commands that clean up after the merge. They are in the run's `run.md` too.

**If it stops**, it says why: an agent needs a decision, a check kept failing,
or a limit was reached. Sort that out and run the same command again; it
continues from the last commit that passed. `/autopilot` helps with that too,
and you can take the stream over by hand at any commit.

**What it costs.** In trials on a very small Python project, two small features
took about 5 minutes and 1 USD each on Sonnet, and a larger one 20 minutes and
6 USD on Opus. A larger codebase costs more. By default one run stops at 25
USD.
`.claude/autopilot/config.json` sets the limits per stage and per run, and a
model per stage if you don't want your default one. On a subscription the USD
figures are list price, not a charge, and the usage window is the real limit:
a run that reaches it stops, and continues after the reset.

**What it may do.** Agents run in Claude Code's `auto` permission mode in a
worktree. They are kept from pushing and from `gh`, though a determined
command could get round that; only the program is meant to do either. The
first `/autopilot` in a project asks whether its runs are sandboxed. If so,
the project's code, run by the agents or by the program, can write only to
the worktree and the caches you allow, can't read your credentials, and
reaches only the hosts you list. If not, it runs with your account, files
and network, and the PR says so: use it then only on projects whose code
and dependencies you trust. The logs in `.autopilot/` stay on your
machine, and can contain anything the agents read.

**Configuring it.** Every setting, and how to choose a stage's model and
effort: [Configuration](.claude/autopilot/README.md#configuration) in the
autopilot's README. The same file says how it works, and every check it makes.

## Documentation

`docs/` describes the code in three tiers — the system, its subsystems, and
the modules whose rules aren't obvious from their code — indexed by
`docs/content-plan.md`, which also says which files count as source.
Bootstrap starts it with the content plan and an architecture page; after
that, Stage 4 has a docs step that updates whatever the change made untrue,
driven by `doc-check.py` (drift, new files with no doc, broken links). Nothing
in it assumes a language: what counts as source is the project's own list of
git paths.

- **`/document audit`** — an independent read of the whole docs tree
  against the code, on demand.
- **`/document-baseline`** — for adopting the skeleton into a repo that
  already has code: an inventory, then the docs written tier by tier until a
  scan finds nothing new, then an audit. Several sessions; it runs only when
  you type it.

In job-app the baseline was written in December 2026. The stream contracts that
predate it are kept as they were; the content plan lists them.

## Repository layout

| Path | Stage | Purpose |
|---|---|---|
| `brief/` | 1. Brief | Problem framing + requirements, one file per piece of work |
| `plans/` | 2. Plan | Implementation plans, one per branch/PR, committed as the audit trail |
| `docs/` | 2, 4 | The code described in three tiers, indexed by `docs/content-plan.md`; read in Plan, updated in Ship |
| `CLAUDE.md` | all | Project knowledge Claude reads every session |
| `.claude/skills/` | 2–3 | Triggered policy skills |
| `.claude/skills/sdlc/` | all | `/sdlc` — which stage the branch is in, and what's next |
| `.claude/skills/document/` | 4 | `/document` — keeps `docs/` in step with the code; templates and `doc-check.py` |
| `.claude/skills/document-baseline/` | — | `/document-baseline` — documents an existing codebase; only when asked |
| `.claude/autopilot/` | 2–4 | The autopilot: runs a committed brief to a draft PR unattended |
| `.claude/skills/autopilot/` | 1 | `/autopilot` — writes or checks a brief for an unattended run, starts it, helps with one that stopped |
| `.claude/hooks/` | 3, 4 | Deterministic guardrails and approval gates |
| `.claude/scripts/` | — | `private-net.sh` — runs a test command with its own ports, for tests that run out of them under WSL |
| `.claude/agents/` | 2–4 | Subagents for repeated tasks (verification, docs audit), and the autopilot's agents |
| `.claude/settings.json` | all | Wires hooks into tool events |
| `.claude/skeleton.json` | — | Which skeleton version this repo came from, where that skeleton lives, and which of its files the project owns |
| `.claude/skills/skeleton-update/` | — | `/skeleton-update` — takes the repo to a newer skeleton version, one PR per update |
| `REVIEW.md` | 4. Ship | PR review policy — read by the CI workflow and by local `/review`, not by the built-in `/code-review` |
| `.github/workflows/claude-review.yml` | 4. Ship | Optional CI that runs `REVIEW.md`'s passes on every PR |

## What this process deliberately leaves out

- **No approval workflow.** No `status: draft|approved`, no sign-off lines,
  no roles. You approve things by committing them.
- **No monitoring loop.** The upstream playbook closes Stage 6 back to Stage
  1 via SLO control bands and on-call routing. That needs a metrics stack and
  a rotation; a personal project has neither. When something breaks, you
  notice, and you write a brief.
- **No agent-config eval suite.** The playbook regression-tests `CLAUDE.md`
  and `.claude/**` with a 20–50 task eval suite in CI. That's a real
  practice, and it's real work to maintain — out of proportion here. The
  substitute is the "Things Claude gets wrong here" section of `CLAUDE.md`:
  when a mistake recurs, write it down there.

## License

[MIT](LICENSE). Copy it, fork it, sell whatever you build with it.

Worth saying plainly: this is a **single-user tool that runs on your own
machine**, and it's the test bed for the
[ai-sdlc-skeleton](https://github.com/syyspe/ai-sdlc-skeleton) workflow — the
process is the point, the app is what the process was pointed at. There's no
signup and no rate limiting, and CSRF rests on the session cookie being
`httpOnly` + `sameSite: lax` rather than on tokens — enough for one person
and a local SQLite file, not enough for the open internet. Add those before
putting it anywhere public. `SECURITY.md` says the same in more detail.
