# Pass 3 — Audit and ship

Follow `.claude/skills/document/audit.md` on the `docs-baseline` branch
already checked out, covering every doc. Its Pass log line is the one this
skill looks for to know the baseline is finished.

Then ship by Stage 4's light path (`.claude/skills/sdlc/stages/4-ship.md`):
sync, `/review`, push, open the PR. In the PR body: the inventory and
coverage line, what's deliberately left in `open` and why, and which
project commands were never run while writing the docs.
