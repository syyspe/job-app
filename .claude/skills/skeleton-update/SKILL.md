---
name: skeleton-update
description: Use when the user asks whether the skeleton this project was made from has a newer version, wants to update the project's process files (.claude/, the sdlc, hooks, skills, autopilot) from it, or asks what a skeleton version changed. Also user-invocable as /skeleton-update. Says how far behind the project is, then on request takes it to a newer version on a branch and opens one PR, asking before it overwrites or deletes anything the project made its own.
---

# Update the project from its skeleton

`.claude/skeleton.json` says which version of the skeleton this project was
made from or last updated to (`version`), and where the skeleton lives
(`source`). `update.py`, beside this file, does the mechanical part. Run it
from anywhere in the project:

```
python3 .claude/skills/skeleton-update/update.py <command> [version]
```

| Command | What it does |
|---|---|
| `status` | Fetches the skeleton's tags, and prints this repo's version, the newest one, and the changelog entries in between |
| `plan <v>` | Each file the skeleton changed between here and `<v>`, with what `apply` would do to it and why. Changes nothing |
| `apply <v>` | Does it, staged, and lists what is left to ask about |
| `check <v>` | Each skeleton file at `<v>` that the project neither has exactly as shipped nor claims nor declined |
| `finish <v>` | Writes `<v>` into the marker, but only once `check <v>` lists nothing |

The skeleton's tags are fetched as `refs/skeleton/v*`, so they never mix with
the project's own tags. Which files changed comes from git, between the two
tags. It never comes from the changelog.

## What happens to each file

| Class | When | `apply` |
|---|---|---|
| skip | skeleton-only (`skeleton_only`), declined by the project (`declined`), or the marker itself | nothing |
| merge | the project owns it (`project_owned`) | a three-way merge of the project's file with the skeleton's change. A clean merge is written. A conflict is an ask |
| copy | the project has it as the old version shipped it, or doesn't have it | takes the skeleton's |
| delete | the skeleton deleted it and the project's copy is as shipped, and none of the project's own files names it | deletes it |
| ask | anything else: the project changed a file the skeleton changed or deleted, has its own file where the skeleton adds one, still names a file the skeleton deletes, or has a file in a folder the skeleton removes | nothing |

`declined` lists files the project chose not to take from the skeleton. The
onboard (`/skeleton:onboard`, for a repo that had code before it took the
skeleton) writes it; a project made from the template has none.

## The flow

1. **Status.** Run `status` and show the user what it prints: how far behind
   the project is, and what each version changed. If the repo is up to date,
   or `update.py` stops (no marker, the skeleton itself, an untagged
   version), say so and stop. Updating is the user's call. Ask which version
   to go to (the newest, unless they say otherwise).
2. **Branch.** From the default branch, with a clean tree:
   `git switch -c skeleton-update-<version> origin/HEAD`.
3. **Claims, on the first update only.** If the marker has no
   `project_owned`, copy the list from the target version's marker
   (`git show refs/skeleton/v<version>:.claude/skeleton.json`). It holds
   the files bootstrap edits. Then run `check <local version>`. Each file
   it lists differs from what the skeleton shipped. Go through them with
   the user, one at a time:
   - A deliberate local difference is claimed: add its path to
     `project_owned`. The update merges into a claimed file, and doesn't ask
     about it again.
   - A difference that isn't deliberate is put back to what the skeleton
     shipped (`git show refs/skeleton/v<local>:<path>`), after asking.

   Commit this as its own commit, before `apply`.
4. **Plan, then apply.** Run `plan <version>`, show the user the summary
   (counts per class, every ask and merge by name), then run `apply
   <version>`.
5. **Asks.** Take each ask to the user, one at a time, with the two
   versions side by side (`git diff refs/skeleton/v<version> -- <path>`):
   - keep the project's file, and claim it on `project_owned`;
   - take the skeleton's (`git checkout refs/skeleton/v<version> --
     <path>`, or `git rm` for a delete);
   - merge the two by hand, and claim it.

   For "still named in": fix what names it, or keep the file and claim it.
   For a merge conflict: resolve it by hand, using the version's Updating
   note for the file (step 6).
6. **The changelog's notes.** For each version passed, oldest first, read
   its entry's Updating notes (`status` printed them):
   - **Merge by hand** says what a change to a project-owned file means.
     Check that the clean merges did that, and resolve the conflicts with
     it.
   - **Then** lists steps to run or check afterwards. Do each one, except
     setting `version` in `.claude/skeleton.json`: `finish` does that, and
     refuses a version that is already set.

   Ignore **Copy** and **Delete**. `apply` has already done what git says
   changed.
7. **Finish.** Run `finish <version>`. It refuses, listing what still
   differs, until every difference is either the skeleton's or claimed. Run
   the project's Test command from `CLAUDE.md`. Commit, then `git push -u
   origin skeleton-update-<version> && gh pr create`. The PR body lists:
   - the versions passed, by changelog entry;
   - every merge and every ask, with what was done about each;
   - what step 2 claimed;
   - the Then steps and what they showed.

`update.py` updates itself like any other skeleton file. A project from
before 2.0.0 has no copy of it. Copy this folder from the skeleton by hand,
then run the flow.

## Rules

- Never overwrite or delete a file the project changed without asking. The
  classes above make sure of that. Don't work around an ask with a manual
  copy.
- `finish` is the only way the marker's version moves. The version is only
  true once nothing differs.
- The update is process work, like any skeleton sync. It has no brief or
  plan. It ships as one PR, on its own branch.
