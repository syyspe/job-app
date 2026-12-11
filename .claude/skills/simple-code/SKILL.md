---
name: simple-code
description: Use whenever writing, editing, or refactoring code in any language (Stage 3 build) or reviewing a diff (Stage 4 review). Trigger before adding a new function, class, or file, and any time a function/file is growing or picking up a new parameter or nesting level.
---

# Simple Code

Write only what's needed to satisfy the current `plan.md`. Nothing extra
"for later," nothing defensive against inputs that can't occur, nothing
clever that a plainer version would express just as well.

## Red-Green-Refactor

The required workflow for any new behavior, not just bug fixes:

1. **Red** — write a failing test for the smallest next slice of behavior.
2. **Green** — write the minimum code to pass it. Resist adding anything
   the test doesn't require yet.
3. **Refactor** — simplify without changing behavior, re-running tests
   after each step.

`.claude/skills/sdlc/stages/3-build.md` turns this into commits: each step's
failing test is committed (`Red:`) before its code, so the order can be
checked afterwards.

## Limits

| Metric | Limit | When you hit it |
|---|---|---|
| Function length | ≤ 40 lines | Split it. |
| File length | ≤ 300 lines | Split it. |
| Parameters | ≤ 3 | A 4th means bundle related params into a struct/object — restructure, don't add a comment justifying it. |
| Nesting | ≤ 2 levels | Use a guard clause / early return instead of a 3rd level. |
| Cyclomatic complexity | ≤ 10 | Split the function. |

`npm run lint` enforces all five as errors (oxlint, configured in
`.oxlintrc.json`). Lengths are counted without blank lines and comments.
Test files (`*.test.ts`, `*.test.tsx`, `e2e/*.spec.ts`) are exempt from the
two length rules only; every other limit still applies to them.

Never suppress a limit or add a lint-disable to get past it — restructure
instead. Hitting a limit is a signal the unit is doing too much, not a
formatting problem.

## No defensive code

Don't handle inputs or states that can't occur given the caller and type
guarantees. Only validate at real boundaries: user input, external APIs,
file/network I/O. Trust internal code and framework guarantees everywhere
else.

Validation at those boundaries isn't defensive code. It's required, and the
`error-handling` skill sets how it fails.

## No cleverness over simplicity

Prefer the boring, obvious implementation. Avoid one-liners or
abstractions that trade readability for brevity. Three similar lines beat
a premature abstraction. Don't design for hypothetical future
requirements.

## Readability first

A reader should understand behavior from the code without re-deriving it.
Name things for what they mean, not how they're implemented.

## Self-check before finishing

- Does every function/file respect the limits above?
- Is there any handling for a case that can't actually happen?
- Is there a simpler version of this that reads just as fast?

## Project-specific additions

- **Signatures a dependency dictates are exempt from the parameter limit.**
  If a library or framework calls your function with a fixed arity and
  behaves differently with fewer parameters, match that signature. One
  example is Express error middleware, which must take
  `(err, req, res, next)` to be treated as an error handler. The exemption
  only covers the parameter count. The body still follows every other limit.
  It doesn't apply when you choose the signature, such as your own
  callbacks, or props you could bundle into an object.
  An exemption is a scoped `overrides` entry in `.oxlintrc.json` naming the
  file, never an inline lint-disable.
