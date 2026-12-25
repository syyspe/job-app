---
slug: 068-agent-evals
date: 2026-12-25
needs: []
---

# Evals for the job search agent

## Problem

Nothing measures how good the agent's answers are. The unit tests replace the
model with fakes, so they check the runner and never a real answer. A change
to a prompt, a model or an effort level can make the pre-screen or the
evaluation worse without anyone noticing.

Noticed on 2026-12-25, when the AI work in this project was written up for the
profile corpus: the write-up had to say that the project has no evals.

## What done looks like

To be settled when this is picked up. At least:

1. A repeatable eval, started by hand, runs a fixed set of cases against the
   real model and reports how many pass, and which fail.
2. The pass thresholds are written down before the first run.
3. Nothing personal enters the repository, which is public: real ads, CV text
   and the private prompts stay outside it.

## Approach

Not decided. What is known:

- The three model steps are the pre-screen and the evaluation (Claude API) and
  drafting (sandboxed `claude -p`). `docs/subsystems/model-steps/README.md`
  describes them.
- The first two return a verdict, which code can grade against a label. A draft
  is free text and harder to grade.
- Real runs cost API credit, so an eval needs its own spend limit and stays
  out of `npm test`.

## Out of scope

- An eval suite for `CLAUDE.md` and `.claude/**`, which the README leaves out
  on purpose.

## Open questions

- Which steps to cover first, and whether drafting is included at all.
- Where the cases come from (labelled past ads, synthetic ads or both), and who
  labels them.
- How many cases, and how many trials of each.
- Whether to measure the profile search (does it find the right passage)
  separately from the verdicts.
- Whether hostile ads belong here, or the sandbox check's probe is enough.
- Whether eval spend counts towards `api.monthlyUsd`.

---

**Next stage:** run `/sdlc`.
