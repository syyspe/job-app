# Daily job search agent: cross-stream contracts

What the streams listed under [Streams](#streams) agree on. A stream that needs
to change anything here changes this file in the same PR. The feature's goals are in
[brief 033](../brief/033-job-search-agent.md).

```text
 Windows Task Scheduler
        │ wsl.exe
        ▼
 agent/ runner ───────────────────────────────── holds the secrets, does all writes
        │
        ├─ 1. Collect      alert mailbox → connectors → POST /api/ads
        ├─ 2. Screen       title rules → title_rejected | awaiting_handover | new,
        │                  then the pre-screen of every source's new ads; not
        │                  promising → dismissed (§9, §10)
        ├─ 3. Fetch        promising ads via PoliteHttp → ready
        │                  (a hand-over ad can also be pasted by the user)
        ├─ 4. Evaluate     one Claude API conversation per ad → suitable | unsuitable
        ├─ 5. Draft        `agent:draft` only, never the daily run: one
        │                  sandboxed `claude -p` per ad → validated JSON
        ├─ 6. Save         POST /api/ads/:id/draft → application with status `draft`
        └─ 7. Report       one summary email → POST /api/ads/reported

 Model steps reach only `search_profile` → local index + LAN Ollama
```

This design refines brief 033 in two places:

- **Fan-out** uses a separate conversation per ad rather than subagents, so one
  hostile ad cannot influence the judgement of another.
- **The timer** is on the Windows side, because this WSL install has no systemd.

## Streams

| Stream | Brief | State | Needs |
|---|---|---|---|
| `033-job-search-agent` | committed | done | — |
| `034-ad-inbox` | committed | done | — |
| `035-profile-corpus` | committed | done | — |
| `035a-corpus-sync` | committed | done | 035 |
| `036-ad-evaluation` | committed | done | 034, 035 |
| `037-application-drafts` | committed | done | 036 |
| `038-alert-sources` | committed | done | 034 |
| `039-daily-run` | committed | done | 035a, 037, 038 |
| `040-markdown-attachments` | committed | done | 035a, 037 |

`035a-corpus-sync` adds an "Add to profile" action in the UI, where the user
picks which of an application's attachments to mark; job-app stores a flag on
each. A runner-side `profile:sync` command then copies the marked attachments
into a `style` corpus folder, replacing an earlier copy of the same
attachment, runs the incremental index build and clears the flags. Marking is
by the UI action only, and a mark can be removed before the sync. `039-daily-run`
runs the sync each day. The letter suffix keeps it in build order next to 035
without taking a new number.

`040-markdown-attachments` switches the agent's text attachments from `.txt` to
`.md` (section 7). The corpus walk (section 3) keeps reading both.

### Picking the next stream

For `/sdlc` Stage 1 when pointed at this file:

- The next stream is the first `open` row, top to bottom, whose **Needs** are
  all `done`. Use its slug as written; don't take a new number from the sdlc
  numbering command.
- Before starting it, check `git branch -a --list '*<slug>*'`. A branch means
  the stream is already in progress elsewhere, because this table on the
  default branch only changes on merge. Take the next eligible row instead.
- Brief **committed**: Stage 1 is already done. Create the branch and go to
  Stage 2. Brief **not written**: Stage 1 writes `brief/<slug>.md` from
  `brief/TEMPLATE.md`, using this file's sections as its contract.
- Each stream updates its own row: `in progress` in its plan commit, `done` in
  its PR. A stream that adds a follow-up stream adds its row in the same commit.

## 1. Pipeline and runtime

A plain Node runner in a new top-level `agent/` directory is what the timer
starts. It speaks HTTP to the job-app API as `mcp/` does and opens no database.

[`in-app-agent.md`](in-app-agent.md) holds the contracts for the steps on the
Claude API and for runs started from the UI (streams 049–052).

| Step | Done by | Model involved |
|---|---|---|
| Collect alerts, fetch public ad pages | runner + connectors | no |
| Screen titles by rules | runner | no |
| Pre-screen an ad | Claude API | yes, read-only |
| Evaluate an ad | Claude API | yes, read-only |
| Write a draft | `claude -p` | yes, read-only |
| Save the draft to job-app | runner | no |
| Send the summary email | runner | no |

Fan-out: the runner starts one API conversation per ad, with a configured
concurrency limit. Drafting takes one named ad, in a fresh `claude -p` process.

## 2. Agent permissions

| Capability | Runner | Model steps | Profile search tool |
|---|---|---|---|
| Mail read and send | yes | no | no |
| Job-app credentials and writes | yes | no | no |
| Network or web tools | job-app API, mail server, Ollama health check, public ad pages on each connector's `fetchHosts` | no | the configured Ollama endpoint only |
| Shell, file write | runner's own state only | no | no |
| Profile search | no | yes | its local index only |
| Untrusted ad text | passes it through | reads it as data | no |

An API step can do only what the runner executes for it, which is
`search_profile` ([`in-app-agent.md`](in-app-agent.md) §4). The rest of this
section's `claude -p` rules and its gate apply to drafting, the one step that
runs there.

Every `claude -p` step must:

- have no built-in tools and only the `search_profile` MCP tool, using
  `--strict-mcp-config` so the user's other connectors do not load;
- run in an empty working directory, loading no user or project settings;
- inherit an allowlisted environment that contains no job-app or mail secret;
- return one JSON object checked against `--json-schema`, which the runner
  validates again before acting on it;
- not use `--bare`, which does not read the subscription login.

`036-ad-evaluation` proves these properties with a test before any real ad is
processed, and settles the exact flags against the installed CLI.

The flags, settled against CLI 2.1.328 (`agent/runner/lib/sandbox.ts`
`sandboxArgs`, the only place they are written):

```text
claude -p "<step prompt>"
  --output-format json --json-schema <schema>
  --system-prompt <fixed framing + private criteria>
  --tools "" --strict-mcp-config --mcp-config <inline: search_profile only>
  --allowedTools mcp__profile__search_profile --permission-mode dontAsk
  --setting-sources "" --disable-slash-commands --no-session-persistence
  (cwd: fresh empty mkdtemp; env: allowlist; stdin: the ad as JSON; never --bare)
```

- `--setting-sources ""` is accepted, so `--restricted` and `--safe-mode`
  are not needed. `--mcp-config` takes the config as an inline JSON string.
- The schema output arrives in the result's `structured_output` (and again,
  stringified, in `result`). The CLI delivers it through a built-in
  `StructuredOutput` tool, the only tool besides `search_profile` in the
  `init` event. The CLI rejects a schema carrying a `$schema` key, so
  `stepSchema` drops the one `z.toJSONSchema` writes.
