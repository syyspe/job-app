---
slug: 073-stop-after-throw
date: 2027-01-01
needs: []
---

# A step that fails starts no more ads

Found while planning 072-run-progress-log.

## Problem

`mapLimit` (`agent/runner/lib/mapLimit.ts:16`) runs a step's ads through
parallel workers. When the work on one ad throws, the step fails at once, but
the other workers go on and start more ads.

For example, job-app answers 500 to one pre-screen verdict. The run reports the
pre-screen as failed and moves on to the fetch, while the remaining ads are
still being pre-screened and paid for. The report leaves them out, and their
progress lines come after `pre-screen failed`. Evaluation and `agent:eval` use
the same function.

## What done looks like

1. Once the work on one item has thrown, no further item starts.
2. The step is reported as failed only when the items already started have
   ended, so that none of its work overlaps the next step.
3. The error that is reported is still the first one thrown.

## Approach

Left to the plan. The fix most likely belongs in `mapLimit` alone.

## Out of scope

- Retrying the ad that failed.

## Open questions

- Should the report also count the ads that finished before the failure? Today
  a failed step has no report at all.

---

**Next stage:** run `/sdlc`.
