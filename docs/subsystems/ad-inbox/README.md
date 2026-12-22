# Ad inbox

<!-- sources: server/routes/ads.ts server/routes/agentRuns.ts server/lib/ad*.ts server/lib/agent*.ts server/lib/processIdentity.ts src/ads.css src/components/Ad[LRs]*.tsx src/components/AgentRunPanel.tsx src/lib/ad*.ts src/lib/agentRuns.ts src/lib/useAgentRuns.ts src/lib/sources.ts -->

Up: [architecture](../../architecture.md) · Index: [content plan](../../content-plan.md)

## Purpose

Where found ads are kept and decided on, and where runs of the agent are
started and followed. The server owns each ad's state and its rules. Finding,
fetching and judging ads is the runner's work: see
[ad-sources](../ad-sources/README.md) and
[model-steps](../model-steps/README.md).

## Where to look

| Task or question | Go to |
|---|---|
| Which state may follow which | `TRANSITIONS` in `@file server/lib/adStates.ts`, [ad-states](modules/ad-states.md) |
| What happens when an ad moves | `transitionAd` in `@file server/lib/ads.ts` |
| Why an ad is a duplicate | `@file server/lib/adDedup.ts` |
| What a route accepts | `@file server/lib/adValidation.ts` |
| Start a runner command from the server | `@file server/lib/agentRunner.ts`, `@file server/lib/agentRuns.ts` |
| Whether a run's server is still alive | `isAlive` in `@file server/lib/processIdentity.ts` |
| Which ads the page lists, under which heading | `adGroup` in `@file src/lib/adStates.ts` |
| Which buttons a row has | `AdButtons` in `@file src/components/AdRow.tsx`, `draftStatusOf` in `AdsView.tsx` |

## Routes

| Route | Called by | Does |
|---|---|---|
| `GET /ads?state=` | All three clients | Lists ads without their text |
| `GET /ads/:id` | `mcp/`, runner | One ad with its text |
| `POST /ads` | Runner | Stores a found ad: 201, or 200 with the stored one if it is known |
| `POST /ads/:id/transition` | All three | Moves an ad, or records a failed attempt |
| `POST /ads/:id/handover` | `mcp/` | Supplies the text of an ad the runner can't fetch |
| `POST /ads/:id/prescreen` | Runner | Stores the pre-screen verdict, without a move |
| `POST /ads/:id/draft` | Runner | Creates the draft application from three files |
| `POST /ads/reported` | Runner | Marks ads as covered by a summary email |
| `POST /ads/:id/fetch-request` | Nobody now | Sets `fetch_requested_at`, which the runner still reads |
| `GET`, `POST /agent/runs` | UI | Lists or starts runs; needs agent access |

## How an ad moves

```text
new ──► awaiting_handover ──► ready ──► suitable ──► drafted
 │              │               │           │
 └──────────────┴───────────────┴───────────┴──► failed ──► new / awaiting_handover
```

That is the main path; the full table, with `title_rejected`, `unsuitable`,
`duplicate` and `dismissed`, is in [ad-states](modules/ad-states.md). An
automatic source's ads go straight from `new` to `ready`.

- **The server enforces the table.** A move it doesn't allow is a 409.
- **`drafted` is reachable only through the draft route**, so no ad is marked
  drafted without an application.
- **Moving an ad to the state it is already in records a failed attempt.** It
  needs an `error`, and the third attempt, counted across all steps, moves the
  ad to `failed`.
- **The text is kept only while a later step needs it.** Entering any final
  state, `failed` or `title_rejected` clears it.
- **A fetched page only fills an empty company or deadline**, never replaces one.
  A hand-over is the user's word, so what it names does replace the stored
  address, title and company.
- **Duplicates are looked for twice:** on ingest by address, and on entering
  `ready` by address and then by company and title. Both compare with the
  user's applications too.

## A draft run, end to end

1. The user clicks Draft on a suitable ad. `useAgentRuns.start` posts
   `{kind: 'draft', adId}` to `/api/agent/runs`.
2. The route checks that no run is current (409) and that the ad is the
   caller's (404) and `suitable` (409).
3. `startRun` spawns `agent/runner/commands/draft.ts <adId>`, inserts an open
   row and answers 201. Each output line is appended to the row, which keeps
   the last 64 Ki characters.
4. The page polls the list every 3 seconds while a run is current. The row
   shows "Drafting…" and every other start button is disabled.
5. The runner posts the three files to `/ads/:id/draft`. In one transaction the
   server creates the application, attaches the files and moves the ad to
   `drafted`. If it refuses, it deletes the uploaded files again.
6. The process ends and the row gets its exit code. The next poll finds no
   current run and reloads the ads.

**What the spawned process gets.** A fixed script per kind, no shell, and only
the variables in `ENV_ALLOWLIST`. The server's own secrets stay behind. The only
request value on the command line is the ad id, already checked to be a positive
integer.

## The page

The stored states are shown as four groups, in the words of the summary email:

| Group | States | Buttons |
|---|---|---|
| Kept | `suitable` | Draft (agent access only), Dismiss |
| Failed | `failed` | Retry, Dismiss |
| Drafted | `drafted` | — |
| Set aside | `title_rejected`, `unsuitable`, and `dismissed` by the pre-screen | —; the row says which step dropped it and why |

**Everything else isn't listed at all**: ads still in progress, duplicates and
those dismissed by the user or by expiry. `mcp/`'s `list_ads` shows them.

`AdsView` owns the data. For users with agent access it also shows
`AgentRunPanel`: Run now, Check mail, the current run's output, and otherwise
the last ten runs, one per page. A `#ad-<id>` link selects that ad's group,
marks the row and scrolls to it.

## Gotchas

- **Runs are shared, ads aren't.** Everyone with agent access sees every run and
  its output, and one user's run blocks the others'. The runner logs in as its
  own configured user, whoever pressed the button.
- **A run that shows as interrupted may still be going.** On startup the server
  closes the open runs whose server is gone, but nothing stops the process that
  server had started.
- **A run belongs to the server that started it.** `owner` holds that process's
  boot id, pid and start time, so a reused pid doesn't pass for it. A second
  server on the same database leaves the run open while its owner lives. If the
  owner then dies, the run blocks new ones until some server next starts.
- **Without `/proc`, as on macOS, runs have no owner**, and every start closes
  all open ones.
- **Exit code null means interrupted**: killed, never started, or cut off by a
  server restart.
- **Every change of state clears `reported_at`**, so the ad can appear in a
  later summary. Pre-screening and failed attempts below the limit don't.
- **`retryTarget` exists on both sides** and must agree. The server refuses a
  retry to the wrong state with a 409.
- **`runSpend` parses the runner's `api:` output line.** Changing that line in
  the runner hides the spend here.
- A new source needs a label in `@file src/lib/sources.ts`, or its slug is
  shown.

## Tests

Server: `server/routes/ads*.test.ts`, one per topic, on `withAdsApi`;
`agentRuns.test.ts` for route and library, on `fakeChild`; and `adDedup`,
`adStates` and `agentRunner` in `server/lib/`. Client: a test beside each
component and helper. End to end: `ads` and `agentRuns` in `e2e/`, with stub
commands.

## Modules

- [ad-states](modules/ad-states.md) — every transition, attempts, duplicates,
  and when text is cleared

## Related

- [job-search-agent](../../job-search-agent.md) and
  [in-app-agent](../../in-app-agent.md) — the agreed contracts behind this
- [runner](../runner/README.md) — what a run does
- [accounts](../accounts/README.md#three-levels-of-access) — agent access
