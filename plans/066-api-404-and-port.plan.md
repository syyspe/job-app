---
brief: brief/066-api-404-and-port.md
branch: 066-api-404-and-port
date: 2026-12-23
---

# JSON 404 for unknown API paths, and a checked PORT — Plan

## Affected files

- `server/app.ts` — a catch-all for `/api` after the users router, and a
  simpler condition in the `index.html` fallback. Both are described below.
- `server/lib/config.ts` — a new `parsePort`, described below.
- `server/index.ts` — reads `PORT` with `readOrExit(() =>
  parsePort(process.env.PORT))`, next to the other settings and so before
  `openDatabase`. The present `const port = ...` line goes.
- `server/app.test.ts` — the tests of step 1.
- `server/lib/config.test.ts` — the tests of `parsePort`.
- `server/index.test.ts` — an invalid `PORT` exits 2.
- `README.md` — the `PORT` entry under "Running the server" says that an empty
  value counts as unset, and that anything that isn't a whole number from 0 to
  65535 fails at startup.

### The catch-all

```ts
function rejectUnknownPath(): never {
  throw new HttpError(404, 'not found')
}
```

It is a function at module level in `app.ts`, because `createApp` is 38 lines
long and the limit is 40. `createApp` gets one line,
`app.use('/api', rejectUnknownPath)`, straight after
`app.use('/api', createUsersRouter(db, uploadsDir))` and before
`if (staticDir)`:

- After `requireSession`, so that a request without a session is still a 401.
- After every router, including the agent runs, so that no route is shadowed.
- Outside `if (staticDir)`, so that it works with and without a built client.

`jsonErrorHandler` turns the error into the response; it doesn't change.

No request under `/api` reaches the `index.html` fallback any more, so its
condition becomes `if (req.method !== 'GET')`, without the
`req.path.startsWith('/api')` part.

### `parsePort`

```ts
// An empty value counts as unset, as with parseTls. 0 picks a free port.
export function parsePort(raw: string | undefined): number {
  if (!raw) return 3001
  const port = Number(raw)
  if (!/^\d+$/.test(raw) || port > 65535) {
    throw new Error(`PORT must be a whole number from 0 to 65535 (got "${raw}")`)
  }
  return port
}
```

## Work order

1. Answer unknown API paths with a JSON 404: add `rejectUnknownPath` and
   simplify the fallback's condition — test: `app.test.ts` "%s on an unknown
   /api path is a JSON 404" and "an unknown /api path is a JSON 404 without a
   built client too", "a client route that only begins with /api serves the
   app"; and, passing before the change too, "an unknown /api path without a
   session is a JSON 401"
2. Check `PORT` at startup: add `parsePort`, read it in `server/index.ts`, and
   update the README's `PORT` entry — test: `config.test.ts` "PORT %o means
   3001", "PORT %o is the port %i" and "PORT %o is rejected"; `index.test.ts`
   "an invalid PORT exits 2 with one line, before the database is opened"

Neither step changes what the UI shows or does, so neither names an e2e test.

## Assumptions

- The 404's message is `not found` — the routes already use it for a missing
  row.
- A known path with a method it doesn't have also becomes a JSON 404. It falls
  through to the same HTML page today, and the brief leaves only the 405 out
  of scope.
- A path under `/api/users` or `/api/agent` is still a 403 for someone without
  that access, whether or not the path exists — those checks run before the
  catch-all, and the mount order is the security model.
- A client route such as `/apiary` now serves the app. Today the fallback
  skips anything that begins with the letters `/api`, so it gets an HTML 404.
  Brief item 3 asks for every route outside `/api`, and dropping the condition
  is simpler than correcting it.
- `PORT` accepts digits only. `Number()` alone would take a space as 0, which
  is a random free port, and `0x10` or `1e3` as numbers.
- An empty `PAGE_SIZE` stays an error — the brief changes only `PORT`.

## Tests

- New, in `app.test.ts`:
  - "%s on an unknown /api path is a JSON 404": a `test.each` over GET, POST,
    PUT, PATCH, DELETE and OPTIONS with a session, on the app with a
    `staticDir`. Each is a 404 whose body equals `{ error: 'not found',
    requestId }`, the `requestId` being the `X-Request-Id` header. It replaces
    "does not swallow an unmatched /api route into the SPA fallback". HEAD
    has no body to check; the Proof section shows it.
  - "an unknown /api path is a JSON 404 without a built client too": the same
    check with GET, on an app made without `staticDir`. The test closes the
    server from `beforeEach` and starts its own, as `agentRuns.test.ts` does in
    "an app without a runner has no run routes".
  - "a client route that only begins with /api serves the app": GET `/apiary`
    is a 200 with the index page.
  - "an unknown /api path without a session is a JSON 401": `error` is
    `unauthorized`, with a `requestId`.
- New, in `config.test.ts`:
  - "PORT %o means 3001": `undefined` and `''`.
  - "PORT %o is the port %i": `'0'`, `'8080'` and `'65535'`.
  - "PORT %o is rejected": `'abc'`, `'-1'`, `'80.5'`, `'65536'`, `' '` and
    `'0x10'`, each with the whole message.
