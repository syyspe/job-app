"""What has to hold before an agent is started. No agent can fix any of it."""

import subprocess

from build_gates import (
    edited_tests_gate,
    green_tests,
    project_commands,
    red_gate,
    tidy_gate,
)
from documents import placeholders, work_steps
from gates import Result, command_gate
from progress import next_task
from repo import DEFAULT, open_worktree, stream_ref
from sandbox import missing_problem, write_policy
from shell import Stopped, sandbox_commands
from ship import pr_problem, push_problem

STAGE = "preflight"
MARKER = ".claude/.bootstrapped"
STREAMS = ".claude/skills/sdlc/streams.sh"


def preflight(job):
    """Checks the stream and leaves it checked out in job.worktree."""

    def require(result):
        job.gates.require(STAGE, result)

    require(command_gate("claude is logged in", "claude auth status", job.repo.path))
    require(command_gate("gh is logged in", "gh auth status", job.repo.path))
    if job.config["sandbox"]:
        require(Result("the sandbox can run", missing_problem()))
    require(Result("the stream has no PR", pr_problem(job)))
    require(Result("the remote is readable", remote_problem(job.repo)))
    require(Result("the brief is ready", brief_problem(job)))
    require(Result("the streams it needs are done", needs_problem(job)))
    worktree = open_worktree(job.repo, job.slug)
    require(Result("the worktree is clean", dirt_problem(worktree)))
    require(Result("origin takes the branch", push_problem(worktree, job.slug)))
    job.sandbox = write_policy(job.config, worktree, job.run.dir)
    sandbox_commands(job.sandbox)
    job.run.note(f"sandbox: on, policy in {job.sandbox.srt}" if job.sandbox else "sandbox: off")
    job.test, job.lint, job.e2e = project_commands(worktree, "HEAD")
    if not job.test:
        raise Stopped("CLAUDE.md has no test command: fill in its `- Test:` line")
    if job.config["setup"]:
        require(command_gate("setup works", job.config["setup"], worktree.path))
    job.worktree = worktree
    for gate in starting_point(job):
        require(gate())


def starting_point(job):
    """What the project's own commands have to say before an agent adds to it."""
    tree = job.worktree
    if tree.read("HEAD", job.plan) is None:
        return green_tests(job, [])
    commits = tree.build_commits(job.plan)
    job.building = bool(commits)
    task = next_task(commits, work_steps(tree.read("HEAD", job.plan)))
    if job.building and task and task.kind == "green":
        return [
            lambda: edited_tests_gate(job, commits),
            lambda: red_gate(job),
            lambda: tidy_gate(job),
        ]
    return green_tests(job, commits)


def remote_problem(repo):
    if not repo.ok("remote", "get-url", "origin"):
        return "there is no remote named origin, and the autopilot ends in a PR"
    repo.git("fetch", "--quiet", "origin")
    if not repo.ok("rev-parse", "--verify", "--quiet", DEFAULT):
        return "origin's default branch isn't known here: run `git remote set-head origin --auto`"
    return ""


def brief_problem(job):
    ref = stream_ref(job.repo, job.slug)
    if job.repo.read(ref, MARKER) is None:
        return f"{MARKER} isn't committed on {ref}: run /bootstrap, and merge its PR"
    brief = job.repo.read(ref, job.brief)
    if brief is None:
        return f"{job.brief} isn't committed on {ref}"
    template = (job.repo.path / "brief/TEMPLATE.md").read_text(encoding="utf-8")
    left = placeholders(brief, template)
    if left:
        return f"{job.brief} still has template text:\n" + "\n".join(left)
    return ""


def needs_problem(job):
    """What the stream waits for: streams.sh ends its line with it."""
    done = subprocess.run(
        ["bash", STREAMS], cwd=job.repo.path, capture_output=True, encoding="utf-8"
    )
    if done.returncode:
        return f"{STREAMS} exited {done.returncode}:\n{done.stderr}"
    lines = [line.split("\t") for line in done.stdout.splitlines()]
    last = next((fields[-1] for fields in lines if fields[0] == job.slug), None)
    if last is None:
        return f"{STREAMS} doesn't list {job.slug}"
    if last.startswith("waiting for"):
        return f"{job.slug} is {last}. Merge that first, or correct `needs:` in {job.brief}"
    return ""


def dirt_problem(worktree):
    dirt = worktree.dirt()
    return dirt and f"commit or discard these in {worktree.path}:\n{dirt}"