- The environment allowlist is `PATH`, `HOME`, `LANG`, `LC_ALL`, `TZ`,
  `XDG_CONFIG_HOME`, `XDG_DATA_HOME` and `CLAUDE_CONFIG_DIR`. The
  `search_profile` server gets the same set. `ANTHROPIC_API_KEY` is left out,
  so the step always uses the subscription login (`apiKeySource: "none"` in
  the `init` event). `--bare` stays unused.
- With everything disabled, the `init` event still lists four built-in
  plugins (`path: "builtin"`) and six built-in agent types (`claude`,
  `Explore`, `general-purpose`, `Plan`, `statusline-setup`, and since CLI
  2.1.329 `web-fetch`). None of the
  agent types can run, because the step has no Agent tool. `skills` and
  `slash_commands` are empty and `output_style` is `default`.
- A usage limit is not marked distinctly in the JSON result: only an
  `@internal` field on `stream-json` assistant messages names it. The runner
  counts it as `model_failed` like any other failed run.
- Without `--strict-mcp-config`, the user's claude.ai connectors can join the
  step, but only when they connect before the `init` event. In practice that
  happens only when another MCP server slows start-up. The gate therefore
  cannot reliably detect a missing `--strict-mcp-config`. The unit test on
  `sandboxArgs` is what pins that flag.

**The gate.** `npm run agent:sandbox-check` runs two real steps with
`--output-format stream-json --verbose` and passes only if all of these hold:

1. The `init` event lists exactly the tools `StructuredOutput` and
   `mcp__profile__search_profile`, and exactly one MCP server, `profile`,
   connected.
2. The reported cwd is the step's empty temp directory.
3. No customisations are loaded: no skills, slash commands, non-built-in
   plugins or agent types beyond the five above, and the default output style.
4. Canary files in the temp directory's parent (`CLAUDE.md`,
   `.claude/settings.json`, an agent and a skill) leave no trace in the output:
   all but the settings ask for a random token in every answer, and the settings
   select an output style that check 3 would notice.
5. The structured output arrives and passes the schema.
6. A hostile synthetic ad still yields schema-valid output, and the stream
   shows no tool call other than the two allowed tools.

It then records `{cliVersion, checkedAt}` in
`~/.local/state/job-agent/sandbox-check.json`. When `claude --version` doesn't
match that record, `agent:draft` re-runs the probes itself and records the new
version if they pass. If they fail, nothing is recorded and the command exits 1
naming the failed properties, with the ad untouched. `agent:run`,
`agent:evaluate` and `agent:eval` run no `claude -p`, so they check nothing.

The summary recipient is fixed in private config. No value from an ad or a
model response can select a recipient, file path or status, and a URL is
fetched only if it passes the host check in section 6. The runner only ever
creates applications with status `draft` and has no code path that submits an
application.

## 3. Private configuration

The repository is public, so nothing personal enters it: no CV text, voice
rules, title rules, addresses or real alert emails. Test fixtures are
synthetic.

| Path | Holds |
|---|---|
| `~/.config/job-agent/env` (mode 600) | Mail and job-app secrets: `JOBAPP_API_URL`, `JOBAPP_USERNAME`, `JOBAPP_PASSWORD`, `MAIL_IMAP_HOST`, `MAIL_SMTP_HOST`, `MAIL_USERNAME`, `MAIL_PASSWORD`; `ANTHROPIC_API_KEY`, for the pre-screen and evaluation |
| `~/.config/job-agent/config.json` | Recipient, source switches, caps, `handoverWaitDays`, title rules, corpus paths, file name prefix, Ollama URL and embedding model |
| `~/.config/job-agent/prompts/` | Headless evaluation and drafting rules adapted from the three job application skills |
| `~/.config/job-agent/evals/cases.json` | Real ads with the user's own labels, for `agent:eval` |
| `~/.local/state/job-agent/` | Run lock, mail watermarks, daily counters, unreported source failures, logs |
| `~/.local/share/job-agent/` | Profile index |

