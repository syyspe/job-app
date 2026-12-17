---
name: document-baseline
description: Documents an existing codebase from nothing — an inventory of its source, then Tier 1–3 docs written top-down and re-checked until a scan finds nothing new, then an independent audit. Several sessions, on a docs-baseline branch. Runs only when the user types /document-baseline.
disable-model-invocation: true
---

# Document an existing codebase

For a repo that already has code and no `docs/` worth keeping — the
skeleton adopted into an existing project, or a project whose docs fell too
far behind to update. A new project doesn't need this: bootstrap starts its
docs, and Stage 4 keeps them current.

This is long work on a large codebase, so it runs as three passes, each its
own session ending in a commit, the same way the sdlc stages do. The rules
for writing a doc, the templates and the check are the `document` skill's
(`.claude/skills/document/`): read its `SKILL.md` before writing anything.

## Where you are

1. **Branch.** Work happens on `docs-baseline`. On the default branch:
   `git pull`, then `git checkout -b docs-baseline`. On any other branch,
   ask the user before switching.
2. **Pass**, first match wins:
   - No `docs/content-plan.md`, or its inventory isn't filled in → Pass 1,
     `passes/1-inventory.md`.
   - Index rows still Planned, or areas still in `open` → Pass 2,
     `passes/2-converge.md`.
   - Otherwise, no Pass log line for the audit yet → Pass 3,
     `passes/3-audit.md`.
   - Otherwise the baseline is finished: ship by Stage 4's light path if it
     isn't merged.

If `docs/` already has Done docs, this is a re-baseline. Say what exists and
ask whether to keep it (Pass 1 inventories around it) or replace it, before
writing anything.

**Read only the pass file you land in.** At the end of a pass: commit, say
what the next pass is, and suggest the user starts a fresh session and runs
`/document-baseline` again. Don't start the next pass in the same session
unless they ask.
