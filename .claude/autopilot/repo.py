"""Git, for the runner: one checkout, and the worktree a run works in."""

import re
import subprocess
from dataclasses import dataclass
from pathlib import Path

from shell import Stopped

DEFAULT = "origin/HEAD"


@dataclass
class Commit:
    sha: str
    message: str
    files: list

    @property
    def title(self):
        return f"{self.sha} ({self.message.splitlines()[0]})"

    @property
    def is_red(self):
        return self.message.startswith("Red:")

    @property
    def is_build(self):
        """Docs are part of the build only in a step's commit. The docs stage's
        own are for no step."""
        others = ("brief/", "plans/") if self.step else ("brief/", "plans/", "docs/")
        return any(not path.startswith(others) for path in self.files)

    @property
    def step(self):
        """The number on its `Step:` line, None without one."""
        found = re.search(r"^Step: *(\d+) *$", self.message, flags=re.MULTILINE)
        return int(found[1]) if found else None

    @property
    def test_change(self):
        """Why it edits tests, from its `Test-change:` line."""
        found = re.search(r"^Test-change: *(\S.*)$", self.message, flags=re.MULTILINE)
        return found[1] if found else ""


class Repo:
    def __init__(self, path):
        self.path = Path(path)

    def call(self, *args):
        return subprocess.run(
            ["git", *args], cwd=self.path, capture_output=True,
            encoding="utf-8", errors="replace",
        )  # fmt: skip

    def git(self, *args):
        done = self.call(*args)
        if done.returncode:
            raise Stopped(f"git {' '.join(args)} failed: {done.stderr.strip()}")
        return done.stdout.strip()

    def ok(self, *args):
        return self.call(*args).returncode == 0

    def read(self, ref, path):
        """The file as committed in ref, None if it isn't there."""
        done = self.call("show", f"{ref}:{path}")
        return None if done.returncode else done.stdout

    def has_branch(self, name):
        return self.ok("show-ref", "--verify", "--quiet", name)

    def default_branch(self):
        """Its name, without the remote's."""
        ref = self.git("symbolic-ref", "--short", f"refs/remotes/{DEFAULT}")
        return ref.removeprefix("origin/")

    def head(self):
        return self.git("rev-parse", "HEAD")

    def dirt(self):
        return self.git("status", "--porcelain")

    def worktrees(self):
        """Branch -> path, the main checkout first. A detached one is listed
        under its path."""
        found = {}
        for entry in self.git("worktree", "list", "--porcelain").split("\n\n"):
            lines = dict(line.partition(" ")[::2] for line in entry.splitlines())
            path = lines["worktree"]
            found[lines.get("branch", path).removeprefix("refs/heads/")] = Path(path)
        return found

    def main_checkout(self):
        """Where the autopilot keeps its logs, shared by every worktree."""
        return next(iter(self.worktrees().values()))

    def changed_since(self, start):
        """Files the commits after `start` touch."""
        return self.git("diff", "--name-only", "--no-renames", start, "HEAD").splitlines()

    def commits(self, commit_range):
        """The stream's own commits, oldest first: not what a merge brought."""
        log = self.git(
            "-c", "core.quotePath=false", "log", "--reverse", "--first-parent",
            "--no-merges", "--no-renames", "--name-only",
            "--format=%x00%h%x00%B%x00", commit_range,
        )  # fmt: skip
        fields = log.split("\0")[1:]
        return [
            Commit(sha, message.strip(), files.strip().splitlines())
            for sha, message, files in zip(fields[::3], fields[1::3], fields[2::3])
        ]

    def build_commits(self, plan):
        """Every commit since the plan was added that has more than briefs and
        plans in it."""
        added = self.git("log", "--diff-filter=A", "--format=%H", "-1", "--", plan)
        return [commit for commit in self.commits(f"{added}..HEAD") if commit.is_build]

    def own_committer(self):
        """Options for a commit by the branch's own committer, who may not be
        the one in the global config."""
        name, email = self.git("log", "-1", "--format=%cn%n%ce").splitlines()
        return ["-c", f"user.name={name}", "-c", f"user.email={email}"]

    def set_aside(self, branch, commit, patch):
        """Puts the worktree on `branch` at `commit`, clean. What that takes
        away goes to the file `patch`. Returns whether there was anything."""
        self.git("add", "--all")
        lost = self.call("diff", "--cached", "--binary", commit).stdout
        if lost:
            patch.write_text(lost, encoding="utf-8")
        self.git("checkout", "--quiet", "--force", "-B", branch, commit)
        return bool(lost)


def stream_ref(repo, slug):
    """Where the stream is now: its branch, or the default branch if it hasn't
    started."""
    if repo.has_branch(f"refs/heads/{slug}"):
        return slug
    if repo.has_branch(f"refs/remotes/origin/{slug}"):
        return f"origin/{slug}"
    return DEFAULT


def open_worktree(repo, slug):
    """The stream's worktree, beside the main checkout as the worktree skill
    has it. Created if it isn't there."""
    checkouts = repo.worktrees()
    main = next(iter(checkouts.values()))
    path = main.with_name(f"{main.name}-{slug}")
    used = checkouts.get(slug)
    if used == repo.path and used == path:
        raise Stopped(f"start the autopilot from {main}, not from the stream's own worktree")
    if used and used != path:
        raise Stopped(
            f"branch {slug} is checked out in {used}. The autopilot works in a "
            "worktree of its own: switch that checkout to another branch first"
        )
    if used and not path.is_dir():
        raise Stopped(f"{path} was deleted by hand: run `git worktree prune` first")
    if not used:
        ref = stream_ref(repo, slug)
        target = [slug] if ref == slug else ["--no-track", "-b", slug, ref]
        options, commit = target[:-1], target[-1]
        repo.git("worktree", "add", "--quiet", *options, str(path), commit)
    return Repo(path)
