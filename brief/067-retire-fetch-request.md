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
   answers, the types and the runner. With a session, a POST to the old path
   answers 404. The JSON body for that 404 comes from 066, so don't test it here.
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

- Needs `063-json-body-limit`, which changes the same fetch step. It is merged.
- `066-api-404-and-port` is in flight. Both may edit `README.md` and `docs/`, in
  different sections: 066 the `PORT` setting and unknown API paths, this one
  fetching and hand-over. Either can merge first.

## Open questions

None. The real database was checked on 2026-12-23: nine ads carry a mark, and
none of them is waiting (seven drafted, one dismissed, one unsuitable). So no
ad's wait changes.

---

**Next stage:** run `/sdlc`.
