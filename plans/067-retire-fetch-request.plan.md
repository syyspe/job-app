---
brief: brief/067-retire-fetch-request.md
branch: 067-retire-fetch-request
date: 2026-12-23
---

# Remove the unused fetch request — Plan

## Affected files

Runner:

- `agent/runner/lib/fetchRun.ts` — `wanted` becomes `fetch === 'automatic' &&
  ad.prescreen?.verdict === 'promising'`; its comment about the click goes
- `agent/runner/lib/handoverExpiry.ts` — `handoverExpired` loses its
  `fetchRequestedAt` line, `Waiting` picks only `firstSeenAt` and `deadline`,
  and the comment keeps only its first sentence
- `agent/runner/lib/jobApp.ts` — `fetchRequestedAt` leaves `adSummaryShape`
- `agent/runner/lib/runnerConfig.ts` — only the comment on `fetch`:
  `"automatic"` fetches what the pre-screen calls promising, `"requested"`
  fetches nothing. The enum and its default stay
- `agent/runner/lib/sources/duunitori.ts` — only the opening comment, which
  still says that the user clicks Fetch
- `agent/runner/lib/fetchRun.test.ts` — see Tests
- `agent/runner/lib/handoverExpiry.test.ts` — see Tests
- `agent/runner/lib/jobApp.test.ts` — see Tests
- `agent/runner/lib/dailyRun.test.ts` — see Tests
- `agent/test/dailyRunFixture.ts` — the `fetching` source uses `"automatic"`,
  and the comment on `fetchingSource` stops saying "on request"
- `agent/test/fakeJobAppAds.ts` — `fetchRequestedAt` leaves `FakeAd` and
  `fakeAd`

Server:

- `server/routes/ads.ts` — `fetchRequestHandler`, its route and the
  `requestFetch` import go
- `server/lib/ads.ts` — `requestFetch` goes, and `requireWaiting`, which only
  it uses
- `server/models/ad.ts` — `fetch_requested_at` leaves `AdRow`, and
  `fetchRequestedAt` leaves `toAdSummary`
- `server/types.ts` — `fetchRequestedAt` leaves `AdSummary`
- `server/db/index.ts` — the column stays; an SQL comment beside it says that
  nothing reads or writes it since 067
- `server/routes/ads.fetch.test.ts` — see Tests

Client, types and test data only:

- `src/types.ts` — `fetchRequestedAt` leaves `AdSummary`
- `src/lib/adStates.test.ts` — the field leaves the test ad
- `src/components/AdRow.test.tsx` — the same
- `src/components/AdList.test.tsx` — the same
- `src/components/AdsView.test.tsx` — the same

End-to-end, found in the build:

- `e2e/layout.spec.ts` — measures the list's first row instead of its own, see
  Assumptions

Documentation written in the build:

- `README.md` — three places, below

`server/lib/migrations.ts` and its test don't change: the column is still
added to a legacy database.

### README

- "Alert sources", on `fetch`: `"automatic"` (the default) fetches every ad the
  pre-screen calls promising, `"requested"` fetches no ads, so hand them over
  through MCP's `handover_ad`. The advice to set Duunitori to `"automatic"`,
  and that `"requested"` is the rollback, stay. Keep the words "`fetch` is read
  for every" on one line.
- "Daily run", on hand-over expiry: the sentence "An ad with a Fetch request
  waits until its deadline instead" goes. Keep the words "An ad waiting for
  hand-over" on one line.
- "Daily run", under Command: "and any with a Fetch request" goes. Keep the
  words "fetches the promising ones" on one line.

## Work order

The runner goes first: its schema requires `fetchRequestedAt`, so the server
can't stop sending the field before the runner stops asking for it.

1. Fetch only what the pre-screen likes: change `wanted`, the comments in
   `runnerConfig.ts` and `duunitori.ts`, the daily-run fixture, and the README's
   first and third places — test: `fetchRun.test.ts` "requested mode fetches no
   ads" and "automatic mode fetches the promising ads, oldest first, and no
   others"
2. Give every hand-over the same wait: change `handoverExpired`, its type and
   comment, and the README's second place — test: `handoverExpiry.test.ts` "a
   deadline after the wait does not extend it"
3. Drop the field from the runner: remove `fetchRequestedAt` from `jobApp.ts`,
   the fake job-app and the runner's tests, where nothing reads it any more —
   test: none: no behaviour change
