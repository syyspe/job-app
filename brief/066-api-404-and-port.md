---
slug: 066-api-404-and-port
date: 2026-12-22
---

# JSON 404 for unknown API paths, and a checked PORT

## Problem

Two places in the server's setup break the error rules in `CLAUDE.md`:

- With a session, an unknown `/api` path falls through to Express's own HTML
  404 page. Every API failure should be JSON.
- `PORT` isn't validated. A value that isn't a number crashes with a stack
  trace and exit 1, where the other settings give one line and exit 2.

## What done looks like

1. With a session, an unknown `/api` path answers 404 with `{error, requestId}`,
   for every method, with and without a built client being served.
2. Without a session it is still a JSON 401.
3. Client routes outside `/api` still serve the app.
4. A `PORT` that isn't a whole number from 0 to 65535 gives one stderr line
   and exit 2, before the database is opened.
5. An unset `PORT` still means 3001, and 0 still picks a free port, which the
   tests use.

## Approach

A catch-all after the last `/api` router throws `HttpError(404, ...)`; mount
order in `app.ts` matters. A `parsePort` joins the other parsers in
`server/lib/config.ts`.

## Out of scope

- 405 answers for a known path with the wrong method.

## Related streams

- Needs `061-run-ownership` (`server/index.ts`) and `063-json-body-limit`
  (`server/app.ts`).

## Open questions

- An empty `PORT=` currently becomes 0, a random port. Should it count as
  unset, as an empty `TLS_CERT` and `LISTEN_HOSTS` do?

---

**Next stage:** run `/sdlc`.
