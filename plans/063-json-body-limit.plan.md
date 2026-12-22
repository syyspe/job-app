---
brief: brief/063-json-body-limit.md
branch: 063-json-body-limit
date: 2026-12-22
---

# Accept long ad and attachment texts — Plan

## Affected files

- `server/app.ts` — a constant `JSON_BODY_LIMIT = 1_048_576` with a comment
  giving the unit (bytes), passed as `express.json({ limit: JSON_BODY_LIMIT })`.
  The mount order doesn't change.
- `server/routes/ads.test.ts` — the 413 test sends more than 1 MB; new tests
  for a 500 kB ad text and for the exact limit.
- `server/routes/attachments.text.test.ts` — the 413 test sends more than
  1 MB; a new test for a 500 kB text.
- `server/routes/applications.test.ts` — the 413 test sends more than 1 MB,
  and checks `error` and `requestId` too. Nothing else in the file changes.
- `agent/runner/lib/jobApp.ts` — a new client method `storeAdText(id, text)`,
  described below. `transitionAd` stays as it is for every other move.
- `agent/runner/lib/fetchOutcome.ts` — `applyFetch` stores a fetched text
  through `storeAdText` and records a failed attempt when it is too large.
- `agent/runner/lib/jobApp.test.ts` — tests of `storeAdText`.
- `agent/runner/lib/fetchOutcome.test.ts` — a text that is too large.
- `agent/runner/lib/fetchRun.test.ts` — the step goes on to the next ad.
- `agent/test/fakeJobApp.ts` — a field `textTooLargeFor: number | null`,
  `null` by default, beside `transitionFailsFor`.
- `agent/test/fakeJobAppAds.ts` — `answerTransition` answers 413
  `{ error: 'request entity too large' }` when the ad's id is
  `textTooLargeFor` and the transition has a `body`. It does so before the
  transition is pushed to `fake.transitions`, because the real server refuses
  the request without reading it. A transition without a `body` works as usual.

### `storeAdText`

```ts
// The text of a fetched ad, and what its page names.
export interface AdText {
  body: string
  company?: string
  deadline?: string
}

// In JobAppClient. 'too_large' when the API refuses the text with a 413;
// the ad has not moved.
storeAdText: (id: number, text: AdText) => Promise<AdSummary | 'too_large'>
```

It sends `POST /api/ads/:id/transition` with `{ to: 'ready', ...text }` and
`allow: [413]`, the option `clearProfileSync` already uses for its 409. A 413
returns `'too_large'`. Anything else is handled as in `transitionAd`: a
response that is not ok throws the usual `CliError`, and one that doesn't
parse is `bad response`.

`createJobAppClient` is 37 lines long and the limit is 40, so the work goes in
a function `storeAdText(send, id, text)` at module level, and the client gets
one line that calls it. `receive` both sends and parses, so split its parsing
into a function that `receive` and `storeAdText` share.

### `applyFetch`

The two lines that record an attempt for `kind: 'failed'` move to a function
`recordAttempt(jobApp, ad, category)`, which returns `'failed'` or
`'retrying'`. `applyFetch` calls it there, and with the category `too_large`
when `storeAdText` returns `'too_large'`. `fetchRun.ts` needs no change: it
counts the outcome and takes the next ad.

## Work order

1. Raise the JSON body limit: set the 1 MB limit in `server/app.ts`. The three
   existing 413 tests move to a text of 1,048,576 characters, which makes the
   body larger than the limit; they pass before and after the change, so
   change them in the same commit as the new failing tests — test:
   `ads.test.ts` "a 500 kB ad text is stored" and "a body of exactly the limit
   is accepted, and one byte more is a 413", `attachments.text.test.ts` "a
   500 kB text saves"
2. Count an oversized ad as a failed attempt: add `storeAdText` and use it in
   `applyFetch`. The fake's `textTooLargeFor` goes in with the failing tests —
   test: `jobApp.test.ts` "a text the API refuses as too large is too_large,
   and the ad stays", `fetchOutcome.test.ts` "a text too large to store is a
   failed attempt" and "the third text too large to store is failed",
   `fetchRun.test.ts` "an ad too large to store counts an attempt, and the next
   one is fetched"

Neither step changes what the UI shows or does, so neither names an e2e test.

## Assumptions

- The attempt's category is `too_large` — `last_error` holds a fixed category
  matching `^[a-z0-9_]{1,40}$`, and the inbox and the summary email show it, so
  it should name the cause.
