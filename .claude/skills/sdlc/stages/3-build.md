# Stage 3 — Build

Implement the work order in `plans/<slug>.plan.md`.

- `simple-code` applies from the first line, not as a cleanup pass afterwards.
  `error-handling` applies the same way to anything that can fail, and
  `logging` to anything that logs. For UI work, `frontend-design` too, if the
  session lists it, following `CLAUDE.md`'s `UI:` line.
- If the implementation departs from the plan, update `plans/<slug>.plan.md`
  in the same commit as the code.

## Red, green, refactor — one work-order step at a time

Every step that changes behaviour, a bug fix or a feature, names its test
in the plan. For each such step, in order:

1. **Red.** Write the test and run it. Watch it fail on its assertion, for
   the reason the step expects. A failure from something else, such as an
   import error or a typo, hasn't tested anything yet. If the code under
   test doesn't exist, a stub with the new signature that does nothing may
   go in with the test, so it fails on the assertion and not on compiling.
   A test that passes before the code exists proves nothing: fix the test.
2. **Commit the red.** The test (and any stub) alone, with a subject
   starting `Red:` and the failing lines of that run in the message body.
3. **Green.** Write the least code that passes it. Don't edit the test to
   get there; if the test turns out to be wrong, say so in the next commit
   message.
4. **Refactor** with the tests green, then commit the code.

A step with no behaviour change (a pure refactor, config, docs) has no red
commit; its plan step says so. The commit order is the evidence: a test
written after the code passes on its first run and only agrees with the
code. Stage 4's `verifier` checks the order.

The stage ends at the last step's code commit. No verification command,
`verifier` or `/review` here — those are Stage 4.

Then hand off: `SKILL.md` "Handing off".
