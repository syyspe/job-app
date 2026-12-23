"""The gates on one task of the build: a step's red, its green, a step
without a test, or rework."""

from fnmatch import fnmatchcase

from documents import project_command, sections, work_steps
from gates import Result, branch_problem, command_gate
from progress import rework_misfits
from shell import run_command
from skills import skills_not_loaded

# What decides how the agents' work is judged. A brief that needs these
# changed isn't work for the autopilot.
PROTECTED = (".claude/", ".github/", "brief/", "REVIEW.md")


def build_gates(job, task, builder):
    def skills():
        missing = skills_not_loaded(job.skills, builder.stream)
        return Result("the skills are loaded", missing and (
            f"load these with the Skill tool, reading their files isn't enough: "
            f"{', '.join(missing)}. Then correct what you wrote without them"
        ))  # fmt: skip

    def committed():
        return Result("everything is committed", branch_problem(job) or uncommitted(job))

    def fits():
        if task.kind == "rework":
            return Result("the commits are a fix", rework_problem(job))
        return Result("the commits are the step's", commit_problem(new_commits(job), task))

    def untouched():
        return Result("nothing protected changed", protected_changes(job))

    tests = red_tests if task.kind == "red" else green_tests
    return [skills, committed, fits, untouched, *tests(job)]


def red_tests(job):
    def touched():
        files = changed_files(new_commits(job))
        stubs = [path for path in files if not is_test(job, path)]
        problem = "" if len(stubs) < len(files) else (
            "the `Red:` commit has no test in it. Test files are those matching "
            + ", ".join(job.config["test_files"])
        )  # fmt: skip
        return Result("the red commit has a test", problem, output="\n".join(stubs))

    return [touched, lambda: red_gate(job), lambda: tidy_gate(job)]


def green_tests(job, commits=None):
    """commits: the ones to look for edited tests in, if not the new ones."""
    gates = [
        lambda: edited_tests_gate(job, new_commits(job) if commits is None else commits),
        lambda: command_gate("the tests pass", test_command(job), job.worktree.path),
    ]
    if job.lint:
        gates.append(lambda: command_gate("lint passes", job.lint, job.worktree.path))
    return [*gates, lambda: tidy_gate(job)]


def red_gate(job):
    command = test_command(job)
    exit_code, output = run_command(command, job.worktree.path)
    problem = ""
    if exit_code == 0:
        problem = (
            f"`{command}` passes, so the new test proves nothing. It has to fail "
            f"until the step's code exists, and that command has to run it:\n{output}"
        )
    elif exit_code < 0:
        problem = f"`{command}` didn't finish, which isn't a failing test:\n{output}"
    return Result(
        "the new test fails", problem,
        command=command, exit_code=exit_code, output=output,
    )  # fmt: skip


def tidy_gate(job):
    left = job.worktree.dirt()
    return Result("the commands leave the tree clean", left and (
        f"the setup, test or lint command left files behind; ignore them in .gitignore:\n{left}"
    ))  # fmt: skip


def edited_tests_gate(job, commits):
    """A test changes in its `Red:` commit. Later only with the reason."""
    edited = [
        commit for commit in commits
        if not commit.is_red and any(is_test(job, path) for path in commit.files)
    ]  # fmt: skip
    silent = [commit.title for commit in edited if not commit.test_change]
    reasons = [f"{commit.title}: {commit.test_change}" for commit in edited]
    return Result("no test was edited silently", silent and (
        "these commits change test files outside a `Red:` commit. Take the change "
        "back, or if the test was wrong, say why in a line `Test-change: <why>` in "
        "the commit's message:\n" + "\n".join(silent)
    ), output="\n".join(reasons))  # fmt: skip


def uncommitted(job):
    tree = job.worktree
    if dirt := tree.dirt():
        return f"commit what belongs to the step and remove the rest:\n{dirt}"
    if merges := tree.git("log", "--merges", "--oneline", f"{job.start}..HEAD"):
        return f"don't merge other branches into this one. Take these out:\n{merges}"
    return ""


def commit_problem(commits, task):
    strangers = [commit.title for commit in commits if commit.step != task.step]
    if strangers:
        return f"these need a line `Step: {task.step}` in the message:\n" + "\n".join(strangers)
    if task.kind == "red":
        if len(commits) != 1 or not commits[0].is_red:
            return (
                "there has to be exactly one new commit, with the failing test and "
                f"a subject that starts with `Red:`. There are {len(commits)}:\n"
            ) + "\n".join(commit.title for commit in commits)
        return ""
    reds = [commit.title for commit in commits if commit.is_red]
    if reds:
        return "only a failing test goes in a `Red:` commit:\n" + "\n".join(reds)
    if not any(commit.is_build for commit in commits):
        return f"step {task.step} isn't built: nothing was committed for it"
    return ""


def rework_problem(job):
    """A fix may be to the plan alone, such as an assumption it didn't note."""
    commits = new_commits(job)
    if not commits:
        return (
            "nothing was committed. If what was found is wrong, report `blocked` "
            "and say why"
        )
    steps = work_steps(job.worktree.read(job.start, job.plan))
    return "\n".join(rework_misfits(commits, steps))


def protected_changes(job):
    """Judged commit by commit: a later commit that undoes a change leaves it
    in the history."""
    tree = job.worktree
    files = changed_files(new_commits(job))
    problems = [path for path in files if path.startswith(PROTECTED) and path != job.found]
    problems += [path for path in files if path.startswith("plans/") and path != job.plan]
    before, now = (sections(tree.read(ref, job.plan) or "") for ref in (job.start, "HEAD"))
    if before["Work order"] != now.get("Work order"):
        problems.append(f"{job.plan}: its Work order. Note departures under Assumptions")
    if before.get("Proof") != now.get("Proof"):
        problems.append(f"{job.plan}: its Proof section")
    if project_commands(tree, "HEAD") != (job.test, job.lint, job.e2e):
        problems.append("CLAUDE.md: its Test, Lint and E2E commands")
    if not problems:
        return ""
    return "these may not change. Take them out of your commits:\n" + "\n".join(problems)


def project_commands(tree, ref):
    instructions = tree.read(ref, "CLAUDE.md") or ""
    return tuple(project_command(instructions, name) for name in ("Test", "Lint", "E2E"))


def test_command(job):
    """A step's test may be an end-to-end test, so both run."""
    return f"{job.test} && {job.e2e}" if job.e2e else job.test


def new_commits(job):
    return job.worktree.commits(f"{job.start}..HEAD")


def changed_files(commits):
    return list(dict.fromkeys(path for commit in commits for path in commit.files))


def is_test(job, path):
    return matches(path, job.config["test_files"])


def matches(path, patterns):
    return any(fnmatchcase(path, pattern) for pattern in patterns)
