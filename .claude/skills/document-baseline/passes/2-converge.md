# Pass 2 — Write, one tier at a time, until nothing new turns up

Take the next tier with Planned rows, in the content plan's generation
order. One tier per session; a large Tier 2 or Tier 3 can take several —
stop at a commit when the session gets long, and the next run picks up the
remaining Planned rows.

## For each doc in the tier

1. Write it from its template in `.claude/skills/document/templates/`,
   following the `document` skill's rules. Trace one real flow through the
   code end to end rather than describing files one by one.
2. Give it a `sources` line, and take those paths out of `open`.
3. Weave it in: link it from its parent, link it up, link it sideways, set
   its row to Done (or In progress, saying what's missing).

## When the tier's rows are written

4. **Re-scan.** Run `doc-check.py`, then look at what writing this tier
   showed you: modules that need a Tier 3 page and have no row, areas that
   turned out to be two, rows that turned out not to be needed. Add or
   remove rows; put new areas in `open`.
5. **Push corrections up.** Writing a lower tier often shows that a higher
   one was wrong. Re-read the code for each such correction before applying
   it, then fix the higher doc.
6. **Converged?** A tier is done when its re-scan adds no rows and finds no
   corrections. If it added rows at this tier, write them and re-scan again.
7. Add a Pass log line — rows written, rows added or removed, corrections
   pushed up, the doc-check coverage line — and commit:
   `Docs baseline: Tier <n>`.

## Large tiers

Write docs in this session by default. When a tier has more pages than one
session can read the code for, the user can agree to fan out: one subagent
per Tier 2 area, each writing only the pages under its own
`docs/subsystems/<name>/` and returning, rather than applying, corrections
it found for any other doc. This session then verifies and applies those
corrections (step 5) and does the re-scan itself.

When every row is Done and `open` is empty — or what's left in `open` is a
deliberate, recorded decision — hand off to Pass 3.
