---
brief: brief/064-local-times.md
branch: 064-local-times
date: 2026-12-22
---

# Show database times in local time — Plan

## Context

The API sends database times as `YYYY-MM-DD HH:MM:SS`, in UTC with no zone
marker. `src/lib/dates.ts` parses them as local time, so "Created" and
"Updated" are 2 or 3 hours off in Finland, and an untitled ad can be labelled
with the previous day. The fix is in the parsing only: a time without a zone
marker is UTC. The API, the database, `mcp/` and the runner stay as they are.

Answer to the brief's open question (the user's choice): the whole Vitest
suite runs in `Europe/Helsinki`, whatever the machine's zone.

## Affected files

- `vite.config.ts` — `env: { TZ: 'Europe/Helsinki' }` in the `test` block, with
  a one-line comment saying why. Vitest applies `test.env` before it loads a
  test's modules, which matters because `dates.ts` builds its formatters on
  import.
- `src/lib/dates.ts` — a private `parseTimestamp(timestamp: string): Date`,
  used by `formatTimestamp` and `formatDay`:

  ```ts
  // SQLite's datetime('now') is UTC but carries no zone marker.
  function parseTimestamp(timestamp: string): Date {
    const iso = timestamp.replace(' ', 'T')
    return new Date(iso.endsWith('Z') ? iso : `${iso}Z`)
  }
  ```

  The parameter `sqliteTimestamp` of both functions becomes `timestamp`, as
  agent run times come through here too. `formatDate` doesn't change.
- `src/lib/dates.test.ts`, `src/components/ApplicationDetail.test.tsx`,
  `src/components/AdRow.test.tsx` — expectations in local time.
- `e2e/localTimes.spec.ts` — new.

No component changes: `ApplicationDetail`, `AdRow` and `AgentRunPanel` already
format through these two functions.

## Work order

1. Pin the test time zone: `test.env` in `vite.config.ts` — test: none: no
   behaviour change. Check that the whole suite still passes.
2. Parse database times as UTC: `parseTimestamp` in `src/lib/dates.ts` — test:
   - `dates.test.ts`:
     - `shows a database time in local winter time`:
       `2026-01-15 09:00:00` → `15 Jan 2026, 11:00`. Replaces
       `formats a SQLite timestamp as date and time`.
     - `shows a database time in local summer time`:
       `2026-07-15 21:30:00` → `16 Jul 2026, 00:30`.
     - `shows the local day of a database time`: `formatDay` of
       `2026-11-21 22:30:00` → `22 Nov 2026`. Replaces
       `formats a SQLite timestamp as just its date`.
     - `keeps the zone of a time marked Z`:
       `2026-01-15T09:00:00.000Z` → `15 Jan 2026, 11:00`. It passes before the
       change too, and guards brief item 3.
   - `ApplicationDetail.test.tsx`, `renders both timestamps read-only…`:
     `Created 15 Jan 2026, 11:00` and `Updated 16 Jan 2026, 12:30`.
   - `AdRow.test.tsx`, `a blanked ad reads its source and first-seen date`:
     `firstSeenAt: '2026-11-01 22:30:00'` → `Duunitori ad · 2 Nov 2026`.
   - e2e `an application shows its times in local time` and
     e2e `an untitled ad shows the local day it was first seen`. One more,
     e2e `an agent run keeps its local start time`, passes before the change
     and guards item 3.

### The e2e spec

`test.use({ timezoneId: 'Europe/Helsinki' })` for the file. The server sets
its times itself, so each test logs in, creates its row with `page.request`
where it needs one, and uses `page.route` to answer the browser's list request
with fixed times. `page.request` isn't caught by `page.route`, and no other
spec's rows are touched.

- **Application:** two applications created through the API, both with date
  applied `2026-01-15` and deadline `2026-03-01`. `**/api/applications`
  answers with just these two, one with winter times (created
  `2026-01-15 09:00:00`, updated `2026-01-16 22:30:00`) and one with summer
  times (`2026-07-15 09:00:00`, `2026-07-15 21:30:00`). Opening each shows
  `Created 15 Jan 2026, 11:00` and `Updated 17 Jan 2026, 00:30`, then
  `Created 15 Jul 2026, 12:00` and `Updated 16 Jul 2026, 00:30`. The row says
  `due 1 Mar 2026` and the `Date applied` field holds `2026-01-15`. Register
  the route before `logIn`, which loads the list; `logIn` must therefore come
  after creation, or the page be reloaded once the route is in place.
