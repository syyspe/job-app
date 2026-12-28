# Stage 4 — Ship

A fresh session, opening on a clean tree with the build committed. Run these
in order, as one continuous sequence — don't stop between them to ask how to
proceed. Step 6 is the one that may have a question for the user.

**Light path, for low-risk diffs only.** If the diff is docs only (`*.md`,
comments) or an internal refactor with no behaviour change, run steps 1, 3,
5, 6 and 7 and skip `verifier` and `/security-review`. Say in the PR body that the
light path was used and why. A diff that touches a hook, config, a
dependency or anything executable is not low-risk: it runs every step.

**Before step 1, sync with the default branch.** Another stream may have
merged since this one branched. `git fetch origin && git rebase origin/HEAD`.
Every step below then checks the code that will actually merge. Resolve any
conflicts and commit. If the resolution changed what the code does, rather
than just how two edits fit together, the plan no longer describes it: that
is a return to Stage 3, as in "When a step fails". A stacked branch waits
until its parent has merged, then syncs onto the default branch the same way.

1. **Verify.** Run the verification command from `CLAUDE.md`, then its
   `E2E:` command if it has one, and report their real output, not a
   paraphrase. If it says "3 failed," say that.
   Then run `python3 .claude/autopilot/proof.py <slug>`. It runs the plan's
   Proof commands and e2e tests on what is committed and writes their output
   and screenshots to `.autopilot/proof/<slug>.html`, with each screen's shot
   on the code the branch started from beside it. A command or test that
   fails, or a test with no screenshot, is a failed step. A test failing on
   the old code isn't: that is what the change is for.
2. **`verifier`.** The subagent re-checks the diff against
   `plans/<slug>.plan.md` with fresh context and reports PASS / FAIL / PASS
   WITH CONCERNS. It also covers scope-against-the-plan: anything changed that
   wasn't planned, anything planned that wasn't done.
3. **`/review`.** Run it and fix what it raises. Never run `/code-review`
   unless the user asks — see `.claude/skills/review/SKILL.md`.
4. **`/security-review`** when the diff touches a real boundary — user input,
   auth, secrets, deserialization, file or network I/O, a new dependency. Say
   so when you skip it, and why.
5. **Docs.** Follow `.claude/skills/document/update.md`. It comes after the
   fixes above so it documents the code that will merge, and it starts from
   `python3 .claude/skills/document/doc-check.py`: a clean check means
   nothing to do. Writing docs is this step's job, not a return to Stage 3.
   The docs commit lands after `/review` has run, so `doc-check` is the check
   on it — don't run `/review` again for it.
   **If the stream belongs to a split** (`brief/split-<name>.md`), first
   record the work this stream found for it, in this PR: a brief with its
   `needs` and a row in the table, or a `later` row. Then run `streams.sh`.
   When every other stream in the table is done and it has no `later` row,
   this is the last one: move what is still true into `docs/`, following the
   document skill, and delete the file. Otherwise leave it.
6. **Found problems.** Problems that this branch didn't cause and doesn't fix:
   those in `brief/found-<branch>.md`, and any that this session, `verifier` or
   `/review` came across. If there are none, go on without asking. Otherwise
   ask the user which should become briefs, and write those in this PR, as
   `SKILL.md` "Problems found along the way" says. Don't run the earlier steps
   again for it.
7. **Ship.** `git push -u origin <slug> && gh pr create`. The default branch is
   PR-only and `default-branch-guard.sh` blocks a direct push, even for a
   one-line change.

   In the PR body, name anything in the diff that neither `brief/<slug>.md`
   nor the plan asked for, give the proof's lines from step 1 and where its
   page is, and give step 5's report: the docs updated or added, or
   "doc-check clean". Name the briefs from step 6 as well, and say that they
   are for problems found along the way, not part of this change. If the user
   left the decision for later, list what the found file has.

The user reviews and merges. If the PR picks up conflicts while it waits,
because another stream merged first, that's a fresh Ship session: sync, run
the steps again, and ask before `git push --force-with-lease`. The branch is
already published.

## When a step fails

If step 1 or 2 fails, fixing it is this session's job. A one-line fix happens
here; anything substantial means a real return to Stage 3 — say so, and start
a fresh Build session rather than quietly turning the Ship session into one.

A random few tests failing with `EADDRINUSE`, different ones each run, is
usually not the branch: under WSL's mirrored networking Linux has only about
300 ephemeral ports, and tests that start servers use them up. Put
`sh .claude/scripts/private-net.sh` in front of the test command, in
`CLAUDE.md` or in the script it calls. The tests then have their own ports,
and no network but loopback.
