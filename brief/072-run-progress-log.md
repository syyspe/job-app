---
slug: 072-run-progress-log
date: 2027-01-01
needs: []
---

# The daily run logs its progress as it goes

## Problem

`agent:run` prints everything at the end, from the finished report. A run that
is interrupted leaves no trace of how far it got.

That happened on 2026-12-31. The scheduled 20:00 run read the alert emails (the
mail watermark was written at 20:00:07), then stopped. Its log has only the
header line from `daily-run.sh`: no error, no summary. The cause is still
unknown, and the log can't help to find it. A manual run at 23:34 picked up the
waiting ads.

## What done looks like

1. `agent:run` prints a timestamped line when each step starts and when it
   finishes.
2. It prints a timestamped line for each ad it pre-screens, fetches or
   evaluates, so that the log shows which ad a run stopped on.
3. Each line is written when the thing happens, so an interrupted run's log
   ends where the run stopped.
4. The lines appear both in `logs/run-YYYY-MM-DD.log` and in the ad inbox's run
   panel, where a run started with Run now shows live progress.
5. The closing output stays as it is: the summary's sentences, the `Kept:`
   lines, the `summary:` line and the `api:` line. So does the summary email.

## Approach

One output for the log and the panel. Rejected: progress in the log file only.
It needs a way to tell scheduled runs from panel runs, and a panel run that
dies would still leave no trace.

The rest is left to the plan. To keep in mind: the panel reads the spend from
the `api:` line, and keeps the last 64 KiB of a run's output.

## Out of scope

- Finding out what stopped the 2026-12-31 run.
- The Valtiolle alert of 2026-12-31 that had no ads in it.
- Resuming or retrying an interrupted run.

## Open questions

- Should an ad's line come before the work on it, after it, or both? Requirement
  2 needs at least the one before.
- Should `daily-run.sh` also log the run's exit status, so that a killed
  `agent:run` can be told from a whole task that was stopped?
- `agent:collect`, `agent:evaluate` and `agent:draft` share code with the run.
  Do they get progress lines too, or stay as they are?

---

**Next stage:** run `/sdlc`.