- An oversized ad is fetched again on the next runs, and fails on the third
  attempt — the brief says "counts as a failed attempt", and that is what one
  does in this project. Failing it at once, as for a page that is gone, would
  be a different rule.
- Only a 413 is handled this way. Any other refusal still ends the fetch
  step — the brief names only this case, and a 401 or 500 says something about
  job-app, not about the ad.
- The runner relies on the server's answer and doesn't measure the text — the
  limit then stays in one place, and `agent/` may not import from `server/`.
- `storeAdText` returns `'too_large'` instead of throwing a new error type —
  `agent/` has one error type, `CliError`, without a status, and
  `clearProfileSync` already returns an expected refusal as a value.
- "500 kB" is tested as 500,000 characters of ASCII. The limit counts the bytes
  of the whole JSON body, so escapes and letters such as ä take more than one.

## Parallel streams

- `062-save-conflicts` — no file on both lists: its plan puts its tests in a
  new file and leaves `applications.test.ts` alone. Both update
  `docs/subsystems/applications/README.md` and `docs/baseline-bugs.md`, in
  different entries; neither waits, and the later one to merge keeps both
  changes, as the brief says.
- `066-api-404-and-port` and `067-retire-fetch-request` — no plans yet. They
  change `server/app.ts` and the fetch step; sequence: both wait for this one.

`061-run-ownership` has merged since the brief was written, and so has
`064-local-times`. Neither changed a file listed above. They did change
`docs/subsystems/api-core/README.md` and `docs/baseline-bugs.md`, so merge
`origin/master` before the docs step.

## Tests

- New:
  - `ads.test.ts`: a new ad moved to `ready` with a text of 500,000 characters
    is a 200, and reading the ad gives the whole text back.
  - `ads.test.ts`: `{ to: 'ready', body }` padded so that the JSON is exactly
    1,048,576 bytes is a 200. For another new ad, one byte more is a 413.
  - `attachments.text.test.ts`: saving 500,000 characters is a 200, and the
    stored file holds the whole text.
  - `jobApp.test.ts`: with `textTooLargeFor` set, `storeAdText` returns
    `'too_large'` and the ad keeps its state.
  - `fetchOutcome.test.ts`: an `ok` result that is too large returns
    `retrying`, and the only transition is
    `{ id: 1, to: 'awaiting_handover', error: 'too_large' }`. With two attempts
    already counted it returns `failed`.
  - `fetchRun.test.ts`: two clicked ads, the older one too large. Both are
    fetched, the report has `retrying: 1` and `ready: 1`, the first ad has one
    attempt and the second is `ready`.
- Updated: the three 413 tests in `ads.test.ts`, `attachments.text.test.ts` and
  `applications.test.ts`. Each checks the status, `error` and `requestId`. In
  `jobApp.test.ts`, "a ready transition carries the body, company and deadline"
  calls `storeAdText`, which is now what sends one.
- Failure cases:
  - A JSON body over 1,048,576 bytes: 413 with `error` and `requestId`, through
    the existing `jsonErrorHandler`.
  - An ad text the API answers with a 413: a failed attempt with `too_large`;
    the step goes on.
  - Any other failure of `storeAdText`: a `CliError` naming the request, as now.
- Verification command: `npm test -- --maxWorkers=2`, `npm run lint`,
  `npm run build`, and `npx playwright test`

## Docs

- Update: `docs/subsystems/api-core/README.md` — the gotcha "JSON bodies stop at
  100 kB" goes. The mount-order table's `express.json()` row gives the 1 MB
  limit and its 413, and says that it holds before login too.
- Update: `docs/subsystems/applications/README.md` — the gotcha "Edited text
  over about 100 kB is refused" goes, or gives the new limit.
- Update: `docs/subsystems/ad-sources/README.md` — the table of what
  `applyFetch` does gains the text that is too large: the ad stays, and one
  attempt is counted with `too_large`.
- Update: `docs/baseline-bugs.md` — the state of stream 063, and bug 2's
  gotchas.

## Proof

