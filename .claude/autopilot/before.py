"""Before and after, for web proof: the named e2e tests run once more, on the
code the stream started from, so the page can show each screen as it was.

The old code is checked out in a worktree of its own, with the branch's e2e
files on top, since the tests that take the shots are usually new. Its other
tests stay as they were: a new one may import what the old code doesn't have,
and break the build the E2E command starts with. An e2e test that fails there
is expected: what it changes isn't built yet. Its shots up to the failure are
kept, and a screen it never reached is new.
"""

import tempfile

from build_gates import matches
from documents import project_command
from repo import DEFAULT, Repo
from shell import run_command
from web_proof import e2e_run

NOTE_LINES = 6


def show_before(entries, tree, settings):
    """Fills in each entry's before shots, by caption, and a note on what's
    missing. Returns the commit they were taken on, None if there was none
    to take them on."""
    head = tree.head()
    done = tree.call("merge-base", DEFAULT, head)
    base = done.stdout.strip()
    if done.returncode or base == head:
        return None
    folder = tempfile.mkdtemp(prefix="proof-before-")
    tree.git("worktree", "add", "--quiet", "--detach", folder, base)
    try:
        old = Repo(folder)
        if changed := e2e_changes(tree, base, settings, "d"):
            old.git("checkout", head, "--", *changed)
        if gone := e2e_changes(tree, base, settings, "D"):
            old.git("rm", "--quiet", "--", *gone)
        command = project_command(tree.read("HEAD", "CLAUDE.md"), "E2E")
        names = [entry.test for entry in entries]
        found, problem = run_old(old, command, settings["setup"], names)
        for entry in entries:
            fill(entry, found.get(entry.test), problem)
    finally:
        tree.git("worktree", "remove", "--force", folder)
    return base


def e2e_changes(tree, base, settings, kinds):
    """The e2e files the branch changes in those ways: git's --diff-filter
    letters, "d" for all but deleted, "D" for deleted. A moved file is both,
    so the old code runs the same e2e files as the branch, and a test's
    name matches the same places in both runs."""
    changed = tree.git("-c", "core.quotePath=false", "diff", "--name-only", "-z", "--no-renames",
                       f"--diff-filter={kinds}", base, "HEAD").split("\0")  # fmt: skip
    return [path for path in changed if path and matches(path, settings["e2e_files"])]


def run_old(old, command, setup, names):
    """The E2E run in the old tree: what it showed of the named tests, and
    why it showed nothing."""
    if setup:
        exit_code, output = run_command(setup, old.path)
        if exit_code:
            return {}, f"`{setup}` exited {exit_code} on the old code:\n{output[-2000:]}"
    return e2e_run(command, old.path, names)


def fill(entry, run, problem):
    """run: what the old code's run showed of the entry's test. Leaves
    entry.before None when it says nothing about its screens, so none is
    marked new."""
    if problem:
        entry.before_note = problem
        return
    if run is None:
        entry.before_note = "the run on the old code has no test of that name"
        return
    ok, shots, errors = run
    entry.before = dict(shots)
    if not ok:
        entry.before_note = "it failed on the old code, as expected before the change:\n" + first_lines(errors)


def first_lines(errors):
    """What failed, without Playwright's call log and code frame."""
    return "\n".join(errors.split("\nCall log:")[0].splitlines()[:NOTE_LINES]).strip()
