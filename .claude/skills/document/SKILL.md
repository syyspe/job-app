---
name: document
description: Use to keep docs/ in step with the code — Stage 4's docs step runs it on every Ship, and the user can run /document any time or /document audit for an independent check of the whole docs tree. Updates the docs a change affected, checked by doc-check.py (drift, unhomed source files, broken links). Writes only under docs/. Not for documenting an existing codebase from nothing: that is /document-baseline, which runs only when the user asks for it.
argument-hint: "[audit]"
---

# Keep the docs in step with the code

`docs/` describes the code in three tiers, indexed by one file:

| Path | Tier | Describes |
|---|---|---|
| `docs/content-plan.md` | index | Every doc, its status, and the inventory of files the docs must cover |
| `docs/architecture.md` (and other `docs/*.md`) | 1 — system | The parts, how they talk, entry points |
| `docs/subsystems/<name>/README.md`, `patterns.md` | 2 — subsystem | One area: its files, flows, interfaces |
| `docs/subsystems/<name>/modules/<module>.md` | 3 — module | One module whose rules aren't obvious from its code |

Templates for each are in `templates/`, next to this file. Bootstrap creates
`docs/content-plan.md` and `docs/architecture.md`; the rest appear as the code
grows into them.

## Which mode

- No argument, or Stage 4's docs step → read `update.md`.
- `audit` → read `audit.md`.

Paths are relative to this skill's directory. **Read only the mode file you
need.**

## The check

```bash
python3 .claude/skills/document/doc-check.py
```

Read-only, from git alone, and knows no language: what counts as source is
the `inventory` block in `docs/content-plan.md`, and which files a doc
describes is its `<!-- sources: ... -->` line. Its header lists what each
finding means. Exit 0 is clean, 1 has findings, 2 couldn't run — say why and
stop rather than working around it.

## Rules for every doc

- **Read it from the code.** Every statement comes from code read in this
  session, not from a file's name, another doc, or memory. If nothing was
  run, don't say how something behaves at runtime beyond what the code
  shows.
- **A count says how it was counted** — the command, or "listed in
  `<file>`". Counts are what goes wrong first.
- **The `sources` line is a claim.** It names the files the doc describes,
  as pathspecs. Committing a doc tells `doc-check` it was re-read against
  those files: don't touch a doc's wording without checking its sources.
- **Woven in, never alone.** A new doc is linked from its parent and listed
  in `docs/content-plan.md` in the same commit, and links up to its parent.
  Link sideways to the docs it depends on.
- **References are paths.** `@file <path>` from the repo root; a `:line` or
  `#symbol` suffix is a hint, not part of the reference. Prefer naming the
  function to quoting a line number, which moves.
- **Tier 3 only where it pays.** A module gets its own page when a reader
  would otherwise have to read its code to use it safely — non-obvious
  rules, lifecycles, ordering. Not one page per file.
- **No placeholders left behind.** Delete a template section that doesn't
  apply rather than leaving it empty or inventing content for it.
- **Write only under `docs/`**, plus `CLAUDE.md`'s Architecture section
  under the rule below. If the docs reveal a bug, say so in the report;
  fixing code is a different stage's job.
- **`CLAUDE.md` orients, `docs/` describes.** `CLAUDE.md` is read by every
  session for free, so its Architecture section keeps only what every
  session needs: one line per top-level directory, the rules that bind
  them (generated, never committed, never hand-edited), and the pointer to
  `docs/architecture.md`. Anything that describes how the code works —
  files, URLs, flows — goes in `docs/`, where `doc-check` can see it go
  stale. It can't see `CLAUDE.md`.