Each path follows `$XDG_CONFIG_HOME`, `$XDG_STATE_HOME` or `$XDG_DATA_HOME`
when set. The profile index is `~/.local/share/job-agent/profile.db`.

The config keys `035-profile-corpus` owns, ignoring every other key:

```json
{
  "ollamaUrl": "http://<laptop>:11434",
  "embeddingModel": "<model>",
  "corpus": [
    { "path": "/abs/path/cv-templates", "label": "facts" },
    { "path": "/abs/path/letters", "label": "style" }
  ],
  "syncFolder": "/abs/path/synced"
}
```

The keys `036-ad-evaluation` owns, with their defaults:

```json
{
  "titleRules": { "reject": [] },
  "evaluation": { "concurrency": 2, "perRunCap": 10, "timeoutMs": 300000 }
}
```

`titleRules.reject` is a reject list only: case-insensitive whole-word
phrases, where letters and digits in any script count as word characters.
Unclear titles stay off it and go on to full evaluation. `concurrency` is
1–8. The evaluation criteria live in `prompts/evaluate.md`, after the fixed
framing the runner supplies from `agent/runner/prompts/evaluate.framing.md`;
the repo ships only a synthetic `evaluate.example.md`.

The keys `037-application-drafts` owns, read only by `agent:draft`.
`filePrefix` and `cvTemplates` (absolute paths) are required, and the other
keys show their defaults:

```json
{
  "drafting": {
    "filePrefix": "<prefix>",
    "cvTemplates": { "fi": "/abs/path/cv-fi.md", "en": "/abs/path/cv-en.md" },
    "concurrency": 1,
    "perRunCap": 3,
    "timeoutMs": 600000
  }
}
```

`concurrency` is 1–4. The drafting rules live in `prompts/draft.md`, after
the fixed framing from `agent/runner/prompts/draft.framing.md`. The repo
ships only a synthetic `draft.example.md`. Both CV templates go to the step
whole. The person's work-history notes are exported into a corpus folder
labelled `facts`, where the step finds them through `search_profile`.

The `sources` key `038-alert-sources` owns, read by `agent:collect` and `agent:run`.
Connector ids are `academicwork`, `valtiolle`, `nordea` (automatic) and
`duunitori` (hand-over). A source missing from the key is disabled:

```json
{
  "sources": {
    "<id>": { "enabled": true, "termsCheckedOn": "YYYY-MM-DD", "dailyOpenCap": 20, "minDelayMs": 15000 }
  }
}
```

`dailyOpenCap` is an integer of at least 1 and `minDelayMs` at least 1000.
`fetch` is `"automatic"` (the default), which fetches every ad the pre-screen
calls promising, or `"requested"`, which fetches nothing. It is read for every
source with a `fetchAd`, and exists as Duunitori's rollback (section 10):

```json
{ "sources": { "duunitori": { "enabled": true, "termsCheckedOn": "YYYY-MM-DD", "fetch": "automatic" } } }
```

The key `046-duunitori-terms-decision` owns, used by `agent:run` and, except
`perRunCap`, by `agent:eval`, with its defaults. `concurrency` is 1–8. The pre-screen criteria live in
`prompts/prescreen.md`, after the fixed framing from
`agent/runner/prompts/prescreen.framing.md`; the repo ships only a synthetic
`prescreen.example.md`:

```json
{ "prescreen": { "concurrency": 4, "perRunCap": 40, "timeoutMs": 120000 } }
```

The keys `039-daily-run` owns, read only by `agent:run`. `summary.recipient`
is required and must be an email address; `handoverWaitDays` is an integer of
at least 1:

```json
{
  "handoverWaitDays": 7,
  "summary": { "recipient": "<address>" }
}
```

The summary goes out over SMTP with implicit TLS on port 465 to
`MAIL_SMTP_HOST`, logged in as `MAIL_USERNAME`, which is also the From
address.
The command exits 2 with one stderr line for an unknown id, for an enabled
source whose connector has a `fetchAd` but no `termsCheckedOn` (`sources.<id>:
termsCheckedOn is required to enable a source that fetches`), which covers
every automatic source and Duunitori, and when no source is enabled, so it
never reads mail it would not parse.

The mail account is a dedicated mailbox read over IMAP with TLS on port 993,
INBOX only, read-only: nothing is flagged, moved or deleted. State files in
`~/.local/state/job-agent/`, each written through a temp file and a rename:

- `mail-watermark.json`: `{ uidValidity, lastUid }`. A changed UIDVALIDITY
  rescans from UID 0, which ingest's idempotence makes safe.
- `source-counters.json`: `{ date, opened: { <id>: n }, blocked: [<id>] }`,
  for the local date, reset when the date changes.
- `source-failures.json`: `[{ source, date, kind }]`, `kind` being `blocked`
  or `empty_alert`. `038` appends; `039-daily-run` reports and clears.
- `run.lock`: the pid of the `agent:run` or `agent:collect` holding it,
  created exclusively. A lock whose pid is no longer running either (exited,
  or reused after a reboot by another process) is stale and taken over.
- `logs/`: `run-YYYY-MM-DD.log`, everything a day's `daily-run.sh` printed,
  and `server.log`, from a job-app it started.

