# API core

<!-- sources: server/index.ts server/app.ts server/middleware/contentType.ts server/middleware/errors.ts server/middleware/requestLogging.ts server/routes/config.ts server/lib/config.ts server/lib/httpError.ts server/lib/logger.ts server/lib/migrations.ts -->

Up: [architecture](../../architecture.md) · Index: [content plan](../../content-plan.md)

## Purpose

What every API request goes through whatever its resource: startup, the order
the routers are mounted in, errors, logging and server configuration. The
routes themselves belong to [accounts](../accounts/README.md),
[applications](../applications/README.md) and
[ad-inbox](../ad-inbox/README.md).

## Where to look

| Task or question | Go to |
|---|---|
| Add a route to an existing resource | Its router in `server/routes/`; see [Adding a route](#adding-a-route) |
| Add a router | `createApp` in `@file server/app.ts`, after `requireSession` and before the catch-all, `rejectUnknownPath` |
| Answer a client error | Throw `HttpError(status, message)`, `@file server/lib/httpError.ts` |
| See how a thrown error becomes a response | `jsonErrorHandler` in `@file server/middleware/errors.ts` |
| Log something in a request | `res.locals.log`; see [Logging](#logging) |
| Add or validate an environment variable | A `parse…` function in `@file server/lib/config.ts`, read in `@file server/index.ts` |
| Bring old databases up to date | `@file server/lib/migrations.ts`, [migrations](modules/migrations.md) |

## Startup

`@file server/index.ts` does this in order:

1. Checks `DB_PATH` and `UPLOADS_DIR`, then parses the optional settings. A
   bad value prints one line to stderr and exits 2.
2. Opens the database, which creates missing tables and runs the migrations.
3. Closes the open agent runs whose server is gone. A run owned by another
   live server stays open: see [ad-inbox](../ad-inbox/README.md#gotchas).
4. Builds the app with `createApp`, passing the database, the logger and the
   function that spawns runner commands.
5. Listens once per `LISTEN_HOSTS` address, or once on all interfaces. If any
   address fails to bind, the process exits 2.

| Variable | Unset means |
|---|---|
| `DB_PATH`, `UPLOADS_DIR` | Exit 2 |
| `PORT` | 3001. A set value is a whole number from 0 to 65535; 0 picks a free port |
| `LISTEN_HOSTS` | All interfaces |
| `PAGE_SIZE` | 7 (`DEFAULT_PAGE_SIZE`) |
| `LOG_LEVEL` | `info` |
| `TLS_CERT`, `TLS_KEY` | HTTP. Set together they give HTTPS and `Secure` cookies |
| `AGENT_RUNNER_ROOT` | The repo root. For tests only |

An empty value counts as unset for `PORT`, `LISTEN_HOSTS` and the two TLS
variables. `npm run dev:server` uses that to turn TLS off.

## A request, in mount order

The order in `createApp` is the security model:

| # | Mounted | Effect |
|---|---|---|
| 1 | `requestLogging` | A request ID, a logger that carries it, one line at the end |
| 2 | `express.json()` | Parses JSON; malformed JSON is a 400, a body over 1 MB a 413 |
| 3 | `requireParsableBody` | 415 for a `Content-Type` other than JSON or multipart |
| 4 | Auth router | `/login`, `/logout`, `/me`: the only routes that need no session |
| 5 | `requireSession` | 401 without a valid session; sets `req.userId` |
| 6 | Config, applications, attachments, questions, ads | Any logged-in user, own rows only |
| 7 | `requireAgentAccess` on `/api/agent`, then the runs router | 403 without agent access. Mounted only when `createApp` gets a `runner` |
| 8 | `requireAdmin` on `/api/users`, then the users router | 403 for anyone but an admin |
| 9 | `rejectUnknownPath` on `/api` | 404 `not found` for a path or method no router answered |
| 10 | Static files, then `index.html` for any other GET | Only when `createApp` gets a `staticDir`. Nothing under `/api` gets this far |
| 11 | `jsonErrorHandler` | Turns anything thrown into a response |

**An unknown path isn't always a 404.** The access checks run first: without a
session it is a 401, and under `/api/users` or `/api/agent` a 403 for someone
without that access.

**The JSON limit** is `JSON_BODY_LIMIT` in `server/app.ts`: 1,048,576 bytes of the
whole body, so JSON escapes and letters such as ä cost more than one each. It
bounds the text of an edited attachment and of an ad. Parsing comes before the
auth router, so the same limit holds for login and for requests without a
session. Multipart uploads have their own limit of 10 MB.

`GET /api/config` returns only `pageSize`, which the client pages its
application list by.

### Adding a route

1. Add a handler to the resource's router and take input through a validator
   that throws `HttpError(400, …)`.
2. Filter every query on `req.userId`. Answer 404, not 403, for someone
   else's row.
3. Throw for every failure. Express 5 passes thrown errors and rejected
   promises on to `jsonErrorHandler`, so handlers need no `try`.
4. Add the call to `src/lib/api.ts` if the UI needs it. The other two clients
   are `mcp/` and `agent/runner/lib/jobApp.ts`.

## Errors

A failure answers `{"error", "requestId"}`, with the ID also in the
`X-Request-Id` header.

| Thrown | Response |
|---|---|
| An error with a 4xx `status` (`HttpError`, or Express's own) | That status and the error's own message |
| `MulterError`, for example a file over the limit | 400 and its message |
| Anything else | 500 `internal server error`; the real message is only logged |

If the response has already started, the handler cuts the connection, so the
client sees a failed transfer rather than a short file.

## Logging

`createLogger` writes one JSON object per line to stdout. `index.ts` builds the
only instance, and `child` adds fields to it. Tests get a silent logger unless
they pass one.

- `requestLogging` ignores an incoming request ID and makes its own.
- It writes `request finished` when the connection closes, so an aborted
  request gets a line too. The path is logged without its query.
- Failures are logged once, by `jsonErrorHandler`: a 4xx at `info`, a 5xx at
  `error` with the stack and cause chain.
- Malformed JSON is logged as a fixed text, because the parser's message can
  quote the body, which may hold a password.

What may be logged is in `CLAUDE.md`, "Conventions".

## Gotchas

This was confirmed by running it on 2026-12-22.

- **The server can't start on a database from before user accounts.** The
  routers prepare queries on `applications.user_id` as they are built. Run
  `npm run seed` first: see
  [accounts](../accounts/README.md#the-first-user).

## Tests

`server/lib/config.test.ts`, `logger.test.ts` and `migrations.test.ts`;
`server/middleware/errors.test.ts` and `requestLogging.test.ts`;
`server/routes/config.test.ts`. `server/app.test.ts` covers the static files and
unknown paths. `server/index.test.ts` starts the real server as a process and
checks its settings, listening addresses and exits.

## Modules

- [migrations](modules/migrations.md) — the order they run in, and the table
  rebuilds

## Related

- [data-model](../../data-model.md) — tables and row types
- [accounts](../accounts/README.md) — the three access checks
- [web-core](../web-core/README.md) — how the client reads an error
