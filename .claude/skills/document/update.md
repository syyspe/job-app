# Update — bring the docs in step with this branch

Runs as Stage 4's docs step, after verification and review fixes, so the code
it documents is the code that will merge. Also runs on its own when the user
asks (`/document`), on whatever branch is checked out.

1. **Check.** Run `doc-check.py`. Exit 0 with no PENDING lines worth acting
   on → nothing to do: say "doc-check clean" and stop; Stage 4 notes it in
   the PR body. Exit 2 → report why and stop. If the reason is that there's
   no `docs/content-plan.md` — a project set up before the skeleton had
   docs — say so and mention `/document-baseline`; don't start it.
2. **Read the plan's Docs section**, if there's a plan for this branch
   (`plans/<branch>.plan.md`). It names the docs this change was expected to
   touch and any new subsystem that needs a page. Treat it as a checklist
   alongside the findings, not instead of them: the check sees what changed;
   the plan saw what was meant to.
3. **Work each finding:**
   - **STALE** — read the doc and the changed source files it lists, and
     correct what no longer holds. If the change also moved responsibilities
     between docs, fix the `sources` lines on both.
   - **UNHOMED** — a new file. Add it to the `sources` of the doc that
     describes its area and say what it does there. A new area that's
     genuinely separate (the plan says so, or nothing existing fits) gets a
     new Tier 2 page from `templates/subsystem.md` and a row in the index;
     if writing it now isn't proportionate, add its path to `open` in the
     inventory instead and record that in the report.
   - **ORPHAN** — a deleted or renamed path. Update the `sources` line or
     the `open` list; remove a doc whose whole subject is gone, and its row.
   - **BROKEN** — fix the link or the reference.
   - **UNINDEXED** — add the doc's row to the index, or delete the doc if
     it was a mistake.
   - **PENDING** — fine to leave: it points at a planned doc.
4. **Index.** Update the statuses in `docs/content-plan.md`, and the entry
   points table if a manifest, build config or CI file changed one.
   `CLAUDE.md`'s Architecture section changes only when this branch added,
   removed or repurposed a top-level directory, or changed a rule about
   one — and then by a line, not a description. If the branch added
   descriptive detail there, move it into the doc that covers it.
5. **Check again** until exit 0. If something can't be resolved here, say
   what and why; never edit a doc only to make the check pass.
6. **Commit** the docs as their own commit: `Update docs for <branch>`.

Report in two or three lines: docs updated, docs added, anything left open.
Stage 4 puts that in the PR body.
