---
name: autopilot
description: Use when the user wants something built unattended by the autopilot - a new piece of work to write a brief for, or an existing brief or planned stream - or asks whether a brief is ready for it, or why an autopilot run stopped and how to continue. Also user-invocable as /autopilot <what to build> or /autopilot <slug>. Writes the brief with the user so that it can be built without anyone to ask, or checks one that exists, then offers to start the run and follows it.
---

# Hand a brief to the autopilot

`.claude/autopilot/run.py` takes a committed brief to an open draft PR with no
person in the loop. Everything that needs the user is settled in the brief
first, because nobody can be asked afterwards. A run spends the user's money
or usage window: never start one without a yes to that run.

## 1. Find the stream, or start one

- **A slug** (`007-csv-export`), or no argument on a stream's branch: that
  stream. With a committed brief, go to 3. Without one, write it as in 2, on
  that branch.
- **Anything else**: a new brief, about what the user typed if they typed
  something. `bash .claude/skills/sdlc/streams.sh` lists the streams; if one
  of its ready briefs is this work, offer that one instead.

## 2. Write a new brief

1. **The branch.** Work in the main checkout, on the default branch, with
   nothing uncommitted but `.claude/autopilot/config.json`. If it's otherwise,
   say what's in the way and ask. Take the next number and agree the slug, as
   the `sdlc` skill says, then
   `git checkout --no-track -b <slug> origin/HEAD`.
2. **The interview.** `.claude/skills/sdlc/stages/1-brief.md`, except its
   handoff. Read `CLAUDE.md` and the code the work touches first, and hold
   each answer against the list in 3 as it comes: ask on until a "done" item
   can be checked and a decision is made. If the work turns out not to suit
   the autopilot, say so at once and offer the regular process: the same
   branch and brief, with `/sdlc`.
3. **Open questions.** Go through them with the user. Each gets an answer, in
   the section it belongs to, or stays as `Left to the planner: <question>`,
   for one where any sensible answer will do.
4. **The project**, as in 4, so that nothing is left to do after the commit.
5. **Commit the brief alone**: `git add brief/<slug>.md`. It has met the list
   in 3 already, so don't check it again. Go to 5.

## 3. Check that the brief is ready

For a brief that exists, read it, `CLAUDE.md` and the code it touches. Report
only what isn't right:

- **Each item of "What done looks like" can be checked.** Someone who only has
  the result can say yes or no. "Fast" or "handles errors well" can't be
  checked; "exits 1 and says which line" can.
- **No decision is left that only the user can make.** The planner settles an
  open question itself if one answer is clearly better, or if it's marked
  `Left to the planner:`, and otherwise stops the run. For each open question,
  and each gap you see, ask: would a wrong guess mean building the wrong
  thing? If so, the user answers it now.
- **It fits one PR.** Two features that could merge separately are two briefs.
  Work that needs several streams is split first, interactively:
  `.claude/skills/sdlc/stages/1-split.md`.
- **The streams it needs have merged.** `streams.sh` shows a stream's unmet
  `needs`, and the run won't start on one that has any.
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

## 4. Check the project, once

- `CLAUDE.md` has a real Test command, in backticks on the `- Test:` line.
- `.claude/autopilot/config.json`: `setup` installs the dependencies in a fresh
  worktree, if the project has any. `test_files` matches the project's tests,
  and tests don't share files with the code.
- If the Test, E2E or `setup` command uses Docker Compose and `config.json`
  has no `cleanup`, suggest one: `docker compose down --volumes --rmi local`.
  The finished run shows it to the user, and doesn't run it. Check first that
  nothing fixes the Compose project's name: a `name:` in the compose file, or
  `COMPOSE_PROJECT_NAME` in a `.env` that `setup` copies. With a fixed name it
  would delete the user's own database, so leave it out.
- If `CLAUDE.md` has an `E2E:` command, `setup` also installs its browser
  (`npx playwright install chromium`), and the tests start their own server
  rather than reusing one that's running.

The run checks the rest itself before it spends anything: logins, a clean
tree, passing tests, whether origin takes the branch.

### The sandbox, the first time

If `config.json` has no `"sandbox"` key, the project hasn't decided whether
its runs are sandboxed, and `run.py` won't start until it has. Ask, as its
own question:

