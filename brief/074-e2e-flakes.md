---
slug: 074-e2e-flakes
date: 2027-01-01
needs: []
---

# Two e2e specs stop failing at random

Found while shipping 073-stop-after-throw.

## Problem

Two specs fail now and then in full runs of `npx playwright test`. During that
Ship, 3 of the `verifier`'s 4 full runs had one failure; two other full runs the
same day passed. The branch changed nothing that the specs run, but E2E was not
run on its base commit to compare.

- `e2e/agentRuns.spec.ts:106`, "a draft with open questions and its Markdown
  editor open fits a 360 px phone" (1 of the 4). It creates a draft, reloads and
  clicks its row, which it expects on page 1. The e2e list shows three rows a
  page and all specs share one user's list. In the failed run, page 1 held three
  rows from `pagination.spec.ts`, and the click timed out after 30 s.
- `e2e/archive.spec.ts:34`, "archive an application, reveal it, and unarchive
  it" (2 of the 4). A 5 s expectation after a save times out: once at line 45,
  where the Company field still held "Archivco" after Add application, and once
  at line 55, where the row was still visible after Archive. The cause isn't
  known. It isn't the race that 069-archive-spec-race fixed: line 45 doesn't
  depend on which page the row is on.

E2E runs in Stage 4 and in the autopilot, so a random failure there holds up
work that has nothing to do with it.

## What done looks like

1. The draft test in `agentRuns.spec.ts` passes when three newer applications
   are added at any point while it runs.
2. The cause of the `archive.spec.ts` timeouts is known, shown by evidence
   such as a trace of a failed run, and written in the plan.
3. That cause is fixed. If it is a fault in the app, the app is fixed, not the
   spec.
4. Repeated full runs pass. The plan says how many, enough that failures as
   frequent as today's would almost certainly have shown.
5. Both specs still cover what they cover now.

## Approach

Draft test: keep its row on page 1. Sorting by a late deadline, as 069 did, is
used up: `docs/testing.md` says that three specs do so and their rows fill
page 1. The plan picks another way. One option is to control what the list
request returns, as `archive.spec.ts` does with `page.route`.

Archive test: find the cause before changing anything. A longer timeout alone
isn't a fix, unless the evidence shows that the save is only slow.

## Out of scope

- A user or a database per spec, unless the evidence shows that nothing smaller
  works.
- Retries in the Playwright config: they would hide the failures.

## Related streams

- 069-archive-spec-race (done): an earlier race in `archive.spec.ts`.

## Open questions

- Is the archive timeout slowness under parallel load, or a save or a list
  reload that gets stuck? The spec's own `page.route` handler, which fetches
  every list load again, is one place to look.
- Do other specs wait for a save in the same way, and fail more rarely?

---

**Next stage:** run `/sdlc`.