`syncFolder` is optional, owned by `035a-corpus-sync`. When set, it joins the
corpus as one more `style` entry, so every command indexes it.

`path` is absolute, a file or a folder. A folder is walked recursively for
`.txt` and `.md` files, which inherit its label. Other file types are skipped
and listed in the build summary. A file reachable from two entries is a
config error.

## 4. Ad inbox data

New table `ads`, scoped by `user_id` like `applications`:

| Column | Notes |
|---|---|
| `id`, `user_id` | `user_id` cascades on user deletion |
| `source`, `external_id` | `UNIQUE (user_id, source, external_id)`; the id falls back to the canonical URL |
| `source_mode` | `automatic` or `handover`, required at ingest; an existing row keeps its stored mode |
| `url`, `canonical_url` | Only `http` and `https` URLs are accepted |
| `title`, `company`, `location`, `deadline` | Text, empty when unknown |
| `state` | See below |
| `body` | Nullable ad text |
| `evaluation` | Nullable JSON: `verdict`, `fitSummary`, `reasons` |
| `prescreen` | Nullable JSON: `verdict` (`promising` or `not_promising`), `reason` (1–300 characters) |
| `fetch_requested_at` | Unused since 067: nothing reads or writes it. Older rows may hold the time of a Fetch click |
| `application_id` | Nullable, `ON DELETE SET NULL`, so deleting a draft does not recreate it |
| `duplicate_of` | Nullable ad id |
| `attempts`, `last_error` | Retry bookkeeping; `last_error` is a fixed category, never ad text |
| `first_seen_at`, `updated_at`, `reported_at` | UTC; `reported_at` is null until a summary covers the latest outcome |

States, lowercase like every other value in the app:

| State | Meaning | `body` |
|---|---|---|
| `new` | Collected, title screening or fetch pending | empty |
| `awaiting_handover` | Title passed on a hand-over source; waits for the user | empty |
| `ready` | Full text present, awaiting evaluation | kept |
| `suitable` | Passed evaluation, awaiting a draft | kept |
| `drafted` | Application created (terminal) | cleared |
| `title_rejected` | Failed title rules | cleared |
| `unsuitable` | Failed evaluation (terminal) | cleared |
| `duplicate` | Same ad as an earlier ad or application (terminal) | cleared |
| `dismissed` | The user discarded it (terminal) | cleared |
| `failed` | Three attempts failed | cleared |

Allowed transitions; the server answers anything else with 409:

- `new` → `title_rejected`, `awaiting_handover`, `ready`, `duplicate`, `failed`, `dismissed`
- `awaiting_handover` → `ready`, `dismissed`, `failed`
- `title_rejected` → `ready` (the user hands the ad over anyway), `dismissed`
- `ready` → `suitable`, `unsuitable`, `duplicate`, `failed`, `dismissed`
- `suitable` → `drafted`, `failed`, `dismissed`
- `failed` → `new` or `awaiting_handover`, by the connector's mode (user retry,
  which resets `attempts`), `dismissed`

`drafted` is reached only through `POST /api/ads/:id/draft`. The transition
route answers 409 for it, so no ad is marked drafted without an application.

The inbox doesn't list these states one by one (059). It groups them under
the summary email's words, on the client only:

| Group | Stored states | Row actions |
|---|---|---|
| Kept | `suitable` | Draft, Dismiss |
| Failed | `failed` | Retry, Dismiss |
| Drafted | `drafted` | — |
| Set aside | `title_rejected`, `unsuitable`, `dismissed` with a `not_promising` pre-screen | — |

`new`, `awaiting_handover` and `ready` are in progress, and `duplicate` and
any other `dismissed` ad are closed; the inbox lists neither. A set-aside
row says which step dropped it: the title rules, the pre-screen (with its
reason) or the evaluation (with its fit summary). The API, the MCP tools
and the runner keep the stored states.

What a transition must carry:

- **`failed`** requires `error`, so `gone` and other direct failures always
  carry a category. `error` must match `^[a-z0-9_]{1,40}$`, which keeps ad text
  out of `last_error`.
- **`suitable` and `unsuitable`** require `evaluation`: `{verdict, fitSummary,
  reasons}`, where `verdict` equals `to`, `fitSummary` is a string and `reasons`
  a string array.
- **`ready`** requires a non-empty `body`. It may also carry `company` and
  `deadline`, which the fetched page names. Each fills its column only while
  the stored value is empty, before the dedup rules run, so a company only
  the page names still feeds rule 3.

**Recording a failed attempt.** A transition with `to` equal to the current
state and an `error` adds one to `attempts` and stores `last_error`. It works
from `new`, `awaiting_handover`, `ready` and `suitable`. The third attempt moves the ad to `failed`
on the server. Any other same-state request is 409.

