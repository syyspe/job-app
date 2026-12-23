---
slug: <slug>
date: <YYYY-MM-DD>
needs: []
---

# <Short title>

## Problem

What's wrong or missing today, and why it's worth fixing now. If you can't
say why now, that's a signal the answer is "later".

## What done looks like

Enumerate, don't prose — this is the list the plan gets checked against, and
the list review checks the merged diff against.

1. ...
2. ...

## Approach

How it'll work: interfaces, data flow, the decisions that matter. Note any
alternative you rejected and why, in a sentence — future you will otherwise
re-litigate it.

## Out of scope

What this deliberately does not cover. The cheapest place to stop scope
creep is here, before there's code to argue about.

## Related streams

Other work in flight that this touches or depends on, by slug, and how. The
plan checks for overlaps; naming the ones you already know about here is
cheaper. Delete if none.

A stream that has to merge before this one starts also goes in `needs` at the
top, by its whole slug: `needs: [007-csv-export]`.

## Open questions

What you don't know yet. Fine to leave open — the plan resolves them, or
records that they stayed open.

---

**Next stage:** run `/sdlc`.
