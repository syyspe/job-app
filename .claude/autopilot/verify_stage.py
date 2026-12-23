"""From a built branch to one that is proven, verified and reviewed.

The runner runs the plan's Proof commands, then two agents that didn't write
the code judge it. What fails goes back to the build session, and then all
three judge again. No verdict is recorded on the branch, so the next run asks
for them again.
"""

from agents import ask
from build_gates import matches
from build_stage import build, clean_up
from found import found_already, record_found
from gates import Result, branch_problem
from progress import Task
from proof import proof_gate
from repo import DEFAULT
from session import Session
from shell import Stopped
from skills import loaded_skills


def verify_stage(job, builder):
    """builder: the build session, which may not have been needed yet."""
    rounds = job.config["rework_rounds"]
    try:
        for done in range(rounds + 1):
            failed = judge(job)
            if not failed:
                return
            if done < rounds:
                build(job, Task(None, "rework", failed.problem), builder)
    finally:
        clean_up(job)
    raise Stopped(
        f"gate '{failed.gate}' still fails after {rounds} rounds of rework:\n{failed.problem}\n"
        "Settle these before the next run: it judges afresh, and may not find them again"
    )


def judge(job):
    """The first failure, None if the proof and both agents pass the branch.
    The proof goes first: it costs no agent."""
    tree = job.worktree
    base = tree.git("merge-base", DEFAULT, "HEAD")
    return (
        job.gates.first_failure("proof", [lambda: proof_gate(job)])
        or job.gates.first_failure("verify", [lambda: verify(job, base)])
        or job.gates.first_failure("review", [lambda: review(job, base)])
    )


def verify(job, base):
    report = judgement(job, Session(job.run, "verify", "verifier"), (
        f"Verify this branch against {job.plan}. Its base commit is {base}.{found_already(job)}"
    ))  # fmt: skip
    findings = bullets(report["findings"])
    problem = ""
    if report["verdict"] == "FAIL":
        problem = findings or "FAIL, without findings"
    return Result("the verifier's verdict", problem, output=f"{report['verdict']}\n{findings}")


def review(job, base):
    skills = ["review"]
    prompt = (
        f"Review this branch, built from {job.brief} and {job.plan}. Its base "
        f"commit is {base}. Load the `review` skill with the Skill tool and follow it."
        f"{found_already(job)}"
    )
    exposed = [
        path for path in job.worktree.changed_since(base)
        if matches(path, job.config["security_paths"])
    ]  # fmt: skip
    if exposed:
        skills.append("security-review")
        prompt += (
            " Then load the `security-review` skill the same way and follow it "
            "too, because the branch changes:\n" + "\n".join(exposed)
        )
    report = judgement(job, Session(job.run, "review", "autopilot-review"), prompt, skills)
    return Result(
        "no important findings", bullets(report["important"]),
        output=f"Skills: {', '.join(skills)}\nNits:\n{bullets(report['nits']) or 'None'}",
    )  # fmt: skip


def judgement(job, session, prompt, skills=()):
    """The session's report, once it changed nothing and loaded its skills.
    What it found that the stream didn't cause is recorded."""
    reports = [ask(session, prompt)]

    def unchanged():
        return Result("the agent changed nothing", changes(job))

    def loaded():
        missing = [name for name in skills if name not in loaded_skills(session.stream)]
        return Result("the skills are loaded", missing and (
            "load these with the Skill tool and follow them, reading their files "
            f"isn't enough: {', '.join(missing)}"
        ))  # fmt: skip

    def again(failed):
        clean_up(job)
        reports.append(ask(session, (
            f"Your report doesn't count yet:\n\n{failed.problem}\n\n"
            "Then judge the branch again and give the whole report."
        )))  # fmt: skip

    gates = [unchanged, loaded] if skills else [unchanged]
    job.gates.retry((session.stage, gates), again, job.config["gate_retries"])
    record_found(job, session.stage, reports[-1]["found"])
    return reports[-1]


def changes(job):
    tree = job.worktree
    problem = branch_problem(job) or tree.dirt()
    if not problem and tree.head() != job.start:
        problem = "there are new commits"
    return problem and (
        f"you changed the branch or the worktree, which is put back now. Change nothing:\n{problem}"
    )


def bullets(findings):
    return "\n".join(f"- {finding}" for finding in findings)
