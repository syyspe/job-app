---
brief: brief/<matching-file>.md
branch: <branch-name>
date: <YYYY-MM-DD>
---

# <Short title> — Plan

## Affected files

- `<path>` — `<what changes and why>`

## Work order

1. `<short phrase that names the step>`: `<what this step does>` — test:
   `<the test that fails until this step is done, or "none: no behaviour
   change">`
2. ...

The autopilot shows the short phrase while it builds the step.

Each step that names a test is built red, green, refactor: the test is
committed failing before its code (`.claude/skills/sdlc/stages/3-build.md`).
When `CLAUDE.md` has an `E2E:` command, a step that changes the UI names an
e2e test.

## Assumptions

- `<what this plan decided that the brief doesn't say>` — `<why>`

Write "None" rather than deleting the section, so a reader knows nothing was
assumed.

## Contracts

- Errors: `<the error contract, if this plan decides it — see the
  error-handling skill>`
- Logging: `<the logging contract, decided with it — see the logging skill>`
- UI: `<the visual direction — typography, color, layout, tone; see the
  frontend-design skill>`

Keep a line only if `CLAUDE.md` still says it is not decided and this plan
decides it: Errors and Logging with the first boundary, UI with the first UI.
Delete the section if no line is left.

## Parallel streams

- `<other slug>` — `<what overlaps>`; `<sequence | extract | merge>`:
  `<what that means for this plan>`

Delete this section if no stream in flight overlaps this plan's Affected
files or contracts.

## Tests

A summary: every New test here is also named by the Work order step it
drives.

- New: `<test to add>`
- Updated: `<test to update>`
- Failure cases: `<each way a new boundary can fail, and what the caller
  gets — see the error-handling skill; delete if nothing new can fail>`
- Verification command: `<the command from CLAUDE.md that must pass, and
  its E2E command if it has one>`

## Docs

- Update: `<docs/... — what in it this change makes untrue>`
- New: `<docs/subsystems/<name>/README.md — for an area that's genuinely
  new>`

Stage 4's docs step works from this list, alongside what `doc-check.py`
finds. Write "None — no documented area changes" rather than deleting the
section, so the docs step knows it was considered.

## Proof

1. `<a command that shows brief item 1 working>` — `<what to look for in
   its output>`
2. ...

One entry per item of the brief's "What done looks like", numbered as there.
An item a user sees in the browser can name an e2e test instead, as
``e2e `<test title>` — <what its screenshots show>`` (for pytest, the test's
function name or node id). The autopilot runs each
command, and the e2e tests through `CLAUDE.md`'s `E2E:` command, after the
build (`.claude/autopilot/proof.py`). It puts their output and screenshots on
a page for the PR, so the user sees the change run. A command shows what
the program prints, it doesn't check it: no captured output or comparisons.
An expected failure ends with `; echo "exit $?"`, so the entry exits 0.
An item with nothing to show says `None — <why>`. Write "None — <why>"
rather than deleting the section for a change with nothing to show at all,
such as a refactor.

## Risks / rollback

Anything hard to reverse, and how to undo it. Delete this section if nothing
here is hard to reverse — most changes aren't.

---

**Next stage:** run `/sdlc`.
