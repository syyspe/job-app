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

1. An attachment text and an ad text of 500 kB both save.
2. The limit is 1 MB (1,048,576 bytes) for every JSON body, and a body over
   it is a JSON 413 with `error` and `requestId`.
3. An ad the API refuses as too large counts as a failed attempt on that ad,
   and the fetch step goes on to the next one.

## Approach

Set one explicit limit in `app.ts`. Login is parsed before the session check,
so anonymous requests get the same 1 MB, which is accepted. Point 3 is needed whatever the limit is.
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
- `062-save-conflicts` may be in flight. It changes how an application is
  saved, and shares no production code with this one. Both may change
  `server/routes/applications.test.ts`, here only the 413 test, and the
  gotchas in `docs/subsystems/applications/README.md`, here only the one on
  the 100 kB limit. The later one to merge keeps both changes.
- `061-run-ownership` is in flight and changes agent runs. The only page both
  may touch is `docs/subsystems/api-core/README.md`, in different gotchas.

---

**Next stage:** run `/sdlc`.