- **Ad:** one ad ingested and moved to `failed`, as in `e2e/ads.spec.ts`.
  `**/api/ads` answers with it alone, with `title: ''` and
  `firstSeenAt: '2026-11-21 22:30:00'`. In the Failed group its label ends
  `ad · 22 Nov 2026`.
- **Run:** `**/api/agent/runs` answers a GET with one finished `collect` run
  started `2026-11-26T08:00:00.000Z`; the panel shows `26 Nov 2026, 10:00`.

Each test attaches a screenshot with `testInfo.attach`, before its assertions
on the times: `application-winter`, `application-summer`, `ad-inbox`,
`run-panel`.

## Assumptions

- Only a trailing `Z` counts as a zone marker, not an offset such as `+02:00`
  — nothing the API sends has one: `datetime('now')` and `toISOString()` are
  the only sources.
- Helsinki can't show a plain date being parsed as UTC, as it is east of
  Greenwich. That guard was already missing on this machine, and `formatDate`
  isn't touched. The comment in its test stays true.
- The pinned zone also reaches the `server/`, `mcp/` and `agent/` tests. It
  matches the machine they run on today.

## Parallel streams

- `062-save-conflicts` — its plan changes `ApplicationDetail.tsx`, but not
  `ApplicationDetail.test.tsx`, `dates.ts` or `vite.config.ts`. Both streams
  edit `docs/subsystems/web-core/README.md` and `docs/baseline-bugs.md`, in
  different entries. Neither waits: the later one to merge keeps both sides.
- `063-json-body-limit` has no plan yet. By its brief it changes server and
  runner code, so the only shared file should be `docs/baseline-bugs.md`.

## Tests

- New: the summer and `Z` cases in `dates.test.ts`; `e2e/localTimes.spec.ts`.
- Updated: the other two timestamp tests in `dates.test.ts`, one test each in
  `ApplicationDetail.test.tsx` and `AdRow.test.tsx`.
- Brief item 5: with step 2's tests committed and the code not, run
  `TZ=UTC npm test -- src/lib/dates.test.ts` and the same with
  `TZ=America/New_York`. The three changed cases fail in both. After the code,
  both pass.
- Verification command: `npm test -- --maxWorkers=2`, `npm run lint`,
  `npm run build`, and `npx playwright test` after checking that ports 5173
  and 3001 are free. The autopilot is running 062 and 063 meanwhile: if a port
  is taken, wait or use `npm run test:e2e:prod`, and don't stop its processes.

## Docs

- Update: `docs/subsystems/web-core/README.md` — the gotcha "Database times
  show as UTC without saying so" goes, and the "Format a date" row stops
  pointing at it. Say in its place that `dates.ts` reads a time without a zone
  marker as UTC.
- Update: `docs/baseline-bugs.md` — the state of stream 064, and bug 3's
  gotcha link.
- Update: `docs/testing.md`, "Vitest" — the suite runs in `Europe/Helsinki`.
- `docs/data-model.md`, "Times", stays true.

## Proof

1. e2e `an application shows its times in local time` — Created and Updated at
   11:00 and 00:30 in January, 12:00 and 00:30 in July
2. e2e `an untitled ad shows the local day it was first seen` — the label says
   22 Nov 2026
3. e2e `an agent run keeps its local start time` — 26 Nov 2026, 10:00, the same
   before and after
4. e2e `an application shows its times in local time` — "due 1 Mar 2026" on the
   row and the date fields are the same before and after
5. `TZ=UTC npx vitest run src/lib/dates.test.ts --reporter=verbose && TZ=America/New_York npx vitest run src/lib/dates.test.ts --reporter=verbose`
   — the same tests pass under both machine zones

---

**Next stage:** run `/sdlc`.