4. Remove the endpoint and the API field: the server files, with the client's
   copy of the type and its test data — test: `ads.fetch.test.ts` "the old
   fetch-request path is a 404" and "an ad's answers carry no fetchRequestedAt"

No step changes what the UI shows or does, so none names an e2e test.

## Assumptions

- `"requested"` fetches nothing from an automatic source either — the brief says
  that it fetches no ads. That is already so today, as only hand-over ads could
  be marked; those ads stay in `new`.
- `fetch_requested_at` leaves the `AdRow` type although the column stays —
  nothing reads it, and a field in the type would suggest that something does.
  The comment in the schema explains the column.
- The marks already stored are left alone — the brief keeps the column, and it
  found no waiting ad with a mark.
- The daily-run fixture's hand-over source moves to `"automatic"` — under
  `"requested"` it could no longer fetch, and `"automatic"` is how Duunitori
  runs.
- The history in `docs/ad-inbox-review.md`, and the account of the 046 decision
  in `docs/job-search-agent.md` section 10, stay — they record what was decided
  then. Only statements about what the code does now change.
- `e2e/layout.spec.ts` failed once in the build, for a reason older than this
  stream: other specs added three newer applications, which pushed its row to
  the second page. It now measures whichever row is first, as it only checks
  where the list sits.

## Parallel streams

- `066-api-404-and-port` — it also changes `README.md` (the `PORT` entry) and
  `docs/baseline-bugs.md` (its own row and bugs); different sections, and
  either can merge first, as the brief says. Its catch-all gives the old path's
  404 a JSON body, so the test here checks the status only.

## Tests

- New, in `fetchRun.test.ts`:
  - "requested mode fetches no ads" replaces "requested mode fetches only the
    clicked ads, oldest first". A promising hand-over ad in `awaiting_handover`
    and a promising automatic one in `new`, each from its own source under
    `"requested"`: nothing is fetched, every count is 0 and neither ad moves.
    The hand-over ad carries a mark until step 3, which makes the test fail
    before step 1.
  - "automatic mode fetches the promising ads, oldest first, and no others"
    replaces "automatic mode adds the promising ones, never the not-promising
    ones". Two promising ads, a not-promising one that carries a mark until
    step 3, and an unscreened one.
- New, in `handoverExpiry.test.ts`: "a deadline after the wait does not extend
  it" replaces "a requested ad outlives the wait until its deadline has passed".
  First seen on 2026-11-10 at 22:30 UTC with the deadline 2026-11-30, the ad is
  kept at 22:29:59 on 2026-11-17 and expired at 22:30. It carries a mark until
  step 3.
- New, in `ads.fetch.test.ts`, in place of the `fetch request` block:
  - "the old fetch-request path is a 404": a POST with a session for the user's
    own waiting hand-over ad. Status only.
  - "an ad's answers carry no fetchRequestedAt": neither the answer to
    `POST /ads`, nor `GET /ads/:id`, nor an entry of `GET /ads` has the property.
