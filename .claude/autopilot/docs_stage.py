"""Brings docs/ in step with the code that will merge.

No agent is started when doc-check finds nothing and the plan expects nothing.
"""

from shlex import quote

from agents import work
from build_gates import changed_files, green_tests, new_commits
from build_stage import clean_up
from documents import sections
from gates import Result, branch_problem, command_gate
from session import Session
from shell import run_command

CANT_RUN = 2  # doc-check's exit code, for a project without docs among others


def docs_stage(job):
    """Returns what the PR says about the docs."""
    exit_code, output = run_command(doc_check(job), job.worktree.path)
    if exit_code == CANT_RUN:
        job.run.note("docs: skipped, doc-check can't run")
        return f"Not checked or updated. {output}"
    expected = sections(job.worktree.read("HEAD", job.plan)).get("Docs", "")
    if exit_code == 0 and expected.lower().startswith("none"):
        job.run.note("docs: nothing to do")
        return "Nothing to update: doc-check is clean, and the plan expects no change."
    try:
        return write_docs(job, output)
    finally:
        clean_up(job)


def write_docs(job, findings):
    writer = Session(job.run, "docs", "autopilot-docs")
    reports = [work(writer, (
        f"Bring the docs in step with this branch, built from {job.plan}. "
        f"doc-check says:\n\n{findings}"
    ))]  # fmt: skip

    def fix(failed):
        reports.append(work(writer, (
            f"This failed the gate '{failed.gate}':\n\n{failed.problem}\n\n"
            "Fix that and commit. You may amend or redo your commits after "
            f"{job.start[:10]}, but not that one or older ones. Then give the "
            "whole report again."
        )))  # fmt: skip

    job.gates.retry(("docs", docs_gates(job)), fix, job.config["gate_retries"])
    job.start = job.worktree.head()
    return reports[-1]["summary"]


def docs_gates(job):
    def committed():
        return Result("the docs are committed", branch_problem(job) or job.worktree.dirt())

    def alone():
        others = [
            path for path in changed_files(new_commits(job))
            if not path.startswith("docs/") and path != job.found
        ]  # fmt: skip
        return Result("only docs changed", others and (
            f"only files in docs/ may change, and {job.found}. Take these out of "
            "your commits:\n" + "\n".join(others)
        ))  # fmt: skip

    def in_step():
        return command_gate("doc-check is clean", doc_check(job), job.worktree.path)

    return [committed, alone, in_step, *green_tests(job, [])]


def doc_check(job):
    """The script of the checkout the autopilot runs from, like its config."""
    script = job.repo.path / ".claude/skills/document/doc-check.py"
    return f"python3 {quote(str(script))}"
