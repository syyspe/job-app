"""From a committed brief to a committed plan that passed its gates and a
check by a separate agent.

A plan that is already committed, by an earlier run or by hand, isn't written
again, only checked.
"""

from agents import ask, work
from found import found_already, record_found
from gates import Result
from plan_gates import plan_gates, stray_work
from session import Session


def plan_stage(job):
    author = Session(job.run, "plan", "autopilot-plan")

    def fix(failed):
        work(author, (
            f"{job.plan} failed the gate '{failed.gate}':\n\n{failed.problem}\n\n"
            "Fix that and commit it as a new commit."
        ))  # fmt: skip

    job.start = job.worktree.head()
    try:
        if job.worktree.read("HEAD", job.plan) is None:
            work(author, f"Write {job.plan} for {job.brief}, and commit it.")
        gates = [*plan_gates(job), lambda: plan_check(job)]
        job.gates.retry(("plan", gates), fix, job.config["gate_retries"])
    finally:
        clean_up(job)


def plan_check(job):
    """A new session every time: it must not know the previous verdict."""
    checker = Session(job.run, "plan-check", "autopilot-plan-check")
    report = ask(checker, f"Check {job.plan} against {job.brief}.{found_already(job)}")
    record_found(job, checker.stage, report["found"])
    findings = "\n".join(f"- {finding}" for finding in report["findings"])
    if report["verdict"] == "PASS":
        return Result("the plan check", output=findings)
    return Result("the plan check", findings or "FAIL, without findings")


def clean_up(job):
    """Leaves the branch at a commit the next run can continue from."""
    commit = job.start if stray_work(job) else "HEAD"
    patch = job.run.dir / "set-aside.patch"
    if job.worktree.set_aside(job.slug, commit, patch):
        job.run.note(f"Unfinished work was taken out of the worktree and saved in {patch}")