> Run this project's autopilot in a sandbox? Yes: the project's code (setup,
> tests, the agents' commands) can write only to the run's worktree and the
> caches you allow, can't read your credentials, and reaches only the hosts
> you list. It needs a few tools installed. No: it runs as you, with your
> files and network, as before.

On **native Windows**, don't ask: the sandbox runs on Linux, WSL2 and macOS
only. Say so, and write `"sandbox": false`.

On **no**, write `"sandbox": false`.

On **yes**:

1. Run `python3 .claude/autopilot/sandbox.py`. It prints what's missing and
   the line that installs it, or nothing.
2. Install what it names:
   - `srt`: run `npm i -g @anthropic-ai/sandbox-runtime` yourself, after
     asking.
   - bubblewrap, socat and ripgrep need `sudo`, which you can't type a
     password for. Give the user the line to run as `! <command>`:
     `sudo apt-get install bubblewrap socat ripgrep` (`sudo dnf install
     bubblewrap socat ripgrep`, `sudo pacman -S bubblewrap socat ripgrep`).
   - On Ubuntu 24.04 or later, bubblewrap may also need
     `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`.
   Run the check again until it prints nothing.
3. Write `"sandbox": true`, with the hosts the project's setup and tests
   need in `"network"`, and the caches they write outside the worktree in
   `"writable"`. Derive them from the stack, as bootstrap derives `setup`:
   - npm: `registry.npmjs.org`; cache `~/.npm`.
   - pip: `pypi.org`, `files.pythonhosted.org`; cache `~/.cache/pip`.
   - Playwright: `cdn.playwright.dev`,
     `playwright.download.prss.microsoft.com`; browsers in
     `~/.cache/ms-playwright`.
   - Anything else the tests call out to. A project with no dependencies
     gets `"network": []`, which means no network at all.

   Say plainly that a cache in `writable` is shared with the user's own
   work, and a run can write into it.

Either way, the change is left uncommitted in this checkout, which is where
`run.py` reads it. Tell the user to commit it on a branch with their next
PR, so the choice holds for everyone. Once it's committed with `true`, a
teammate's run without the tools stops and says what to install.

## 5. Offer to start the run

If the stream's branch is checked out in the main checkout, switch that to the
default branch first: the autopilot works in a worktree beside the checkout.
Then ask, as its own question, with `run.usd` from `config.json`:

> The brief is ready. Start the autopilot on `<slug>` now? It works for
> minutes to hours, costs at most <usd> USD, and ends in a draft PR for you to
> read. I'd run it in the background here and tell you how it goes. This
> session has to stay open.

**On no**, give the command, for a terminal of its own, from the main checkout:

```
python3 .claude/autopilot/run.py <slug>
```

It ends in the same PR and prints the steps left to the user, or it stops and
says why.

**On yes:**

1. Run that command with the Bash tool, in the background, from the main
   checkout. Not under Monitor: that ends after a while, and the run with it.
2. If there is a Monitor tool, follow the task's output file with it, for the
   30 minutes it allows:
   `python3 .claude/autopilot/updates.py <the task's output file>`.
   If it expires while the run goes on, start it again.
3. Tell the user how to stop the run: ask you to, or stop the background
   task. The same command continues it.

### While it runs

Pass each update on in one short line. A failed gate is normal: the runner
sends it back to the agent, and stops by itself if that doesn't help. Change
nothing in the stream meanwhile, neither its worktree nor its branch. The user
can go on with other work here.

### When it ends

Stop the Monitor if it's still going, and read the end of the output. By the
exit code:

- **0**: the PR is open. Give its address, the plan's Assumptions in a line
  each (`git show <slug>:plans/<slug>.plan.md`), since those are the decisions
  made without the user, and the next steps as printed, from trying the
  change to removing the worktree. The proof page is
  `.autopilot/proof/<slug>.html`. If the branch has `brief/found-<slug>.md`,
  list its entries, problems the change didn't cause, and offer to write briefs
  for the ones the user picks: in the stream's worktree, as the `sdlc` skill's
  "Problems found along the way" says. Then commit, and push to the PR once the
  user agrees.
- **1**: it stopped. Go on with the next section, unless the user stopped it.
- **2**: it didn't start. The output says what to settle, most often in
  `config.json`.

## When a run stopped

Read the newest `.autopilot/runs/<slug>/*/run.md`, then the last lines of
`gates.jsonl` next to it. Say why it stopped, and settle that with the user.
An answer goes into the brief or the plan, committed on the stream's branch, in
its worktree if it has one. The same command then continues from the last
commit that passed its gates. Ask before starting it again, as in 5.

What to do depends on the cause:

| It says | Do |
|---|---|
| an agent is `blocked` | Settle the question with the user, in the brief or the plan. Once code is built, don't renumber the plan's steps |
| a gate failed several times | Read the gate's output. Usually the brief or plan asks for something that doesn't fit the code |
| still fails after rework | Settle those findings by hand first. The next run judges afresh and may miss them |
| a limit was reached | Look at what used it up before raising it in `config.json` |
| usage window reached | Run it again after the reset |
| the stream is waiting for another | Merge that one first, or correct `needs:` in the brief |
| overlap with another stream | Wait for that one to merge, or settle it under Related streams |
| the project hasn't decided whether the autopilot runs sandboxed | Ask, as in "The sandbox, the first time" |
| the sandbox needs a tool that isn't installed | Install it as that section says, or set `"sandbox": false` |
| the sandbox refused, or may have refused, something | If the project needs the named host or path, add it to `network` or `writable` in `config.json`. If it doesn't, the code was doing something it shouldn't: settle it in the brief or the plan |
| a proof command printed nothing, or the build is `blocked` on the Proof section | The section is wrong, and the build may not change it. Fix the commands in the plan so they show the program's output, commit, and run again |

Work that hadn't passed its gates is in `set-aside.patch` in the run's
directory. The stream can also be taken over by hand at any commit: `cd` to
its worktree and run `/sdlc`.

How the autopilot works and why: `.claude/autopilot/README.md`.