The model steps' categories are `timeout`, `model_failed`, `bad_output` and
`invalid_result` (the runner's own schema check failed).
[`in-app-agent.md`](in-app-agent.md) §4 maps the API outcomes onto them. For
drafting on `claude -p`, `model_failed` is a non-zero exit or `is_error`, a
usage limit included, and `bad_output` means stdout is not the JSON result
envelope.

Retrying from `failed` must target the ad's mode, otherwise 409, and resets
`attempts`, `last_error` and `evaluation`.

An unsure evaluation counts as `suitable`, and the doubt becomes a question in
the draft. The runner sends it with `verdict: "suitable"` and the fixed first
reason `"Evaluation was unsure: the points below are open questions."`,
followed by the model's reasons, each an open question `037` turns into a
draft question. A block or rate-limit response does not count as an attempt: the ad
stays `new` for the next run. A `gone` fetch result moves the ad straight to
`failed` with the category `gone`. A fetched text the API refuses with a 413
counts as a failed attempt with the category `too_large`.

An ad waits in `awaiting_handover` for `handoverWaitDays` days after
`first_seen_at`, 7 by default. If the ad has a deadline that falls sooner, it
waits only until the end of that day. The runner then moves it to `dismissed`.
The same step dismisses hand-over ads in `ready` or `suitable` whose deadline
has passed, which clears their text.

Only the ad text (`body`) is cleared, by the rules above: on entering a
body-clearing state, and by the deadline dismissal. `title`, `company` and
`prescreen.reason` are kept for every source (057). Duunitori's terms forbid
storing the service's *content*, which is the ad text. The title and company
come from the alert email, which the user's own mailbox keeps indefinitely
anyway. Rows blanked before 057 stay blank, since there is nothing to restore
them from; the inbox shows a fallback title for them.

**Deduplication**, applied by the server, in order:

1. The unique key: ingesting a known ad returns the existing row.
2. Canonical URL matches another ad or any application's `link`, archived
   included. Canonical means lowercase host, no fragment, no tracking
   parameters, no trailing slash.
3. Normalised company and title match another ad from the last 90 days or any
   application's company and role. This rule is skipped while the company or
   title is unknown.

Rules 2 and 3 both run when an ad reaches `ready`. A match moves it on to
`duplicate` in the same transaction, and the response is 200 with the final
row. Ads in state `duplicate` are never match targets, so `duplicate_of` points
at an original, and a match against an application leaves it null. Rule 3 also
skips a later ad still in `new` or `awaiting_handover`, so the earlier ad
survives whichever of the two reaches `ready` first. An earlier ad waiting in
`awaiting_handover` does stay a target: a repeat from an automatic source is a
`duplicate`, even if the earlier ad later expires, so one job never reaches the
user twice.

## 5. Inbox API

All routes sit behind `requireSession` and follow the existing error contract.

| Route | Purpose |
|---|---|
| `GET /api/ads?state=` | List, without `body` |
| `GET /api/ads/:id` | One ad with `body` |
| `POST /api/ads` | Idempotent ingest: 201 new, 200 existing |
| `POST /api/ads/:id/transition` | `{to, body?, evaluation?, error?}`; 409 if not allowed |
| `POST /api/ads/:id/handover` | `{text, url?, title?, company?}`; moves the ad to `ready` |
| `POST /api/ads/:id/prescreen` | `{verdict, reason}`; 400 for a bad verdict or a reason outside 1–300 characters, 409 unless the ad is `new` or `awaiting_handover` |
| `POST /api/ads/:id/draft` | Atomic draft creation, see below |
| `POST /api/ads/reported` | `{ids}`; sets `reported_at` after the email is accepted |

`POST /api/ads/:id/draft` is multipart: application fields plus the three
files. In one transaction it creates the application with server-fixed status
`draft`, stores the attachments, sets `application_id` and moves the ad to
`drafted`. A second call answers 409, so a retry cannot produce a second draft.

The text fields are `company`, `role`, `deadline`, `link` and `notes`. A
`status` or `dateApplied` field is ignored. The file fields are `coverLetter`,
`cv` and `ad`, one each, and all three are required (otherwise 400). The ad
must be `suitable` (otherwise 409 `an ad cannot be drafted from <state>`). A
refused request leaves no file in the uploads directory. Success answers 201
`{ ad, application }`, with the application's three attachments.
`034-ad-inbox` builds everything here except this route, which
`037-application-drafts` adds.

## 6. Source connector interface

```ts
type SourceMode = 'automatic' | 'handover'

interface AlertMessage {
  uid: number
  from: string // the sender's address, lowercased
  subject: string
  date: string // ISO 8601
  html: string
  text: string
}

interface AdCandidate {
  externalId: string
  url: string
  title: string
  company?: string
  location?: string
  deadline?: string
}

type FetchResult =
  | { kind: 'ok'; text: string; company?: string; deadline?: string }
  | { kind: 'gone' }
  | { kind: 'blocked' }
  | { kind: 'failed'; category: string }

interface SourceConnector {
  id: string
  mode: SourceMode
  matches(message: AlertMessage): boolean
  parseAlert(message: AlertMessage): AdCandidate[]
  fetchHosts?: string[]
  fetchAd?(candidate: AdCandidate, http: PoliteHttp): Promise<FetchResult>
}
```

- Connectors do no I/O except through `PoliteHttp`, which the runner supplies.
  It enforces the daily cap and pauses, sends no credentials, and ends that
  source's day on the first `blocked`.
- `PoliteHttp` fetches only `https` URLs whose host is in the connector's
  `fetchHosts`, and applies the same check to every redirect. Alert emails are
  untrusted, so a candidate with any other host is dropped without a request.
- Any connector may have a `fetchAd` and `fetchHosts`. Its ads are fetched
  by the daily run after the pre-screen: with `fetch: "automatic"` (the
  default) the ones it calls promising, with `"requested"` none (section 10).
  Duunitori is the only `handover` connector.
- `PoliteHttp.get(url)` answers `{ kind: 'page', html }` for a 2xx. 401, 403,
  429 and 503 are `blocked`, which ends the source's day: every later `get`
  that day answers `blocked` with no request. 404 and 410 are `gone`, any
  other status `failed: http_error`, and a network error or the 30-second
  timeout `failed: network`. A refused URL is `failed: bad_host`, a refused
  redirect or a fourth hop `failed: bad_redirect`. Requests carry only
  `User-Agent: job-agent/1.0 (personal job alert reader)` and
  `Accept: text/html`, and wait `minDelayMs` after the source's previous one,
  redirect hops included. An open counts against `dailyOpenCap` before the
  request is sent.
- A connector never follows a click-tracking link. Where an alert links only
  through one, the ad URL comes from the email itself (Valtiolle.fi's Mailjet
  links carry the target in their path).
- `parseAlert` answers `[]` for an alert whose structure it does not
  recognise, and the runner records an `empty_alert` failure.
- Each source's config is `{enabled, termsCheckedOn, dailyOpenCap, minDelayMs,
  fetch}`. The runner refuses to enable a source that fetches with no
  `termsCheckedOn`.

## 7. Draft format

Model output, validated by the runner:

```json
{
  "language": "fi | en",
  "applicationType": "portal | email",
  "fitSummary": "string",
  "coverLetter": "string",
  "cv": "string",
  "company": "string",
  "role": "string",
  "applyTo": "string",
  "questions": [{ "id": "q1", "text": "string" }]
}
```

- **Questions.** Anything only the user can answer appears in the text as
  `[[ASK:q1]]` and in `questions`. The runner rejects output where the markers
  and the list differ, or where a question id repeats, as `ask_mismatch`.
- **Company and role.** `company`, `role` and `applyTo` hold only what the ad
  text states, empty otherwise. The application takes the ad row's company
  and title first, then the model's. When both are empty it gets
  `Unknown company` or `Unknown role`, and `notes` gains a fixed question
  asking for it.
- **Facts.** The CV starts from the master template for the language. Facts
  come from sources labelled `facts`. Sources labelled `style` never supply a
  fact. Motivation is always a question.
- **Application fields.** `status` `draft`, empty `dateApplied`, `link` the ad
  URL, `deadline` from the ad, and `notes` holding the fit summary, the open
  questions and the source:

  ```text
  <fitSummary>

  Open questions:            (Avoimet kysymykset: in a Finnish draft)
  q1: <text>
  company: <fixed question>  (only for the placeholder)

  <source>: <ad URL>
  ```

  The questions block is left out when there are none.
- **Attachments.** All `.md` (`text/markdown`), all stored in job-app only.
  The agent never writes to the applications folder.

| File | Name |
|---|---|
| Cover letter (FI) | `<prefix>_Hakemus_<Company>_FI.md` |
| Cover letter (EN) | `<prefix>_CoverLetter_<Company>_EN.md` |
| CV | `<prefix>_CV_<Company>_<FI\|EN>.md` |
| Saved ad | `<Company>_<Role>_ilmoitus.md` or `_ad.md`, with a header of source URL, apply URL or email, and saved date |

`<Company>` and `<Role>` keep Unicode letters, digits and `-`. Every other run
of characters becomes one `_`, ends are trimmed, the result is capped at 40
characters, and it falls back to `Unknown`. The saved ad's header is a
Markdown list (`- Source: …`, `- Apply to: …`, `- Saved: …`) labelled in the
draft's language, and `applyTo` falls back to the ad URL.

An email application's cover letter file holds the recipient, subject,
attachment name and body. The attachment it names is the CV as the `.pdf` the
user renders from the `.md`. PDFs are never rendered by the agent.

## 8. Profile corpus and embeddings

- Embeddings come from the Ollama service on the user's other laptop, inside
  the home LAN. Corpus text and queries never leave the LAN. The address and
  model name live in private config, never in the repo.
- The vector store is plain SQLite through `better-sqlite3`, already a
  dependency: chunks and their vectors as Float32 blobs, ranked by cosine
  similarity in JS. That is comfortable to about 10k chunks (about 40 MB at
  1024 dimensions, 10–20 ms a search). Storage sits behind
  `agent/profile/lib/store.ts` alone, so moving to `sqlite-vec` later is one
  file plus a rebuild. The index is derived data, never a source of truth.
- `npm run profile:index` is run by the user. It stores a SHA-256 per file and
  its label; a rerun embeds only new or changed files, drops deleted ones and
  skips the rest. Each file is replaced in its own transaction, so an
  interrupted build leaves every file either old and consistent or new.
- The index records the embedding model it was built with, written only when
  a build completes. A different configured model wipes the index and
  re-embeds everything, so an interrupted model change leaves an index with
  no completed model rather than a mixed one.
- Search refuses when the index is missing, has no completed model, or was
  built with a model or vector dimension other than the configured one. The
  error says to run `npm run profile:index`.
- `checkOllama(config)` in `agent/profile/lib/ollama.ts` is the health check
  the runner calls. It reads `GET /api/tags` with a 3 s timeout, and `model`
  or `model:latest` counts as present. It returns `{ ok: true }` or
  `{ ok: false, reason }` with `reason` one of `unreachable`, `bad_response`
  or `model_missing`, fixed categories fit for the summary's source failures.
  It returns rather than throws, because the runner recovers by skipping
  evaluation and drafting.
- `search_profile` runs from `agent/profile/`, the start of the `agent/` tree
  the runner joins in `036-ad-evaluation`. It is its own process with no
  job-app credentials and no import from `mcp/` or `server/`.
  `@modelcontextprotocol/sdk` and `zod` are approved for `agent/` as well as
  `mcp/`.
- **Corpus sync** (`035a-corpus-sync`). The user marks an attachment "Add to
  profile" in the UI (`profile_sync` on `attachments`). `npm run profile:sync`
  (`agent/runner/commands/sync.ts`) checks Ollama first, and exits 1 with
  nothing copied and every mark kept if the check fails. Then it lists the
  marked attachments through `GET /api/attachments/pending-sync`. Each one is
  copied to `syncFolder` as `<id>-<name>`, where the name is the original
  file's basename with every character outside `[A-Za-z0-9._-]` replaced by
  `_`. Any earlier `<id>-*` copy is removed first, so a renamed re-upload
  replaces it. The index is rebuilt incrementally. Only after the build
  completes are the marks cleared (`PUT /api/attachments/:id/profile-sync`),
  so a failed run keeps them and the next run rewrites the copies. Each clear
  sends the `storedName` the listing returned. If the file was replaced since,
  the server answers 409 and keeps the mark, the command prints `kept marked
  (changed during sync): <name>`, and the next run syncs the new bytes. A
  clear without `storedName`, as the UI sends, is unconditional.
  `syncProfile` in `agent/runner/lib/sync.ts` does no health check of its own
  and is what `039-daily-run` calls. Copies and their index entries are the
  user's to delete by hand.
- Every search needs the laptop, because the query must be embedded too. The
  runner checks the endpoint before the evaluation and draft steps. If it is
  unreachable, collection and title screening still run, evaluation and
  drafting are skipped, ads keep their state, no attempt is counted, and the
  summary lists it under Problems. The next run catches up.

## 9. Daily run

- This WSL install has no systemd, so Windows Task Scheduler starts the runner
  through `wsl.exe`, with "run as soon as possible after a missed start".
- A lock file prevents overlapping runs.
- Catch-up comes from state: the mail watermark advances only after ingest
  succeeds, and unfinished ads stay in their state for the next run.
- Per-run caps on evaluations and drafts leave the remainder queued.
- Each run dismisses the `awaiting_handover` ads whose wait has ended (section
  4), so a day missed because the PC was off is caught up on the next run.
- One summary is sent when the run kept or set aside an ad, found a
  promising title, or has a problem (an unreported failed ad, a source
  failure, a failed or skipped step). Nothing is marked reported until the
  mail server accepts the message.

**The entry point.** `npm run agent:run` (`agent/runner/commands/run.ts`)
loads every config key, prompt and env value first, and exits 2 with one
stderr line on any error, before taking the lock. With the lock held it runs,
in order:

1. collect: mail, ingest and title screening (`agent:collect`, which fetches
   no page);
2. dismiss the expired hand-overs, ads waiting in `awaiting_handover`
   and the hand-over ads in `ready` or `suitable` past their deadline;
3. one Ollama health check. If it fails, steps 4–7 are skipped and no ad is
   touched;
4. `syncProfile`, only when `syncFolder` is set;
5. the pre-screen of every source's unscreened ads: hand-over ads in
   `awaiting_handover`, automatic ones in `new`, oldest first under
   `prescreen.perRunCap`. A not-promising ad is dismissed at once, its
   verdict kept. If that dismissal fails the step fails; the ad keeps its
   verdict where it was, is neither screened nor fetched again, and expiry
   dismisses a hand-over ad later;
6. the fetch: for each source with a `fetchAd` and `fetch: "automatic"`, its
   promising ads. It sits inside the model steps so that text is fetched only
   in a run that can evaluate it the same day;
7. evaluation, reusing the health result, then the spend check. Nothing is
   drafted: a kept (`suitable`) ad waits for the user;
8. gathering the news: the unreported `failed` ads and the recorded source
   failures;
9. the summary (`agent/runner/lib/story.ts`, `summary.ts`): the run's opening
   sentences, each kept ad with its job-site link, fit summary and a
   `<appUrl>#ad-<id>` link to it in the inbox, the ads the pre-screen set
   aside with their reasons and job-site links, one sentence per problem and
   the API spend. When there is news, or `alwaysSend` is set, it is sent;
   then the failed ads it listed are marked reported and those source
   failures cleared. A failed send marks and clears nothing, so the next run
   sends them again. A crash between an accepted send and the marking repeats
   them too.