- New, in `index.test.ts`: "an invalid PORT exits 2 with one line, before the
  database is opened" runs with `PORT: 'abc'`. The status is 2, stderr is
  exactly the message and a newline, and `app.db` doesn't exist.
- Updated: none beyond the replaced test. "falls back to index.html for an
  unknown non-api route" stays as it is and covers the rest of brief item 3.
- Failure cases:
  - An unknown `/api` path with a session: 404 `{error, requestId}`, logged
    once at `info` by `jsonErrorHandler`. Without a session: 401.
  - A bad `PORT`: one stderr line and exit 2.
- Verification command: `npm test -- --maxWorkers=2`, `npm run lint`,
  `npm run build`, and `npx playwright test`

## Docs

- Update: `docs/subsystems/api-core/README.md` — the gotchas "An unknown
  `/api` path answers with HTML" and "`PORT` isn't validated" go. The
  mount-order table gains a row for the catch-all between the users router and
  the static files, and "Add a router" says it goes before the catch-all. The
  sentence on empty values counting as unset adds `PORT`.
- Update: `docs/baseline-bugs.md` — the state of stream 066, and the gotchas
  of bugs 4 and 5.

## Proof

1. `node --input-type=module -e 'import { mkdtempSync, writeFileSync } from "node:fs"; import { openDatabase } from "./server/db/index.ts"; import { createApp } from "./server/app.ts"; import { createUser } from "./server/lib/seed.ts"; const dir = mkdtempSync((process.env.TMPDIR ?? "/tmp") + "/proof-"); writeFileSync(dir + "/index.html", "<html>the app</html>"); const db = openDatabase(dir + "/app.db"); createUser(db, "u", "p"); for (const staticDir of [undefined, dir]) { const server = createApp(db, dir + "/uploads", { staticDir }).listen(0, "127.0.0.1"); await new Promise((resolve) => server.once("listening", resolve)); const base = "http://127.0.0.1:" + server.address().port; const login = await fetch(base + "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "u", password: "p" }) }); const Cookie = login.headers.get("set-cookie").split(";")[0]; console.log(staticDir ? "with a built client:" : "without a built client:"); for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) { const res = await fetch(base + "/api/does-not-exist", { method, headers: { Cookie } }); console.log(" ", method, res.status, res.headers.get("content-type"), await res.text()); } server.close(); server.closeAllConnections(); }'`
   — with and without a built client, every method answers 404 with JSON
   holding `error` and `requestId`; HEAD has the JSON type and no body
2. `node --input-type=module -e 'import { openDatabase } from "./server/db/index.ts"; import { createApp } from "./server/app.ts"; const server = createApp(openDatabase(":memory:"), process.env.TMPDIR ?? "/tmp").listen(0, "127.0.0.1", async () => { for (const method of ["GET", "POST", "DELETE"]) { const res = await fetch("http://127.0.0.1:" + server.address().port + "/api/does-not-exist", { method }); console.log(method, res.status, res.headers.get("content-type"), await res.text()); } server.close(); server.closeAllConnections(); });'`
   — every method answers 401 with JSON holding `error` and `requestId`
3. `node --input-type=module -e 'import { mkdtempSync, writeFileSync } from "node:fs"; import { openDatabase } from "./server/db/index.ts"; import { createApp } from "./server/app.ts"; const staticDir = mkdtempSync((process.env.TMPDIR ?? "/tmp") + "/proof-"); writeFileSync(staticDir + "/index.html", "<html>the app</html>"); const server = createApp(openDatabase(":memory:"), staticDir, { staticDir }).listen(0, "127.0.0.1", async () => { for (const path of ["/", "/some/deep/route", "/apiary"]) { const res = await fetch("http://127.0.0.1:" + server.address().port + path); console.log(path, res.status, res.headers.get("content-type"), await res.text()); } server.close(); server.closeAllConnections(); });'`
   — each path answers 200 with the app's page, also `/apiary`, which only
   begins with the same letters as `/api`
4. `dir=$(mktemp -d); for port in abc 65536 -1 80.5; do PORT=$port DB_PATH=$dir/app.db UPLOADS_DIR=$dir/uploads LISTEN_HOSTS=127.0.0.1 timeout 10 node server/index.ts; echo "exit $?"; done; echo "files created: $(ls "$dir" | wc -l)"`
   — each value gives one line naming `PORT` and then exit 2, and no file was
   created, so the database was never opened
5. `node --input-type=module -e 'import { parsePort } from "./server/lib/config.ts"; console.log("unset:", parsePort(undefined), "empty:", parsePort(""), "0:", parsePort("0"));'; dir=$(mktemp -d); PORT=0 DB_PATH=$dir/app.db UPLOADS_DIR=$dir/uploads LISTEN_HOSTS=127.0.0.1 timeout 3 node server/index.ts; echo "exit $?"`
   — unset and empty are 3001 and 0 stays 0; then the real server, started with
   `PORT=0`, logs `api listening` with a free port. Exit 124 is `timeout`
   stopping it after 3 seconds

---

**Next stage:** run `/sdlc`.
