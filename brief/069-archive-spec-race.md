---
slug: 069-archive-spec-race
date: 2026-12-28
needs: []
---

# Keep the archive spec's row on page 1

## Problem

`e2e/archive.spec.ts` now and then fails without a fault in the app. It
expects its "Archivco" row on page 1, but the e2e list shows three rows a page
and all specs share one user. When parallel specs add three newer applications
while it runs, the row moves to page 2.

E2E runs in Stage 4 and in the autopilot, so a random failure there holds up
work that has nothing to do with it. Found in `068-agent-evals`.

## What done looks like

1. `archive.spec.ts` passes when three newer applications are added at any
   point while it runs.
2. It still covers archiving, revealing and unarchiving through the UI.

## Approach

As `applications.spec.ts` does since `068-agent-evals`: give the row a late
deadline and sort the list by deadline, latest first.

## Out of scope

- Changes to the app.
- A user or a database per spec.

## Open questions

- Does the sort also keep the row on page 1 while archived rows are shown?

---

**Next stage:** run `/sdlc`.