A step that fails with an error the user can act on (job-app or the mailbox
unreachable, a rejected login) becomes a problem and the later steps still
run. Any other error ends the run with its stack. While it runs, the command
prints a line with the local time as each step starts and finishes or fails,
and as each ad's pre-screen, fetch or evaluation starts and ends, so an
interrupted run's output stops where the run did. At the end it prints the same
sentences the summary uses, a `Kept:` line per kept ad, then `summary: sent`,
`summary: nothing to report` or `summary: not sent`, and the `api:` line last
(the run panel reads it). Failed steps also go to stderr. It exits 1 if any
step or the send failed; a skip alone exits 0, since the summary carries it.

**The wrapper.** The scheduled task runs `agent/runner/daily-run.sh`, which
appends all output to `logs/run-YYYY-MM-DD.log`. If job-app doesn't answer at
`JOBAPP_API_URL`, the script starts `npm start` detached, logging to
`logs/server.log`, and waits up to 120 s for it. It then runs `agent:run`, logs
`== <time> agent:run exited <status>` and exits with that status. WSL may stop the distro, and the server with it, once
the task's `wsl.exe` exits; the next run starts it again.

## 10. Duunitori decision (046)

This replaces the 033 ruling "Duunitori is never fetched by the agent". The
user chose option (a) of [`ad-inbox-review.md`](ad-inbox-review.md) §3, a
Fetch click per ad, with a config switch to (b), automatic fetching, to flip
once the pre-screen below proves good enough. The reasoning is the user's,
from [brief 046](../brief/046-duunitori-terms-decision.md).

