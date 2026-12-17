---
name: autopilot
description: Use when the user wants a brief or a planned stream built unattended by the autopilot, asks whether a brief is ready for it, or asks why an autopilot run stopped and how to continue. Also user-invocable as /autopilot <slug>. Checks that the brief can be built without anyone to ask, and gives the command that starts the run.
---

# Hand a brief to the autopilot

`.claude/autopilot/run.py` takes a committed brief to an open draft PR with no
person in the loop. You check the brief first, because nobody can be asked
afterwards. You don't start the run yourself unless the user asks you to: it
spends their money or usage window.

## 1. Find the stream

The slug is the argument, or the current branch, or else ask: `bash
.claude/skills/sdlc/streams.sh` lists the streams. No brief yet? Write it with
the user first (`.claude/skills/sdlc/stages/1-brief.md`). The autopilot never
writes one.

## 2. Check that the brief is ready

Read the brief, `CLAUDE.md` and the code the brief touches. Report only what
isn't right:

- **Each item of "What done looks like" can be checked.** Someone who only has
  the result can say yes or no. "Fast" or "handles errors well" can't be
  checked; "exits 1 and says which line" can.
- **No decision is left that only the user can make.** The planner settles an
  open question itself if one answer is clearly better, and otherwise stops
  the run. For each open question, and each gap you see, ask: would a wrong
  guess mean building the wrong thing? If so, the user answers it now.
- **It fits one PR.** Two features that could merge separately are two briefs.
- **It doesn't need files the autopilot may not change:** `.claude/`,
  `.github/`, `REVIEW.md`, or the Test, Lint and E2E commands in `CLAUDE.md`. Such
  work is done interactively.
- **Tests can show it.** Work whose result has to be looked at, such as a
  visual design, passes the gates without being right. Say so.
- **Related streams names every stream in flight that changes the same
  files**, and how the two fit together. Otherwise the run stops after the
  plan.

Fix what the user agrees to in the brief, and commit it. The autopilot reads
only commits.

## 3. Check the project, once

- `CLAUDE.md` has a real Test command, in backticks on the `- Test:` line.
- `.claude/autopilot/config.json`: `setup` installs the dependencies in a fresh
  worktree, if the project has any. `test_files` matches the project's tests,
  and tests don't share files with the code.
- If `CLAUDE.md` has an `E2E:` command, `setup` also installs its browser
  (`npx playwright install chromium`), and the tests start their own server
  rather than reusing one that's running.

The run checks the rest itself before it spends anything: logins, a clean
tree, passing tests, whether origin takes the branch.

## 4. Give the command

From the main checkout, in a terminal of its own, since it runs for minutes to
hours:

```
python3 .claude/autopilot/run.py <slug>
```

If the stream's branch is checked out there, switch to the default branch
first: the autopilot works in a worktree beside the checkout. Say what it may
cost at most (`run.usd` in `config.json`) and that it ends in a draft PR for
the user to read, with a proof page at `.autopilot/proof/<slug>.html`, or
stops and says why.

## When a run stopped

Read the newest `.autopilot/runs/<slug>/*/run.md`, then the last lines of
`gates.jsonl` next to it. The same command continues from the last commit that
passed its gates, once the cause is gone:

| It says | Do |
|---|---|
| an agent is `blocked` | Settle the question with the user, in the brief or the plan. Once code is built, don't renumber the plan's steps |
| a gate failed several times | Read the gate's output. Usually the brief or plan asks for something that doesn't fit the code |
| still fails after rework | Settle those findings by hand first. The next run judges afresh and may miss them |
| a limit was reached | Look at what used it up before raising it in `config.json` |
| usage window reached | Run it again after the reset |
| overlap with another stream | Wait for that one to merge, or settle it under Related streams |
| a proof command printed nothing, or the build is `blocked` on the Proof section | The section is wrong, and the build may not change it. Fix the commands in the plan so they show the program's output, commit, and run again |

Work that hadn't passed its gates is in `set-aside.patch` in the run's
directory. The stream can also be taken over by hand at any commit: `cd` to
its worktree and run `/sdlc`.

How the autopilot works and why: `.claude/autopilot/README.md`.
