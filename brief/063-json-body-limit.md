---
slug: 063-json-body-limit
date: 2026-12-22
---

# Accept long ad and attachment texts

## Problem

`express.json()` runs with its default limit, so a JSON body over 100 kB is a
413. That limits edited attachment text and ad text, while a file upload may
be 10 MB.

The runner sends a fetched ad's text unshortened. A 413 there ends the whole
fetch step and counts no attempt on the ad, so every later run stops at the
same ad, before the ones queued behind it. This was read from the code
(`fetchRun.ts`, `dailyRun.ts`), not reproduced.

## What done looks like

1. An attachment text or ad text well over 100 kB saves.
2. There is still a limit, and a body over it is a JSON 413.
3. An ad the API refuses as too large counts as a failed attempt on that ad,
   and the fetch step goes on to the next one.

## Approach

Set one explicit limit in `app.ts`. Point 3 is needed whatever the limit is.
Three server tests send 150 to 200 kB and expect a 413, so they change with
the limit.

Rejected: shortening ad text in the runner, which would evaluate an ad on
part of its text without saying so.

## Out of scope

- The 10 MB upload limit.
- How long texts affect the cost of an evaluation; the spend caps cover it.

## Related streams

- `066-api-404-and-port` also changes `server/app.ts`, and
  `067-retire-fetch-request` the fetch step. Both wait for this one.

## Open questions

- The limit itself. 1 MB is the starting suggestion. Login is parsed
  before the session check, so the limit also applies to anonymous requests.

---

**Next stage:** run `/sdlc`.
