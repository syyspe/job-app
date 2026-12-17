"""Brings the branch up to date with the default branch, so that what is
judged, documented and shipped is the code that will merge.

The branch is rebased, or merged into once it has been pushed: a rebase would
then need a forced push.
"""

from build_gates import green_tests, project_commands
from gates import command_gate
from repo import DEFAULT
from shell import Stopped


def sync(job):
    tree = job.worktree
    tree.git("fetch", "--quiet", "origin")
    if tree.ok("merge-base", "--is-ancestor", DEFAULT, "HEAD"):
        return
    pushed = tree.has_branch(f"refs/remotes/origin/{job.slug}")
    how = "merge" if pushed else "rebase"
    job.run.note(f"sync: {how} with the default branch")
    combine(tree, how)
    failed = job.gates.first_failure("sync", after_sync(job))
    if failed:
        tree.git("add", "--all")
        tree.git("reset", "--quiet", "--hard", job.start)
        raise Stopped(
            f"the branch works, but not together with the default branch: {failed.problem}\n"
            f"It is back where it was. In {tree.path}, run `git {how} {DEFAULT}` and fix that"
        )
    job.start = tree.head()


def combine(tree, how):
    # The branch's own committer, who may not be the one in the global config.
    name, email = tree.git("log", "-1", "--format=%cn%n%ce").splitlines()
    options = ["--no-ff", "--no-edit"] if how == "merge" else []
    done = tree.call(
        "-c", f"user.name={name}", "-c", f"user.email={email}", how, *options, DEFAULT
    )  # fmt: skip
    if done.returncode:
        conflicts = tree.git("diff", "--name-only", "--diff-filter=U")
        tree.call(how, "--abort")
        raise Stopped(
            f"the branch conflicts with the default branch:\n{conflicts or done.stderr.strip()}\n"
            f"In {tree.path}, run `git {how} {DEFAULT}` and resolve it"
        )


def after_sync(job):
    """The default branch may have brought other commands and dependencies."""
    tree = job.worktree
    job.test, job.lint, job.e2e = project_commands(tree, "HEAD")
    gates = green_tests(job, [])
    if setup := job.config["setup"]:
        gates.insert(0, lambda: command_gate("setup works", setup, tree.path))
    return gates
