# Pass 1 — Inventory and plan

Map the codebase before writing about it. The output is
`docs/content-plan.md`, from `.claude/skills/document/templates/content-plan.md`,
and nothing else.

1. **Pin what you're reading.** Note `git rev-parse HEAD` and whether the
   tree is clean, and which project commands you could and couldn't run
   (build, test). Put these at the top of the content plan, under the
   intro, as a short "Baseline" list. The docs describe the code at that
   commit; anything learned by reading rather than running is said to be.
2. **Find the source.** Read the README, the manifests and build configs,
   the CI files, and `git ls-files | cut -d/ -f1-2 | sort | uniq -c` for
   the shape of the tree. From those, propose the inventory: `include` for
   the product's own source, `exclude` for what's inside it but shouldn't
   be documented (generated, vendored, fixtures), each with a reason. Show
   the user the proposal with the file count it gives, and confirm it in one
   question before writing it.
3. **Entry points.** Every way the system starts, from the manifests, build
   configs and CI: fill the table.
4. **Boundaries.** Work out how parts of this codebase depend on each other
   in this language — imports, includes, service calls — and whether a
   search can show it reliably. If one can, run it, describe the direction
   of dependencies you find, and record the command and its clean result
   under "Project-specific checks". If none can, write that, not a guess.
5. **Rows.** Tier 1: `architecture.md`, plus others only where the system
   needs them (a data model, a wire protocol, a development guide). Tier 2:
   one row per area with its own responsibility, usually following the
   top-level parts. Tier 3: candidates only — modules that look complex
   enough to need a page; Pass 2 confirms them. Every row gets a status of
   Planned.
6. **Every inventory file has a home.** Put each area not yet covered by a
   row's planned scope into `open`, so `doc-check` passes with everything
   homed and nothing covered yet. Run it: exit 0 expected, with coverage
   0 docs.
7. **Generation order.** Under the index, a short list: Tier 1 first (its
   map of parts is what everything links to), then Tier 2 with shared
   areas before the ones that use them, then Tier 3 under each parent.

Commit `Docs baseline: inventory and plan`, add the Pass log line, and hand
off to Pass 2.