1. `node --input-type=module -e 'import { mkdtempSync } from "node:fs"; import { openDatabase } from "./server/db/index.ts"; import { createApp } from "./server/app.ts"; import { createUser } from "./server/lib/seed.ts"; const dir = mkdtempSync((process.env.TMPDIR ?? "/tmp") + "/proof-"); const db = openDatabase(dir + "/app.db"); createUser(db, "u", "p"); const server = createApp(db, dir + "/uploads").listen(0, "127.0.0.1", async () => { const base = "http://127.0.0.1:" + server.address().port + "/api"; let cookie = ""; const send = (method, path, body) => fetch(base + path, { method, headers: { Cookie: cookie, ...(body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}) }, body: body instanceof FormData ? body : JSON.stringify(body) }); cookie = (await send("POST", "/login", { username: "u", password: "p" })).headers.get("set-cookie").split(";")[0]; const text = "x".repeat(500000); const ad = await (await send("POST", "/ads", { source: "s", sourceMode: "automatic", url: "https://jobs.example/1", title: "Tester" })).json(); const moved = await send("POST", "/ads/" + ad.id + "/transition", { to: "ready", body: text }); const stored = await (await send("GET", "/ads/" + ad.id)).json(); console.log("ad text:", moved.status, "stored characters:", stored.body?.length); const application = await (await send("POST", "/applications", { company: "Acme", role: "Tester", dateApplied: "2026-01-01", status: "draft" })).json(); const form = new FormData(); form.append("file", new Blob(["v1"], { type: "text/markdown" }), "CV.md"); const file = await (await send("POST", "/applications/" + application.id + "/attachments", form)).json(); const saved = await send("PUT", "/attachments/" + file.id + "/text", { text }); const copy = await saved.json(); console.log("attachment text:", saved.status, JSON.stringify(copy)); if (saved.ok) console.log("stored characters:", (await (await send("GET", "/attachments/" + copy.id)).text()).length); server.close(); server.closeAllConnections(); });'`
   — the ad text and the attachment text both answer 200, and 500000 characters
   are stored of each
2. `node --input-type=module -e 'import { openDatabase } from "./server/db/index.ts"; import { createApp } from "./server/app.ts"; const server = createApp(openDatabase(":memory:"), process.env.TMPDIR ?? "/tmp").listen(0, "127.0.0.1", async () => { const base = "http://127.0.0.1:" + server.address().port + "/api"; for (const path of ["/login", "/ads", "/applications"]) for (const bytes of [1048576, 1048577]) { const empty = JSON.stringify({ username: "" }).length; const res = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "x".repeat(bytes - empty) }) }); console.log(path, bytes, "bytes:", res.status, await res.text()); } server.close(); server.closeAllConnections(); });'`
   — on each path, 1048576 bytes get past the parser to a 401, as the script
   isn't logged in, and 1048577 bytes are a 413 with `error` and `requestId`
3. `node --input-type=module -e 'import { mkdtempSync } from "node:fs"; import { openDatabase } from "./server/db/index.ts"; import { createApp } from "./server/app.ts"; import { createUser } from "./server/lib/seed.ts"; import { createJobAppClient } from "./agent/runner/lib/jobApp.ts"; import { runFetch } from "./agent/runner/lib/fetchRun.ts"; import { createRunnerState } from "./agent/runner/lib/state.ts"; const dir = mkdtempSync((process.env.TMPDIR ?? "/tmp") + "/proof-"); const db = openDatabase(dir + "/app.db"); createUser(db, "u", "p"); const server = createApp(db, dir).listen(0, "127.0.0.1", async () => { const jobApp = createJobAppClient({ baseUrl: "http://127.0.0.1:" + server.address().port, username: "u", password: "p", envPath: "env" }); const texts = { 1: "x".repeat(2000000), 2: "A normal ad." }; for (const id of ["1", "2"]) { const { ad } = await jobApp.ingestAd({ source: "s", sourceMode: "automatic", externalId: id, url: "https://jobs.example/" + id, title: "Ad " + id }); await jobApp.setPrescreen(ad.id, { verdict: "promising", reason: "Fits." }); } const connector = { id: "s", mode: "automatic", matches: () => false, parseAlert: () => [], fetchAd: async ({ externalId }) => ({ kind: "ok", text: texts[externalId] }) }; try { for (const day of [1, 2, 3]) { const report = await runFetch({ jobApp, connectors: [connector], sources: { s: { enabled: true, fetch: "automatic" } }, state: createRunnerState(dir), today: "2026-12-2" + day, httpFor: () => ({ dayEnded: false }) }); console.log("run", day, JSON.stringify(report.s)); for (const ad of (await jobApp.listAllAds()).toReversed()) console.log("  ", ad.title, "is", ad.state, "attempts:", ad.attempts, "error:", ad.lastError); } } finally { server.close(); server.closeAllConnections(); } });'`
   — the runner's fetch step against the real API, with a text of 2 MB for
   Ad 1. In run 1, Ad 1 has one attempt with `too_large` and Ad 2 is `ready`;
   in run 3, Ad 1 is `failed`

---

**Next stage:** run `/sdlc`.
