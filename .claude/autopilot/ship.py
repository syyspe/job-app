"""Pushes the branch and opens the PR. Only the runner does this, no agent."""

import json
import re

from repo import DEFAULT
from shell import Stopped, run_program
from summary import pr_body


def ship(job, docs):
    """docs: what the PR says about them. Returns the PR's address."""
    tree = job.worktree
    body = job.run.dir / "pr.md"
    body.write_text(pr_body(job, docs), encoding="utf-8")
    tree.git("push", "--quiet", "--set-upstream", "origin", job.slug)
    job.run.note("ship: pushed")
    target = tree.git("symbolic-ref", "--short", f"refs/remotes/{DEFAULT}")
    done = run_program(
        ["gh", "pr", "create", "--draft", "--head", job.slug,
         "--base", target.removeprefix("origin/"), "--title", title(job),
         "--body-file", str(body)],
        tree.path,
    )  # fmt: skip
    if done.returncode:
        raise Stopped(
            f"the branch is pushed, but the PR couldn't be opened: {done.stderr.strip()}\n"
            f"Its text is in {body}: you can open it by hand"
        )
    return done.stdout.strip()


def title(job):
    heading = re.search(r"^# +(.+)$", job.worktree.read("HEAD", job.brief), flags=re.MULTILINE)
    return heading[1].strip() if heading else job.slug


def pr_problem(job):
    """Following up on a PR isn't the autopilot's work. A closed one is no
    obstacle: the user may want another try."""
    done = run_program(
        ["gh", "pr", "list", "--head", job.slug, "--state", "all", "--json", "state,url"],
        job.repo.path,
    )  # fmt: skip
    if done.returncode:
        return f"`gh pr list` failed: {done.stderr.strip()}"
    found = [pr for pr in json.loads(done.stdout) if pr["state"] != "CLOSED"]
    return "\n".join(f"it has one already, {pr['state'].lower()}: {pr['url']}" for pr in found)


def push_problem(worktree, slug):
    """Asked before anything is spent: whether origin would take the branch."""
    done = worktree.call("push", "--dry-run", "--no-verify", "origin", slug)
    return done.stderr.strip() if done.returncode else ""
