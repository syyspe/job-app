---
brief: brief/069-archive-spec-race.md
branch: 069-archive-spec-race
date: 2026-12-28
---

# Keep the archive spec's row on page 1 — Plan

## Context

`e2e/archive.spec.ts` expects its "Archivco" row on page 1. The e2e list shows
three rows a page, newest first, and all specs share one user. Three newer
applications from parallel specs push the row to page 2, and the spec fails with
nothing wrong in the app. That holds up unrelated work in Stage 4 and in the
autopilot.

The brief's open question is answered: **yes, the sort holds while archived rows
are shown.** `useListView` in `src/components/ApplicationsView.tsx` filters,
then sorts, then pages. "Show archived" changes the filter and goes to page 1,
and leaves the sort as it was.

## Affected files

- `e2e/archive.spec.ts` — makes the race happen on every run, then gives the row
  a late deadline and sorts by deadline; tightens two loose locators

No app code changes.

## Work order

1. `Keep the row on page 1`: sort by a late deadline — test: e2e `archive an
   application, reveal it, and unarchive it`

   **Red** (`e2e/archive.spec.ts`): before `logIn`, call a new helper
   `listNewerApplications(page)`. It routes `**/api/applications`:
   - a request that isn't a `GET` goes on with `route.fallback()`, since the
     form's `POST` has the same URL
   - a `GET` is fetched with `route.fetch()` and answered with the real rows plus
     three made-up ones: complete `Application` objects with ids -1 to -3,
     companies `Newer 1` to `Newer 3`, `deadline: ''`, `archived: false`,
     `attachments: []` and `createdAt`/`updatedAt` `2100-01-01 00:00:00`

   A comment says why: the specs share one list, so parallel specs can add newer
   rows at any time. The spec now fails at the first
   `await expect(row).toBeVisible()`, because the three rows fill page 1.

   **Green** (same file), as `e2e/applications.spec.ts` does:
   - fill `Deadline` (`exact: true`) with `2100-01-01`
   - after `Add application`, wait for the Company field to be empty
   - then `getByLabel('Sort by').selectOption({ label: 'Deadline' })`, with the
     same "Latest first" comment, before looking for the row

   The direction is already descending, so choosing the field is enough. The fix
   is itself in the spec, so the green commit carries a `Test-change:` line.

2. `Tighten two locators`: in the same file — test: none: no behaviour change
   - The last check, `/archived$/` has count 0, also matches the toast button
     `Dismiss: Application unarchived`. A toast lasts 4 s and the check waits
     5 s, so a slow run can fail. Use `/^(Show \d+|Hide) archived$/`.
   - `{ name: 'Archive' }` also matches `Unarchive`, so the check after
     unarchiving passes before anything has happened. Add `exact: true` to both
     `Archive` locators.

## Assumptions

- **The newer rows are added to the browser's answer, not to the database** —
  real rows would push other specs' rows off page 1, which is this same bug.
  `localTimes.spec.ts` already answers the list this way.
- **They are there from the first load and stay in the spec** — it is the worst
  case of "at any point", and it keeps the spec from losing the fix unnoticed.
- **Step 2 is included, though the brief doesn't name it** — the first locator is
  a second way for this spec to fail at random, and the second leaves the
  unarchive check in brief item 2 empty.
- **The deadline is `2100-01-01`, as in `applications.spec.ts`** — with
  `saveConflicts.spec.ts` (2099) at most three rows have a late deadline at once,
  which exactly fills page 1. A fourth spec doing this would bring the race back,
  so the docs will say so.

## Tests

- New: none
- Updated: e2e `archive an application, reveal it, and unarchive it`
- Verification command: `npm test -- --maxWorkers=2`, then the E2E command.
  `npx playwright test` needs port 3001, where a dev server from this checkout
  was listening while this was planned. If it still is, leave it running and use
  `npm run test:e2e:prod`, after checking that 3002 is free.

## Docs

- Update: `docs/testing.md`, "Specs share one database and can run in parallel"
  — it names only `applications.spec.ts` as sorting by a late deadline. Add
  `archive.spec.ts` and `saveConflicts.spec.ts`, and say that these three fill
  page 1, so a fourth needs another way.

## Proof

1. `npx playwright test --config playwright.prod.config.ts e2e/archive.spec.ts` —
   `1 passed`, with three newer applications in every list the page loads
2. `grep -nE "Archive|archived" e2e/archive.spec.ts` — the spec still archives,
   reveals and unarchives through the UI; entry 1 shows those steps passing

---

**Next stage:** run `/sdlc`.
