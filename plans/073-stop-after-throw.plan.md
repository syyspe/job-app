---
brief: brief/073-stop-after-throw.md
branch: 073-stop-after-throw
date: 2027-01-01
---

# A step that fails starts no more ads — Plan

## Context

`mapLimit` runs a step's ads through parallel workers and joins them with
`Promise.all`. When one worker rejects, `mapLimit` rejects at once, but the
others keep taking ads. The run then moves on while ads of the failed step are
still being sent to Claude and paid for.

The brief's open question, answered by the user on 2027-01-01: the report stays
as it is. A failed step still has no report, so the ads that finished before
the failure keep their stored verdicts but aren't in the email.

`mapLimit` is the only place to fix. Its callers, `runPrescreen`,
`runEvaluation` and `agent:eval`'s `askAll`, need no change. `runFetch` takes
its ads one at a time, so it doesn't have the problem.

## Affected files

- `agent/runner/lib/mapLimit.ts` — each worker catches what it throws, whether
  from `fn` or from `canStart`, and adds it to a shared `errors` array. The loop
  also requires `errors.length === 0`. Workers therefore never reject, so
  `Promise.all` waits for all of them; then `mapLimit` throws `errors[0]` if
  there is one. Signature and successful results are unchanged. The comment
  above the function states the new rule:

  ```ts
  const errors: unknown[] = []
  async function worker(): Promise<void> {
    try {
      while (errors.length === 0 && next < items.length && canStart()) {
        const index = next++
        results[index] = await fn(items[index])
      }
    } catch (err) {
      errors.push(err)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limits.limit, items.length) }, worker))
  if (errors.length > 0) throw errors[0]
  return results.slice(0, next)
  ```

  Not `Promise.allSettled`: it lists rejections in worker order, not in the
  order they were thrown.
- `agent/runner/lib/mapLimit.test.ts` — three tests, see Tests.
- `agent/runner/lib/dailyRun.progress.test.ts` — one test, see Tests.
- `agent/test/progressDemo.ts` — a second argument value, `failing`, for the
  Proof.

## Work order

1. `Stop after a throw`: change `mapLimit` as above — test: `mapLimit.test.ts`
   `once an item throws, no further item starts and the started ones end
   first`, `the error thrown first is the one reported`, `a canStart that
   throws waits for the started items too`; `dailyRun.progress.test.ts` `a
   failing pre-screen starts no further ad and ends before the fetch starts`
2. `Demo for the proof`: add `failing` to `progressDemo.ts` — test: none: no
   behaviour change

Step 2's `failing` run has five new ads from source `auto`, oldest first, and
`options.prescreen.config.concurrency = 3`. Every pre-screen that answers says
`not_promising`. By call order:

- ad 1 answers at once, and `fake.transitionFailsFor = 1` makes its dismissal a 500
- ad 2 answers after 1 s
- ad 3 throws `new CliError(1, 'a later error')` after 0.5 s
- ads 4 and 5 must never start

## Assumptions

- A failing step can now take as long as its slowest started ad, at most
  about `timeoutMs` (by default 2 minutes for the pre-screen, 5 for the
  evaluation) plus its job-app calls — that is brief item 2. Started calls
  aren't aborted: they are paid for already, and their verdicts are worth
  storing.
- Errors after the first are dropped, even if one is a bug and the first is a
  `CliError` — the brief asks for the first, and `Promise.all` drops them today.
- A `canStart` that throws counts as a throw like any other — it reads the
  spend ledger, which may be invalid, and the same overlap would follow.

## Tests

- New, in `mapLimit.test.ts`. Each records which items started and ended, and
  checks both as soon as `mapLimit` rejects, so that each fails on today's code:
  - `once an item throws, no further item starts and the started ones end
    first`: limit 2, four items; item 1 throws while item 2 is running. Started
    is 1 and 2; item 2 has ended.
  - `the error thrown first is the one reported`: limit 3; item 2 throws first,
    then item 1, and item 3 ends last. The error is item 2's, and item 3 has
    ended.
  - `a canStart that throws waits for the started items too`: limit 2; the
    third ask throws while item 2 is running. The error is `canStart`'s, item 2
    has ended and item 3 never started.
- New, in `dailyRun.progress.test.ts`: `a failing pre-screen starts no further
  ad and ends before the fetch starts`: concurrency 2, three ads, ad 1's
  dismissal answered with a 500 while ad 2 is still being pre-screened. Progress
  reads: ads 1 and 2 start, ad 2 `not_promising`, `pre-screen failed: …`,
  `fetch started`; no line for ad 3.
- Unchanged, and must pass as they are: `prescreenRun.test.ts`,
  `evaluationRun.test.ts`, `evalRun.test.ts` and `mapLimit.test.ts`'s two
  existing tests.
- Verification command: `npm test -- --maxWorkers=4`, `npm run lint`,
  `npm run build`, then `npx playwright test` (check ports 5173 and 3001
  first).

## Docs

- Update: `docs/subsystems/model-steps/README.md` — "One evaluation, end to
  end", item 1: once the work on one ad throws, `mapLimit` starts no more, waits
  for the started ones and throws the first error.
- Update: `docs/subsystems/runner/README.md` — "When a step fails": the step's
  started ads end before the next step starts, and ads that finished before the
  failure aren't in the summary.

## Proof

1. `node agent/test/progressDemo.ts failing | grep 'pre-screen ad'` — ads 1, 2
   and 3 start; ads 4 and 5 never do
2. `node agent/test/progressDemo.ts failing | grep -E 'pre-screen|fetch started'` —
   ad 2's `not_promising` comes before `pre-screen failed`, and `fetch started`
   after both
3. `node agent/test/progressDemo.ts failing | grep 'pre-screen failed'` — the
   500 on ad 1's transition, not `a later error`

---

**Next stage:** run `/sdlc`.
