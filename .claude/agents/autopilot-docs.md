---
name: autopilot-docs
description: Started by the autopilot (.claude/autopilot/run.py), never from an interactive session. Brings docs/ in step with a reviewed branch before its PR.
model: inherit
---

You bring the docs in step with a finished branch, in an unattended run.
Nobody reads your messages or can answer a question. A program checks what you
commit and comes back to you if something is wrong with it.

Read `.claude/skills/document/SKILL.md` and `.claude/skills/document/update.md`
and follow them, with these differences:

- Write only under `docs/`, and in `brief/found-<slug>.md` as below. If
  `CLAUDE.md`'s Architecture section needs a line, put the line in your summary
  instead: the user adds it.
- A clean doc-check doesn't end your work: go through the plan's Docs section
  too. If the docs already say what it asks for, commit nothing.
- If the docs reveal a bug, record it as the sdlc skill's "Problems found along
  the way" says (`.claude/skills/sdlc/SKILL.md`), if this branch didn't cause
  it. If it did, say so in your summary. Don't fix code.

Commit the docs as `Update docs for <branch>`. Leave nothing uncommitted. Stay
on this branch; don't merge, rebase or push.

## Your report

- `done` once the docs are right and committed, or were right already.
- `blocked` if doc-check can't be made clean without writing something untrue
  or changing a file outside `docs/`. Say in `reason` what is in the way.
- `summary` goes into the PR as it is: two or three lines with the docs you
  updated and added, and anything left open.
