"""What a run tells the user afterwards: the PR's body, and run.md."""

from collections import Counter

import jsonl
from build_gates import test_command
from documents import affected_paths, sections, shared_paths
from found import found_entries
from proof import GATE
from repo import DEFAULT

UNSANDBOXED = 'This run was not sandboxed (`"sandbox": false` in `.claude/autopilot/config.json`).'


def pr_body(job, docs):
    tree = job.worktree
    plan = tree.read("HEAD", job.plan)
    done = sections(tree.read("HEAD", job.brief)).get("What done looks like", "")
    parts = {
        "What done looks like": done,
        "Assumptions": sections(plan).get("Assumptions", "The plan has no such section."),
        "Changed, but not in the plan's Affected files": unplanned(job, plan),
        "Verifier": job.gates.last("the verifier's verdict").output,
        "Review": job.gates.last("no important findings").output,
        "Proof": job.gates.last(GATE).output,
        "Docs": docs,
        "Found along the way, not caused by this change": found_entries(job),
        "Gates": f"`{test_command(job)}` passes on {tree.head()[:10]}.\n\n{gate_table(job.gates)}",
        "Cost": f"{cost_table(job.run)}\n\n{earlier_runs(job)}",
    }
    intro = (
        f"Built by the autopilot from `{job.brief}` and `{job.plan}`, "
        "with no person in the loop. Nobody has read this code yet."
    )
    if not job.sandbox:
        intro += f"\n\n{UNSANDBOXED}"
    return "\n\n".join([intro, *(f"## {name}\n\n{text}" for name, text in parts.items() if text)])


def unplanned(job, plan):
    tree = job.worktree
    planned = affected_paths(plan)
    changed = tree.changed_since(tree.git("merge-base", DEFAULT, "HEAD"))
    others = [
        path for path in changed
        if path not in (job.brief, job.plan, job.found)
        and not path.startswith("docs/") and not shared_paths([path], planned)
    ]  # fmt: skip
    return "\n".join(f"- `{path}`" for path in others) or "None"


def gate_table(gates):
    """A row per stage. A gate that failed was passed later, or there would
    be no PR."""
    passed, failed = Counter(), {}
    for stage, result in gates.results:
        failures = failed.setdefault(stage, Counter())
        if result.problem:
            failures[result.gate] += 1
        else:
            passed[stage] += 1
    rows = [
        (stage, passed[stage], ", ".join(f"{gate} ({n}x)" for gate, n in failures.items()))
        for stage, failures in failed.items()
    ]
    return table(("Stage", "Passed", "Failed on the way"), rows)


def cost_table(run):
    meters = [meter for meter in run.stage_meters.values() if meter.used["turns"]]
    rows = [
        (
            meter.name, meter.used["turns"], f"{meter.used['tokens']:,}",
            f"{meter.used['minutes']:.0f}", f"{meter.used['usd']:.2f}",
        )
        for meter in [*meters, run.meter]
    ]  # fmt: skip
    return table(("", "Turns", "Tokens", "Minutes", "USD"), rows) + (
        "\n\nTokens are without cache reads. USD is list price, also on a subscription."
    )


def earlier_runs(job):
    """What this run continued from was paid for by those."""
    logs = [
        path for path in job.run.dir.parent.glob("*/turns.jsonl")
        if path.parent != job.run.dir
    ]  # fmt: skip
    if not logs:
        return "This was the only run."
    usd = sum(line["usd"] or 0 for path in logs for line in jsonl.read(path))
    return f"Earlier runs on this stream: {len(logs)}, {usd:.2f} USD in all, not in the table."


def table(head, rows):
    lines = [head, ["---"] * len(head), *rows]
    return "\n".join(f"| {' | '.join(map(str, line))} |" for line in lines)


def write_run_summary(job, ending):
    timeline = "\n".join(f"- {line}" for line in job.run.notes)
    text = (
        f"# {job.slug}\n\n{ending}\n\n## Cost\n\n{cost_table(job.run)}\n\n"
        f"## Timeline\n\n{timeline}\n"
    )
    (job.run.dir / "run.md").write_text(text, encoding="utf-8")
