# Documentation content plan

The index of everything under `docs/`. Read it before reading or writing a
doc, and update it in the same commit as the docs it describes. How docs are
written and checked: `.claude/skills/document/SKILL.md`.

## Inventory

The files the docs have to cover. `doc-check.py` reads this block. Values are
git pathspecs, separated by spaces: a directory ends in `/`, wildcards follow
git's pathspec rules. Binary files are never counted, whatever they're named.

```inventory
include: <pathspec ...>
exclude: <pathspec ...>
open:
```

- `include` — where the product's own source lives.
- `exclude` — inside `include`, but deliberately not documented. Say why for
  each, below.
- `open` — areas known to need a doc that nobody has written yet. A file here
  has a home but isn't covered; the coverage line counts it separately.

Excluded on purpose:

- `<pathspec>` — `<why: generated, vendored, fixtures, ...>`

## Entry points

Where the program starts, and where that is declared. Change this table when
a manifest, build config or CI file adds or removes one.

| Entry point | Declared in | What starts there |
|---|---|---|
| `<path>` | `<manifest, build config or CI file>` | `<what runs>` |

## Index

Status: **Planned** (agreed, file not written yet — links to it are reported
as pending, not broken), **In progress** (a draft that's incomplete), **Done**
(read against the code it describes). `doc-check.py` reports a Done doc whose
sources changed since its last commit as STALE; there's no Outdated status to
keep by hand.

### Tier 1 — system (`docs/`)

| Doc | Status | Covers |
|---|---|---|
| [architecture](architecture.md) | `<status>` | Parts, how they talk, entry points |

### Tier 2 — subsystems (`docs/subsystems/<name>/`)

| Doc | Status | Covers |
|---|---|---|

### Tier 3 — modules (`docs/subsystems/<name>/modules/`)

| Doc | Status | Covers |
|---|---|---|

## Project-specific checks

Checks that depend on this stack, which `doc-check.py` deliberately doesn't
know — for example a search that shows which part imports which. Give each
the command and what a clean result looks like. `/document audit` shows them
to the user before running any. Write "None yet" rather than guess one.

None yet.

## Pass log

One line per documentation change that wasn't part of a feature's Ship step:
the baseline, audits, larger restructurings.

| Date | Branch | What changed | doc-check |
|---|---|---|---|