- Updated in step 1:
  - `fetchRun.test.ts`: the other tests that used `clicked` ads under
    `"requested"` use promising ads under `"automatic"`, so that they still
    reach the code they test. These are the ones on other sources and states,
    the day's end, gone and failed pages, a text too large, and the skipped
    connectors.
  - `dailyRun.test.ts`: "a waiting hand-over is pre-screened, then fetched on
    request, then evaluated" becomes "a waiting hand-over is pre-screened,
    fetched because it is promising, then evaluated", without the mark. "a
    pre-screen alone makes the summary worth sending" drops `source:
    'fetching'`, so that its ad has no connector and stays unfetched.
- Updated in step 2: "a requested ad without a deadline keeps the normal wait"
  goes from `handoverExpiry.test.ts`; its first test already covers that.
- Updated in step 3: `clicked` and every other mark leave the runner's tests.
  `jobApp.test.ts` "lists every ad and stores a pre-screen" compares ids and
  states instead of ids and marks.
- Updated in step 4: `ads.fetch.test.ts` "dismissing keeps the title, company,
  reason and click" becomes "dismissing keeps the title, company and reason".
  The `fetch request` block also holds a copy of "stores the verdict on a new
  automatic ad"; it goes with the block, and the one under `pre-screen` stays.
- Unchanged: `runnerConfig.test.ts` "fetch is read" already shows that
  `"requested"` is accepted.
- Verification command: `npm test -- --maxWorkers=2`, `npm run lint`,
  `npm run build`, and `npx playwright test`

## Docs

- Update: `docs/job-search-agent.md`
  - The overview diagram: "promising or clicked ads".
  - The config section on `fetch`: `"requested"` fetches nothing. It also says
    that `"requested"` is the default and that `fetch` is read only for a
    hand-over connector; the code's default is `"automatic"`, and it is read for
    every source with a `fetchAd`.
  - Section 4: the `fetch_requested_at` row (the column is unused since 067),
    the paragraph on expiry, and the `fetch-request` route's row.
  - The connector rules ("also on the user's Fetch click") and step 6 of the
    daily run ("its clicked hand-over ads").
  - Section 10: "What the runner does" on the Fetch click, and "Rollback",
    where "only requested ads are fetched" becomes no ads. A note at the
    decision says that the per-ad click was retired by 059 and 067.
- Update: `docs/subsystems/ad-inbox/README.md` — the `fetch-request` route's row
  goes.
- Update: `docs/subsystems/ad-inbox/modules/ad-states.md` — the gotcha on a
  retried hand-over ad: only the pre-screen verdict matters.
- Update: `docs/subsystems/runner/README.md` — step 2 of the daily run: the
  sentence on a stored fetch request goes.
- Update: `docs/subsystems/ad-sources/README.md` — step 6 of "From an email to a
  ready ad", and the gotcha on `fetch: "requested"`: it fetches nothing, so an
  automatic source's ads stay in `new`, and hand-over ads wait for
  `handover_ad` or expire.
- Update: `docs/subsystems/api-core/modules/migrations.md` — the
  `migrateAdFetch` row: `fetch_requested_at` is unused since 067.
- Update: `docs/baseline-bugs.md` — the state of stream 067, and bug 8.

## Proof

1. `node --input-type=module -e 'import { mkdtempSync } from "node:fs"; import { openDatabase } from "./server/db/index.ts"; import { createApp } from "./server/app.ts"; import { createUser } from "./server/lib/seed.ts"; const dir = mkdtempSync((process.env.TMPDIR ?? "/tmp") + "/proof-"); const db = openDatabase(dir + "/app.db"); createUser(db, "u", "p"); const server = createApp(db, dir).listen(0, "127.0.0.1", async () => { const base = "http://127.0.0.1:" + server.address().port + "/api"; let Cookie = ""; const send = (path, body) => fetch(base + path, { method: "POST", headers: { Cookie, "Content-Type": "application/json" }, body: JSON.stringify(body) }); Cookie = (await send("/login", { username: "u", password: "p" })).headers.get("set-cookie").split(";")[0]; const ad = await (await send("/ads", { source: "s", sourceMode: "handover", url: "https://jobs.example/1", title: "Tester" })).json(); await send("/ads/" + ad.id + "/transition", { to: "awaiting_handover" }); console.log("POST fetch-request:", (await send("/ads/" + ad.id + "/fetch-request")).status); console.log("the ad:", await (await fetch(base + "/ads/" + ad.id, { headers: { Cookie } })).json()); server.close(); server.closeAllConnections(); });'`
   — the POST to the old path answers 404, and the ad, still
   `awaiting_handover`, has no `fetchRequestedAt`
2. `node --input-type=module -e 'import { mkdtempSync } from "node:fs"; import { openDatabase } from "./server/db/index.ts"; import { createApp } from "./server/app.ts"; import { createUser } from "./server/lib/seed.ts"; import { createJobAppClient } from "./agent/runner/lib/jobApp.ts"; import { runFetch } from "./agent/runner/lib/fetchRun.ts"; import { createRunnerState } from "./agent/runner/lib/state.ts"; const setting = process.argv[1]; const dir = mkdtempSync((process.env.TMPDIR ?? "/tmp") + "/proof-"); const db = openDatabase(dir + "/app.db"); createUser(db, "u", "p"); const server = createApp(db, dir).listen(0, "127.0.0.1", async () => { const jobApp = createJobAppClient({ baseUrl: "http://127.0.0.1:" + server.address().port, username: "u", password: "p", envPath: "env" }); for (const mode of ["automatic", "handover"]) for (const verdict of ["promising", "not_promising"]) { const { ad } = await jobApp.ingestAd({ source: mode, sourceMode: mode, externalId: verdict, url: "https://jobs.example/" + mode + "/" + verdict, title: mode + " " + verdict }); if (mode === "handover") await jobApp.transitionAd(ad.id, { to: "awaiting_handover" }); await jobApp.setPrescreen(ad.id, { verdict, reason: "Why." }); } db.exec("UPDATE ads SET fetch_requested_at = first_seen_at"); const connectors = ["automatic", "handover"].map((id) => ({ id, mode: id, matches: () => false, parseAlert: () => [], fetchAd: async ({ title }) => (console.log("fetched:", title), { kind: "ok", text: "Text of " + title }) })); const source = { enabled: true, fetch: setting }; const report = await runFetch({ jobApp, connectors, sources: { automatic: source, handover: source }, state: createRunnerState(dir), today: "2026-12-23", httpFor: () => ({ dayEnded: false }) }); console.log("fetch:", setting, report); for (const ad of await jobApp.listAllAds()) console.log(" ", ad.title, "is", ad.state); server.close(); server.closeAllConnections(); });' automatic`
   — the runner's fetch step against the real API, with every ad marked in the
   database: only the two promising ads are fetched and become `ready`. The
   not-promising ones stay, though they are marked too
3. `node --input-type=module -e 'import { mkdtempSync } from "node:fs"; import { openDatabase } from "./server/db/index.ts"; import { createApp } from "./server/app.ts"; import { createUser } from "./server/lib/seed.ts"; import { createJobAppClient } from "./agent/runner/lib/jobApp.ts"; import { runFetch } from "./agent/runner/lib/fetchRun.ts"; import { createRunnerState } from "./agent/runner/lib/state.ts"; const setting = process.argv[1]; const dir = mkdtempSync((process.env.TMPDIR ?? "/tmp") + "/proof-"); const db = openDatabase(dir + "/app.db"); createUser(db, "u", "p"); const server = createApp(db, dir).listen(0, "127.0.0.1", async () => { const jobApp = createJobAppClient({ baseUrl: "http://127.0.0.1:" + server.address().port, username: "u", password: "p", envPath: "env" }); for (const mode of ["automatic", "handover"]) for (const verdict of ["promising", "not_promising"]) { const { ad } = await jobApp.ingestAd({ source: mode, sourceMode: mode, externalId: verdict, url: "https://jobs.example/" + mode + "/" + verdict, title: mode + " " + verdict }); if (mode === "handover") await jobApp.transitionAd(ad.id, { to: "awaiting_handover" }); await jobApp.setPrescreen(ad.id, { verdict, reason: "Why." }); } db.exec("UPDATE ads SET fetch_requested_at = first_seen_at"); const connectors = ["automatic", "handover"].map((id) => ({ id, mode: id, matches: () => false, parseAlert: () => [], fetchAd: async ({ title }) => (console.log("fetched:", title), { kind: "ok", text: "Text of " + title }) })); const source = { enabled: true, fetch: setting }; const report = await runFetch({ jobApp, connectors, sources: { automatic: source, handover: source }, state: createRunnerState(dir), today: "2026-12-23", httpFor: () => ({ dayEnded: false }) }); console.log("fetch:", setting, report); for (const ad of await jobApp.listAllAds()) console.log(" ", ad.title, "is", ad.state); server.close(); server.closeAllConnections(); });' requested`
   — the same ads under `"requested"`: no `fetched:` line, every count is 0,
   and every ad stays where it was
4. `node --input-type=module -e 'import { handoverExpired } from "./agent/runner/lib/handoverExpiry.ts"; const ads = { "no deadline": "", "deadline 4 December": "2026-12-04", "deadline 30 December": "2026-12-30" }; for (const [name, deadline] of Object.entries(ads)) for (const day of [4, 5, 7, 8, 9]) { const ad = { firstSeenAt: "2026-12-01 08:00:00", deadline, fetchRequestedAt: "2026-12-02 08:00:00" }; console.log(name + ", seen 1 December, run on", day, "December at 20:00:", handoverExpired(ad, { waitDays: 7, now: new Date(2026, 11, day, 20) }) ? "dismissed" : "waits"); }'`
   — each ad carries an old mark, which changes nothing. Without a deadline or
   with one on 30 December, the ad is dismissed from 8 December on, 7 days
   after it was first seen; with the deadline 4 December, from 5 December on
5. `grep -n -A8 -e '. is read for every' -e 'An ad waiting for hand-over' -e 'fetches the promising ones' README.md`
   — the README's three passages: `"requested"` fetches no ads, expiry has no
   exception, and the daily run fetches the promising ads only. The pages in
   `docs/` are updated after this runs, so the PR's diff shows them

---

**Next stage:** run `/sdlc`.
