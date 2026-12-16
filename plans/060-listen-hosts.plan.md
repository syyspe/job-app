---
brief: brief/060-listen-hosts.md
branch: 060-listen-hosts
date: 2026-12-16
---

# Listen on chosen addresses only — Plan

## Context

The API calls `listen(port)` with no host, so it binds every interface,
including the Docker bridges. It only needs localhost and the LAN address.
The fix: a `LISTEN_HOSTS` env var, with one server per listed address, all
serving the same `app`. Left unset, the server behaves exactly as it does today.

Answer to the brief's open question: each server gets an `'error'` listener
that prints one stderr line and calls `process.exit(2)`. Exiting the process
closes any servers that already bound, so the failure of one address doesn't
need any coordination with the others. A server emits `'error'` only from
`listen`, so the listener can't fire on anything else.

## Affected files

- `server/lib/config.ts`: new `parseListenHosts(raw: string | undefined): string[] | undefined`.
  Unset or empty returns `undefined`, meaning all interfaces (an empty value
  counts as unset, matching `parseTls`). Otherwise it splits on `,` and trims
  each entry. An empty entry (`"127.0.0.1,,x"`) throws
  `LISTEN_HOSTS must be a comma-separated list of addresses (got "<raw>")`.
  Entries aren't checked as IPs: a bad one fails at bind and goes down the
  same exit-2 path.
- `server/index.ts`:
  - `const hosts = readOrExit(() => parseListenHosts(process.env.LISTEN_HOSTS))`.
  - One small `listenOn(host: string | undefined)` function. It builds the
    server through a `createServer()` helper beside it:
    `https.createServer(tls, app)` (still under `readOrExit`) when TLS is on,
    `http.createServer(app)` otherwise. This replaces `app.listen`, which
    does the same thing internally.
  - The function attaches the `'error'` handler, which prints
    `could not listen on <host ?? "all interfaces">:<port> (<code>)` to stderr
    and exits 2. Then it calls `server.listen(port, host, onListening)`.
  - `for (const host of hosts ?? [undefined]) listenOn(host)`.
  - The `api listening` line gains `host` (from `server.address()`, so it
    names what was actually bound, e.g. `::` when unset) and logs the
    *actual* `port`. One line per server.
- `server/lib/config.test.ts`: unit tests for `parseListenHosts`.
- `server/index.test.ts`: spawn tests for listening and bind failure.
- `.env.example`: a commented `# LISTEN_HOSTS=127.0.0.1,192.168.100.9` with a
  one-line explanation (unset = all interfaces).
- `README.md`: in "Running the server", "Five more are optional" becomes six,
  plus a `LISTEN_HOSTS` bullet. `docs/architecture.md` line ~109 gets a
  clause if it describes how the server listens.

## Work order

1. `parseListenHosts` in `server/lib/config.ts`. Test: `config.test.ts`
   checks that unset and `""` give `undefined`, that `" 127.0.0.1 , 192.168.100.9"`
   gives the two trimmed addresses, and that `"127.0.0.1,,::1"` throws the message.
2. `server/index.ts` listens per host, with the exit-2 handler and the `host`
   in the log line. Tests in `index.test.ts`, all with `PORT=0` to spare WSL's
   scarce ports and a temp `DB_PATH`/`UPLOADS_DIR`:
   - `LISTEN_HOSTS=127.0.0.1,127.0.0.2` (both on Linux loopback): spawn,
     read stdout until two `api listening` lines arrive, check that their
     `host` fields are `127.0.0.1` and `127.0.0.2`, then kill the child.
   - `LISTEN_HOSTS=192.0.2.1` (TEST-NET-1, never local): exits 2, stderr
     contains `could not listen on 192.0.2.1`, no `    at `.
   - `LISTEN_HOSTS=127.0.0.1,192.0.2.1`: still exits 2 after the first
     address has bound (this is the brief's open question).
   - The invalid `LISTEN_HOSTS` value (`"a,,b"`) exits 2 with the parse message.
3. Docs: `.env.example`, `README.md`, `docs/architecture.md` if it's touched.
   Test: none, no behaviour change.

Each step that names a test is built red, green, refactor: the test is
committed failing before its code (`.claude/skills/sdlc/stages/3-build.md`).

## Tests

- New: `parseListenHosts` cases (step 1); the four `index.test.ts` spawn
  cases (step 2).
- Failure cases:
  - A malformed list (an empty entry) → one stderr line, exit 2.
  - An address that can't be bound (`EADDRNOTAVAIL`, `EADDRINUSE`, `ENOTFOUND`
    for a bad name) → `could not listen on <host>:<port> (<code>)`, exit 2,
    including when another address has already bound.
  - With `LISTEN_HOSTS` unset, a port collision now takes the same one-line
    exit-2 path instead of an uncaught stack.
- TLS (brief point 5): the http and https paths share `listenOn`, and only the
  `createServer` call differs. It is checked by hand: `npm start` with the real
  `.env` (TLS on) and `LISTEN_HOSTS=127.0.0.1,192.168.100.9`. Log shows two
  `api listening` lines, `ss -ltnp | grep 3001` shows exactly those two
  addresses, and `curl -k https://127.0.0.1:3001/api/login` answers.
- Verification command: `npm test -- --maxWorkers=2`, `npm run lint`,
  `npm run build`. Also `npm run test:e2e` (LISTEN_HOSTS unset, unchanged
  behaviour), after checking ports 5173/3001 are free.

---

**Next stage:** run `/sdlc`.
