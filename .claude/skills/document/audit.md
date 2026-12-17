# Audit — an independent check of the whole docs tree

On demand only: when the user runs `/document audit`, and as the last pass
of `/document-baseline`. Worth running every few merged streams, or when
`doc-check` keeps reporting drift — Stage 4's update fixes what a change
touched, and claims drift elsewhere too.

Work on a branch: `docs-audit-<YYYY-MM-DD>`, from the freshly pulled default
branch, unless the baseline's branch is already checked out.

1. **Mechanical checks.** Run `doc-check.py` and keep its output. Then read
   the "Project-specific checks" in `docs/content-plan.md`. If there are any,
   show the user the commands and ask once whether to run them; run them
   only on a yes, and keep their output.
2. **Independent read.** Hand off to the `doc-auditor` agent: name the docs
   to cover (all of them, or the tiers the user asked for) and paste the
   check output into its prompt. It reads the docs against the code with
   none of the context that wrote them — that's the point of using it here,
   rather than reading in this session — and returns findings, not edits.
3. **Verify every finding before acting on it.** Open the code the finding
   cites and confirm it. A finding the code doesn't support is rejected and
   listed as rejected; the auditor can be wrong too. Agreement between two
   docs proves nothing — the code decides.
4. **Correct** what was confirmed, under the rules in `SKILL.md`. After
   correcting a claim, search the other docs for the same claim and correct
   those too.
5. **Check again** until `doc-check.py` exits 0, or record why not.
6. **Log it.** Add a line to the content plan's Pass log: date, branch,
   findings confirmed and rejected, the doc-check result. Commit, then ship
   by Stage 4's light path.