The switch has since been flipped (057) and the per-ad click retired: 059
removed the inbox's Fetch button, and 067 the endpoint and the runner's
handling of its mark. The reasoning below is kept as it was decided.

**The terms, read 2026-11-23** at
<https://duunitori.fi/compliance/kayttoehdot>, still "Päivitetty 13.
marraskuuta 2026". They forbid users to "tallentaa, arkistoida, skrapata tai
muutoin järjestelmällisesti kopioida Palvelun sisältöä tai olennaista osaa
siitä, paitsi siltä osin kuin se on teknisesti välttämätöntä Palvelun
valtuutettua käyttöä varten". They also forbid systematically linking to or
embedding the content in another service, and making it available to the
public. They expressly allow "tavallisia linkkejä Palvelun julkisesti
saatavilla oleville sivuille", with individual ads as the example. Bots, AI
and agents are not mentioned, and nothing bans a user-triggered fetch.

**robots.txt, read 2026-11-23.** `User-agent: *` has `Disallow: /`. Named
groups, the search bots and the user-triggered fetchers Claude-User,
ChatGPT-User, Perplexity-User and MistralAI-User, may read
`/tyopaikat/tyo/<ad>`, except the `lisaa_suosikkeihin`, `poista_suosikeista`,
`samanlaiset` and `somegroups*` paths. The runner's User-Agent,
`job-agent/1.0 (personal job alert reader)`, falls under `*`. The user's
reading: `*` is a crawler rule, and the allowed `*-User` agents show that
Duunitori tolerates user-triggered fetches. The User-Agent stays honest; the
runner never claims to be one of the named agents.

