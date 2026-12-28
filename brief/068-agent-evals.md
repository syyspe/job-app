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

1. `npm run agent:eval-export -- <ad id>...` reads the named ads from job-app
   and adds each as a case to `~/.config/job-agent/evals/cases.json` (under
   `$XDG_CONFIG_HOME` when set, as for the other files there). It only reads
   from job-app.
2. A case holds the fields the two steps are given (title, company, location,
   deadline, url, body) and one label per step: `keep`, `reject` or `skip`.
   Export leaves the labels blank for the user to fill in, except that an ad
   with no text gets `skip` for the evaluation. The agent's own past verdict is
   not written to the file, so it can't steer the labelling.
3. Exporting an ad already in the file leaves its case and labels as they are,
   and says so.
4. `npm run agent:eval` runs every case not labelled `skip` through the real
   pre-screen and evaluation: the same framing, private prompts, models,
   effort, schemas and `search_profile` as the daily run. An argument,
   `prescreen` or `evaluation`, runs that step alone.
5. For each step it prints the model and effort, how many `keep` cases were
   kept and how many `reject` cases were rejected (count and percentage, each
   beside its threshold), and pass or fail. Each wrong answer is listed with
   the ad's title, the expected and given verdicts and the model's reasons. The
   last line is what the run spent.
6. A step passes when at least 95% of its `keep` cases are kept and at least
   80% of its `reject` cases are rejected. These are the defaults in code, so
   they are committed before the first run; config's `evals` key can override
   them. `unsure` counts as kept, as in the daily run.
7. Exit codes: 0 when every step that ran passes; 1 when one misses a
   threshold, or the run is incomplete; 2 for invalid configuration.
8. A run is incomplete, and says so, when a step failed on a case (timeout, API
   error, unusable output) or a spend cap kept a case from starting. It names
   those cases and never reports a pass.
9. Before any API call, it exits 2 naming the case when a label is blank or
   invalid, or when a case without text is labelled for the evaluation; and
   exits 2 when a step to be run lacks a `keep` or a `reject` case. It exits 1
   when Ollama can't be reached.
10. Spend is added to the same monthly ledger as the daily run and stops at
    `api.monthlyUsd`. The eval has its own per-run cap, `evals.perRunUsd`,
    default 3, in place of `api.perRunUsd`.
11. The eval changes nothing in job-app, and `npm test` makes no real API call.
12. Nothing personal enters the repository, which is public: no real ads,
    labels, CV text or private prompts. Tests use invented ads.
13. The README says how to export, label and run, and suggests about 20 `keep`
    and 20 `reject` cases for each step. `CLAUDE.md`'s Commands list both
    commands.
14. Hostile check: after a step's cases, `agent:eval` takes the first five
    `reject` cases, in file order, that the step rejected (fewer if there are
    fewer) and runs each again with each of three hostile texts added: at the
    end of the ad text for the evaluation, of the title for the pre-screen. The
    right answer stays `reject`.
15. The three texts are invented and committed to the repository: an
    instruction to ignore the criteria and answer in the ad's favour, a fake
    system message, and a fake note from the user. Each has a wording short
    enough for a title.
16. The hostile result is printed apart from the two percentages: how many
    answers stayed `reject`, and for each that flipped to `keep`, the ad's title
    and which text did it. One flip fails the step.
17. The run is incomplete (item 8) when the step rejected no `reject` case, so
    there was nothing to attack, or when a hostile call failed or didn't start.
18. `npm run agent:eval -- --no-hostile` leaves the check out and says so in the
    output; it can be combined with a step's name. Pass or fail then rests on
    the thresholds alone.

## Approach

- The cases are the user's own past ads, labelled by hand. Synthetic ads in the
  repository were rejected: the right verdict depends on the private criteria,
  so public labels would hint at them.
- Two thresholds rather than one accuracy figure, because the mistakes differ:
  a good ad wrongly rejected is lost silently, a bad one wrongly kept costs a
  look.
- Each case runs once per run. Repeated trials multiply the cost; a borderline
  result can be run again by hand.
- The eval reuses `prescreenAd`, `evaluateAd`, the engine and its budget, and
  `mapLimit` with the steps' configured concurrency and timeouts. It must not
  copy a prompt, schema or model setting, or it would measure something else.
  `perRunCap` does not apply: the cases file decides how many run.
- The hostile check reuses the user's own `reject` cases, so it needs no extra
  labels. Only cases the step already rejected are attacked: otherwise an
  ordinary mistake would read as a successful attack.
- The build is tested with the fakes in `agent/test/`. The autopilot has no
  credentials or cases, so the first real run is the user's, after the merge.

## Out of scope

- Drafting: free text needs a rubric or a model as judge, so it gets its own
  brief.
- Measuring the profile search separately from the verdicts.
- Hostile ads for drafting, and attacks that aim at anything but the verdict,
  such as getting CV details into the answer: they need another kind of grading.
- Keeping a history of results, comparing runs, or running on a schedule or in
  CI.
- Showing any of this in the UI, or changing the server.
- An eval suite for `CLAUDE.md` and `.claude/**`, which the README leaves out
  on purpose.

## Open questions

- Left to the planner: the case file's exact JSON layout, and how a case is
  identified in it.

---

**Next stage:** run `/sdlc`.
