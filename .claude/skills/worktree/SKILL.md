---
name: worktree
description: Use when the user wants to work on something in parallel with the current session, start a new work stream alongside this one, or explicitly mentions git worktrees. Sets up a sibling worktree + branch with a consistent naming convention and hands back the exact command to start a session there — does not and cannot open that second session itself.
---

# Set up a parallel worktree

## Scope boundary — read this first

This skill creates the worktree and branch. It cannot launch a second
terminal or a second `claude` session — Claude Code has no way to do
that. The last step is always handing the user a command to run
themselves, in a new terminal tab.

## Naming convention

Worktrees live as **sibling directories** to the main repo, never nested
inside it: for a repo checked out at `.../my-project`, a worktree for
slug `007-csv-export` goes at `.../my-project-007-csv-export`.

Get the repo's directory name with `basename "$(git rev-parse
--show-toplevel)"`, and the slug from what the user's working on (ask if
it's not obvious). The sdlc skill's `streams.sh` lists the briefs not
started yet: reuse one of those slugs if it fits and is ready; a new one takes
the next number, per the sdlc skill. One that is waiting for another stream
starts only stacked on it (below). Never reuse a slug that's in progress.

A not-started brief is already on the default branch, so base its branch
there: `git worktree add ../<repo-dir-name>-<slug> -b <slug> origin/HEAD`.
It opens at Stage 2, not Stage 1.

## Creating it

**New branch** (the common case — starting a new stream of work):

```
git worktree add ../<repo-dir-name>-<slug> -b <slug>
```

Branches from the current `HEAD` by default. If the current branch is
itself mid-work on something unrelated, ask which branch to base the new
one on (usually the default branch) rather than assuming.

**Stacked branch** (building on another stream that hasn't merged yet, when
its plan chose to sequence that way):

```
git worktree add ../<repo-dir-name>-<slug> -b <slug> <parent-slug>
```

Branch from the parent's committed state, so it needs at least the work
this stream builds on. The stacked stream can run Stages 1–3 alongside the
parent but doesn't ship first: its Stage 4 waits until the parent merges,
then rebases onto the default branch. Until then its diff against the
default branch includes the parent's work, which would confuse the
verifier and review.

**Existing branch** (resuming work someone/something already pushed):

```
git worktree add ../<repo-dir-name>-<slug> <existing-branch>
```

## After creating

Check `.claude/.bootstrapped` exists in the new worktree before reporting
anything. A worktree gets a fresh checkout of **tracked** files only, so an
untracked marker doesn't come along and the session you're about to hand
over will think the project is unconfigured and try to re-run bootstrap.

If it's missing, don't paper over it — the marker was never committed. Say
so, and get it onto the default branch the same way as anything else: a
branch, a commit, a PR, a merge. Once that's in, `git pull` in the main repo
and recreate the worktree. Bootstrap's Step 9 lands the marker via the setup
PR precisely so this doesn't come up; a missing marker means the project was
set up before that, or the PR was never merged.

Then report:
- The absolute path to the new worktree.
- The exact command to run next, in a new terminal: `cd <path> && claude`.
- That it's already fully set up — the marker and all tracked config are
  present, so the new session won't re-run bootstrap, and its own
  SessionStart check will report the new branch as Stage 1 (Brief), or
  Stage 2 (Plan) for a brief from the backlog.

## Cleanup

Once the branch is merged:

```
git worktree remove <path>   # from the main repo
git branch -d <slug>         # if you're done with the branch too
```

`git worktree list` shows everything currently active, from any worktree.