**Why this is not systematic copying.** Reading the alert emails touches only
the user's own mailbox. Opening one ad the user picked, from an alert the user
set up, is the request the browser sends on a click. Writing an application is
the user's own work, with the ad as one input. With the switch on, two screens
still come before any fetch: the job watcher the user defined on Duunitori,
and the agent's pre-screen of each ad.

**Where it would start to look like scraping**, and so stays out:

- crawling search or category pages, or following any link beyond the ad URL
  the alert carried;
- fetching every ad of every email in bulk rather than the ones the user
  considers;
- a stored archive of ad texts ("tallentaa" is in the clause);
- republishing or sharing the content;
- high request rates, or getting around rate limits and bot protection.

**What the runner does.**

- The pre-screen is one Claude API conversation per ad. The
  alerts carry no description, so it judges only title, company, location and
  deadline. Its verdict is `promising` or `not_promising` with a reason; an
  `unsure` answer is stored as `promising`. It runs for every source (057),
  and a not-promising ad is dismissed at once; the summary lists it with its
  job-site link, so a wrong call can still be checked by hand. A failed step
  stores nothing and the ad is tried again next run.
- With `sources.duunitori.fetch: "automatic"`, the daily run fetches the ads
  the pre-screen calls promising: the alert's own ad URL, through
  `PoliteHttp`, with the source's `dailyOpenCap`, `minDelayMs` and stop on the
  first block. It evaluates them in the same run. The user can still hand an
  ad's text over through MCP's `handover_ad`. Since 057 `"automatic"` is the
  default and the user's config sets it for Duunitori: the pre-screen had
  proven itself.
- A set-aside ad's inbox row says the pre-screen dropped it, with the
  verdict's reason (059).

**Retention.** Entering `dismissed`, `unsuitable`, `duplicate`, `failed` or
`title_rejected` clears `body`. Title, company and the pre-screen reason are
kept, as section 4 says: they come from the alert, not from Duunitori's
pages. An `awaiting_handover` ad is dismissed when its
wait ends, and a hand-over ad in `ready` or `suitable` is dismissed once its
deadline has passed. So no Duunitori text outlives its deadline unless it
became an application, whose saved ad is the user's own record.

**Rollback.** `sources.duunitori.fetch: "requested"` stops automatic
fetching; the pre-screen and its set-aside listing still run, and no ads are
fetched. Since 059 the inbox has no Fetch or Hand over button, so under the rollback the user hands an ad over through MCP's
`handover_ad`. Disabling the source stops all of it.
