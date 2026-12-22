---
slug: 067-retire-fetch-request
date: 2026-12-22
---

# Remove the unused fetch request

## Problem

Stream 059 removed the inbox's Fetch button, and nothing calls
`POST /api/ads/:id/fetch-request` any more. The endpoint, the
`fetchRequestedAt` field and the runner's handling of it remain, and they
suggest a way to fetch an ad that the user doesn't have.

## What done looks like

1. The endpoint is gone, and `fetchRequestedAt` with it from the API's
   answers, the types and the runner.
2. `fetch: "automatic"` works as before.
3. `fetch: "requested"` is still accepted, as the Duunitori rollback, and
   fetches no ads.
4. Hand-over expiry follows its normal wait and the deadline for every ad.
5. README, `job-search-agent.md` and the subsystem pages describe this.

## Approach

Delete, starting from the runner's `wanted` and `handoverExpired`. Leave the
`fetch_requested_at` column in the database: dropping it needs a migration and
gains nothing.

Rejected: keeping it for the rollback, because no user action can set the
mark; and bringing the button back, which would reverse 059.

## Out of scope

- Renaming the `"requested"` setting, which would break the private config.
- MCP's `handover_ad`, which stays the way to hand an ad over by hand.

## Related streams

- Needs `063-json-body-limit`, which changes the same fetch step.

## Open questions

- Do any waiting ads still carry a mark? After this they wait like any other
  ad. Check the real database before the plan.

---

**Next stage:** run `/sdlc`.
