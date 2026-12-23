# Bugs found while documenting

The documentation baseline of 2026-12-22 turned up eight bugs. This page
orders their fixes, tracks them, and records what was decided before the
streams started. A stream that needs to change a decision here changes this
file in the same PR.

Index: [content plan](content-plan.md)

## Streams

In the order to fix them. Bug numbers are the ones in the next table.

| Stream | Bugs | Brief | State | Needs |
|---|---|---|---|---|
| `061-run-ownership` | 1 | committed | done | — |
| `062-save-conflicts` | 6 | committed | done | — |
| `063-json-body-limit` | 2 | committed | done | — |
| `064-local-times` | 3 | committed | done | — |
| `065-forms-keep-text` | 7 | committed | done | 062 |
| `066-api-404-and-port` | 4, 5 | committed | done | 061, 063 |
| `067-retire-fetch-request` | 8 | committed | done | 063 |

The rules for picking the next stream are the ones in
[`job-search-agent.md` "Picking the next stream"](job-search-agent.md#picking-the-next-stream),
applied to this table. **Needs** here means "changes the same files", so that
two open branches don't collide:

- 062 and 065 both change `ApplicationForm.tsx` and `ApplicationsView.tsx`.
- 061 and 066 both change `server/index.ts`; 063 and 066 both change
  `server/app.ts`.
- 063 and 067 both change the runner's fetch step.

061, 062, 063 and 064 are independent and can run as parallel worktrees.

**Why this order.** 061 and 062 come first because they misreport or lose data.
063 is third because of what reading the runner showed (see bug 2). 064 is
small and wrong on every application. 065 loses typed text, but only when a
request fails. 066 and 067 affect nobody's data.

## Bugs

"Gotcha" is where the docs described the bug before its fix. A stream's docs
step removes or rewrites that entry, and any other that repeats it.

| # | Bug | Gotcha |
|---|---|---|
| 1 | A second server on the same database marks a live agent run as interrupted, even if it then fails to bind its port | [api-core](subsystems/api-core/README.md#gotchas) |
| 2 | JSON requests over 100 kB are refused with a 413 | Removed; the limit is now 1 MB, see [api-core](subsystems/api-core/README.md#a-request-in-mount-order) and [applications](subsystems/applications/README.md#gotchas) |
| 3 | "Created" and "Updated" show UTC as if it were local time | Removed; see [web-core](subsystems/web-core/README.md#dates-and-times) |
| 4 | An unknown `/api` path answers with an HTML 404 when logged in | Removed; see [api-core](subsystems/api-core/README.md#a-request-in-mount-order) |
| 5 | A `PORT` that isn't a number crashes with a stack trace | Removed; see [api-core](subsystems/api-core/README.md#startup) |
| 6 | Saving an open application row can undo newer changes | Removed; see [applications](subsystems/applications/README.md#saving-an-open-row) |
| 7 | The add forms for applications and users clear even if the request fails | Removed; see [applications](subsystems/applications/README.md#the-screen) and [accounts](subsystems/accounts/README.md#managing-users) |
| 8 | Nothing calls `POST /ads/:id/fetch-request`, though the runner still reads what it sets | Was only in the endpoint table of [ad-inbox](subsystems/ad-inbox/README.md#routes); the route and its row are removed |

Reading the code for this plan added to three of them:

- **Bug 1 has a second case.** A second server on *another* port with the same
  database closes live runs too, so binding the port first isn't enough.
- **Bug 2 could stop the daily run's fetching.** The runner doesn't shorten an
  ad page before sending it. A 413 ended the whole fetch step and counted no
  attempt on the ad, so every later run stopped at the same ad, before the ones
  queued behind it. This was read from the code, not reproduced. A 413 now
  counts as a failed attempt, and the step goes on: see
  [ad-sources](subsystems/ad-sources/README.md#from-an-email-to-a-ready-ad).
- **Bug 3 also affects a day in the ad inbox.** An untitled ad is labelled with
  its first-seen day through the same kind of parsing, so an ad first seen late
  in the evening UTC gets the previous day.

## Decisions

Made with the user on 2026-12-22.

- **061:** cover both cases. Record which server process owns a run, and close
  only runs whose server is gone.
- **062:** Save changes only the fields the user edited. If one of those
  also changed elsewhere, it refuses, says so and keeps the typed text.
- **066:** bugs 4 and 5 share a stream, as each is a few lines of server setup.
- **067:** remove the endpoint and what reads its mark. The setting
  `fetch: "requested"` stays as the Duunitori rollback and then means that
  no ads are fetched.
