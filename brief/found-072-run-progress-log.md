# Found along the way — 072-run-progress-log

- `agent/runner/lib/mapLimit.ts:16`: when one item's work throws, the step
  fails at once, but the other workers go on and start more items. For example,
  if job-app answers 500 to one verdict, the remaining ads are still
  pre-screened and paid for while fetch runs, and the report leaves them out.
  (found in Plan)
