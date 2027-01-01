# Ad states

<!-- sources: server/lib/adStates.ts server/lib/ads.ts server/lib/adDedup.ts server/lib/adValidation.ts agent/runner/lib/evaluationRun.ts agent/runner/lib/fetchOutcome.ts agent/runner/lib/handoverExpiry.ts agent/runner/lib/prescreenRun.ts agent/runner/lib/screen.ts src/lib/adStates.ts -->

Up: [ad-inbox](../README.md) · Index: [content plan](../../../content-plan.md)

## Purpose

Decides where an ad may go next, and what each move does to its text, attempts
and duplicate link. The contract behind it is in
[job-search-agent](../../../job-search-agent.md), section 4.

## Key files

| File | What it does |
|---|---|
| `@file server/lib/adStates.ts` | The tables: transitions, text clearing, attempts, retry targets |
| `@file server/lib/ads.ts` | Applies a move to a row |
| `@file server/lib/adDedup.ts` | Canonical addresses and the two duplicate searches |
| `@file server/lib/adValidation.ts` | What a request may contain |

## Transitions

"Attempts" means the third failed attempt.

| From | To | Moved by |
|---|---|---|
| `new` | `title_rejected`, `awaiting_handover` | Title screening. Only hand-over sources go to the second |
| | `ready` | A fetched page, or a hand-over |
| | `duplicate` | The server |
| | `failed` | A page that is gone, or attempts |
| | `dismissed` | The pre-screen, or the user |
| `awaiting_handover` | `ready` | A hand-over, or a fetched page |
| | `failed` | A page that is gone, or attempts |
| | `dismissed` | The pre-screen, expiry, or the user |
| `ready` | `suitable`, `unsuitable` | Evaluation |
| | `duplicate` | Allowed, but no client asks for it |
| | `failed` | Attempts |
| | `dismissed` | Expiry of a hand-over ad's deadline, or the user |
| `suitable` | `drafted` | The draft route only; not in the table |
| | `failed` | Attempts |
| | `dismissed` | Expiry of a hand-over ad's deadline, or the user |
| `title_rejected` | `ready`, `dismissed` | A hand-over; the user |
| `failed` | `new` or `awaiting_handover` | The user's Retry |
| | `dismissed` | The user |

**Any move to `ready` may be stored as `duplicate` instead.** `enterReady` does
that itself when it finds a match, from `awaiting_handover` and `title_rejected`
too, without asking `TRANSITIONS`.

`drafted`, `unsuitable`, `duplicate` and `dismissed` are final. The UI can only
dismiss `suitable` and `failed` ads; `dismiss_ad` in `mcp/` can dismiss from any
state that isn't final.

## What a move does

Every change of state goes through `saveMove`, which also clears `reported_at`
and moves `updated_at`.

| Entering | Needs | Effect |
|---|---|---|
| `ready` | Text that isn't blank | Stores the text, then looks for a duplicate |
| `suitable`, `unsuitable` | An evaluation whose verdict matches | Stores it |
| `failed` | An error category | Stores it as `last_error` |
| `new`, `awaiting_handover` from `failed` | The right one for the source mode | Resets attempts, error and evaluation |
| `drafted` | Three files | Creates the application and links it |

**The text** (`body`) survives only in `ready` and `suitable`. Entering
`drafted`, `title_rejected`, `unsuitable`, `duplicate`, `dismissed` or `failed`
clears it. So a retried ad has no text and must be fetched or handed over again.
Title, company and the pre-screen verdict are kept.

**An error is a category**, matching `^[a-z0-9_]{1,40}$`, so that ad text can't
end up in `last_error`.

## Attempts

A transition to the ad's own state, with an `error`, records a failed attempt.
It works from `new`, `awaiting_handover`, `ready` and `suitable`. The third
(`MAX_ATTEMPTS`) moves the ad to `failed`. In the daily run's progress lines,
`failed: <category>` is one failed attempt, not the state.

A fetched text the API refuses as too large never reaches the move to `ready`.
The runner records it as a failed attempt with the category `too_large`.

**Attempts add up across steps.** Only a retry resets them. An ad whose page
took two failed fetches moves to `failed` at its first failed evaluation. Its
`last_error` also stays after a later step succeeds.

## Duplicates

| Rule | Looks for | Runs |
|---|---|---|
| Same source and external id | The ad itself, seen before | On ingest: returns the stored ad unchanged, whatever its state |
| Same address | `canonical_url`: no tracking parameters, fragment or trailing slash | On ingest, and on entering `ready` |
| Same company and title | Both, ignoring case, width and extra spaces | On entering `ready`, if the ad has both |

- **Ads are searched first, then the user's applications**, archived ones
  included. A match with an application leaves `duplicate_of` null.
- **A duplicate is never matched against**, so `duplicate_of` points at the first
  ad rather than at another repeat.
- **Any other state matches, dismissed and failed included.** A job the user
  dismissed doesn't come back under a new address.
- **The title rule ignores ads first seen over 90 days ago**, and later ads still
  waiting for their text, so the earlier ad survives. Neither limit applies to
  the address rule or to applications.
- **A page's company is filled in before the search**, so the title rule can use
  it.

## Gotchas

- **Asking for `ready` can answer `duplicate`.** The request succeeds, so read
  the state that comes back.
- **A retried hand-over ad may be fetched at once.** The retry keeps the
  pre-screen verdict, and with `fetch: "automatic"` a promising one is all the
  runner asks for.
- **Two sources with the same job** are only matched at `ready`, by title.

What this page says about attempts, retries and dismissed ads was confirmed by
running it on 2026-12-22.

## Tests

`server/lib/adStates.test.ts` checks every pair of states, and must be edited
with the table. In `server/routes/`, `ads.transitions`, `ads.attempts`,
`ads.dedup` and `ads.handover` cover the moves over HTTP.

## Related

- [ad-sources](../../ad-sources/README.md) — title rules and what a fetch reports
- [model-steps](../../model-steps/README.md#the-steps) — which step moves what
- [runner](../../runner/README.md) — expiry, and `reported_at`
