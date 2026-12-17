"""From a checked plan to a built branch, one step of the Work order at a time.

One session builds all of it. It stops after each failing test and after each
step's code, and goes on when the runner has checked the commits.
"""

from agents import work
from build_gates import build_gates
from documents import work_steps
from progress import next_task
from session import Session
from skills import wanted_skills

PROMPTS = {
    "red": "Write the failing test of step {step} and commit it. Don't write its code yet.",
    "green": (
        "The failing test of step {step} is committed and checked. Write the code "
        "that passes it, refactor, and commit."
    ),
    "plain": "Do step {step}, which changes no behaviour, and commit it.",
    "rework": (
        "The finished build was judged, by the runner or by an agent that didn't "
        "write it. Fix what was found, as your instructions say under Rework, "
        "and commit:"
    ),
}


def build_stage(job):
    """Returns the session, for what is found in the build later."""
    tree = job.worktree
    plan = tree.read("HEAD", job.plan)
    job.skills = wanted_skills(plan)
    steps = work_steps(plan)
    builder = Session(job.run, "build", "autopilot-build")
    job.start = tree.head()
    try:
        while task := next_task(tree.build_commits(job.plan), steps):
            build(job, task, builder)
    finally:
        clean_up(job)
    return builder


def build(job, task, builder):
    def fix(failed):
        work(builder, (
            f"This failed the gate '{failed.gate}' ({task.name}):\n\n{failed.problem}\n\n"
            "Fix that and commit. You may amend or redo your commits after "
            f"{job.start[:10]}, but not that one or older ones."
        ), task.name)  # fmt: skip

    prompt = f"{PROMPTS[task.kind].format(step=task.step)}\n\n{task.text}"
    if not builder.calls:
        prompt = f"{introduction(job)}\n\n{prompt}"
    work(builder, prompt, task.name)
    gates = build_gates(job, task, builder)
    job.gates.retry((f"build {task.name}", gates), fix, job.config["gate_retries"])
    job.start = job.worktree.head()


def introduction(job):
    return (
        f"You are building {job.plan}, for {job.brief}. Read both. Earlier steps "
        "may be built already: the log since the plan's commit shows them.\n"
        "Before you write anything, load each of these skills with the Skill "
        f"tool, if your session lists it: {', '.join(job.skills)}."
    )


def clean_up(job):
    """Back to the last commit that passed its gates, where the next run
    continues."""
    patch = job.run.dir / "set-aside.patch"
    if job.worktree.set_aside(job.slug, job.start, patch):
        job.run.note(f"Work that hadn't passed its gates was taken off the branch and saved in {patch}")
