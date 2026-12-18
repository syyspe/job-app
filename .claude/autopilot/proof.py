#!/usr/bin/env python3
"""Proof: what the change looks like when it runs.

The runner runs the commands and e2e tests of the plan's Proof section
itself, on the finished build, and writes what they printed and the
screenshots the tests took into one HTML page. No agent's word is taken for
it. By hand, for Stage 4, in the checkout it's run from:

    python3 .claude/autopilot/proof.py 007-csv-export

Exits 0 when every entry succeeded, 1 when one didn't, 2 when it couldn't
start. The page goes to .autopilot/proof/<slug>.html in the main checkout.
"""

import shutil
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path

import config
import page
from before import show_before
from documents import numbered, project_command, proof_entries, sections
from gates import Result
from repo import Repo
from shell import STOPPED, Stopped, refusal_note, shell_program, stop
from web_proof import show_tests

AUTOPILOT = Path(__file__).resolve().parent
GATE = "the proof commands and tests succeed"
PROOF_MINUTES = 5
KEEP = 20000  # characters of each output on the page; its end is kept


@dataclass
class Shown:
    """One entry of the plan's Proof section, and what running it showed."""

    number: int
    item: str  # what the brief says done looks like, for this entry
    command: str  # None for an e2e test, or when there's nothing to run
    test: str  # the e2e test's name, or None
    look_for: str
    exit_code: int = None
    stdout: str = ""
    stderr: str = ""
    shots: list = field(default_factory=list)  # (caption, data URI)
    problem: str = ""  # why the e2e test proves nothing
    before: dict = None  # caption -> data URI, on the old code; None if not compared
    before_note: str = ""  # why some of them are missing

    @property
    def failed(self):
        if self.test:
            return bool(self.problem)
        return self.command is not None and (self.exit_code != 0 or self.silent)

    @property
    def silent(self):
        """A command that printed nothing shows the reader nothing."""
        return not (self.stdout + self.stderr).strip()

    @property
    def outcome(self):
        """What running the command came to, in words."""
        if not self.failed:
            return "ran"
        if self.exit_code == 0:
            return "failed, printed nothing"
        return f"failed, exit {self.exit_code}"


def proof_gate(job):
    """Passes when every command exits 0 and prints something, and every e2e
    test passes with a screenshot. Writes the page into the run's logs and its latest copy."""
    tree = job.worktree
    shown, base = collect(tree, job.slug, job.config)
    if not shown:
        return Result(GATE, output=nothing_to_prove(tree, job.slug))
    pages = [job.run.dir / "proof.html", latest_page(job.repo, job.slug)]
    write(pages, job.slug, (tree.head(), base), shown)
    output = f"{summary(shown)}\n\nThe page: {pages[1]}"
    return Result(GATE, failures(shown, job.plan), output=output)


def collect(tree, slug, settings):
    """Runs each entry in the tree, the e2e tests in one run of the E2E
    command. The tree is put back as committed after the commands, so the
    tests see what was committed, and again after the tests. When they
    passed, they run again on the old code, for before shots. Returns the
    entries, and the old code's commit if they ran there."""
    plan = tree.read("HEAD", f"plans/{slug}.plan.md")
    brief = tree.read("HEAD", f"brief/{slug}.md") or ""
    done = numbered(sections(brief).get("What done looks like", ""))
    items = dict(item.split(". ", 1) for item in done)
    shown = []
    for number, command, test, look_for in proof_entries(plan):
        item = " ".join(items.get(str(number), "(the brief has no such item)").split())
        shown.append(Shown(number, item, command, test, look_for))
    tests = [entry for entry in shown if entry.test]
    try:
        for entry in shown:
            run(entry, tree.path)
        if tests:
            restore(tree)
            e2e = project_command(tree.read("HEAD", "CLAUDE.md") or "", "E2E")
            show_tests(tests, e2e, tree.path)
    finally:
        restore(tree)
    if not tests or any(entry.failed for entry in tests) or not settings["before_after"]:
        return shown, None
    return shown, show_before(tests, tree, settings)


def restore(tree):
    """Puts the tree back as committed. Ignored files, such as the E2E run's
    screenshots, stay."""
    tree.git("reset", "--quiet", "--hard")
    tree.git("clean", "--quiet", "--force", "-d")


def run(entry, cwd):
    """Fills in what the entry's command printed and its exit code, if it
    has one."""
    if entry.command is None:
        return
    program, env = shell_program(entry.command)
    process = subprocess.Popen(
        program, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True,
    )  # fmt: skip
    try:
        out, err = process.communicate(timeout=PROOF_MINUTES * 60)
        entry.exit_code = process.returncode
    except subprocess.TimeoutExpired:
        stop(process)
        out, err = process.communicate()
        entry.exit_code = STOPPED
        err += f"\nkilled after {PROOF_MINUTES} minutes".encode()
    entry.stdout = out.decode(errors="replace")[-KEEP:]
    entry.stderr = err.decode(errors="replace")[-KEEP:]


def failures(shown, plan):
    """The gate's problem, worded for the build session's rework."""
    failed = [entry for entry in shown if entry.failed]
    if not failed:
        return ""
    reports = [failure(entry) for entry in failed]
    return (
        f"the runner ran the commands and e2e tests of {plan}'s Proof section on "
        "the finished build, and these failed. Fix the code so they succeed. The Proof "
        "section may not change: if a command there is wrong, report blocked.\n\n"
        + "\n\n".join(reports)
    )


def failure(entry):
    if entry.test:
        return f"{entry.number}. e2e `{entry.test}`: {entry.problem[-2000:]}"
    if entry.exit_code == 0:
        return (
            f"{entry.number}. `{entry.command}` printed nothing. If the code should "
            "print something here, fix it. If the command hides the output, by capturing "
            "or comparing it, the Proof section is wrong: report blocked."
        )
    output = (entry.stderr or entry.stdout).strip()[-2000:]
    exited = f"{entry.number}. `{entry.command}` exited {entry.exit_code}"
    return f"{exited}:\n{output}{refusal_note(output)}"


def summary(shown):
    """A line per entry, for the PR."""
    lines = []
    for entry in shown:
        if entry.test:
            screens = ", ".join(name + new(entry, name) for name, _ in entry.shots)
            reason = entry.problem.split("\n")[0]
            verdict = f"failed: {reason}" if entry.failed else f"passed, screenshots: {screens}"
            look_for = f"Look for: {entry.look_for}"
            lines.append(f"{entry.number}. e2e `{entry.test}`: {verdict}. {look_for}")
            continue
        if entry.command is None:
            lines.append(f"{entry.number}. {entry.look_for}")
            continue
        lines.append(f"{entry.number}. `{entry.command}`: {entry.outcome}. Look for: {entry.look_for}")
    return "\n".join(lines)


def new(entry, name):
    """Marks a screen that the old code didn't show."""
    return " (new)" if entry.before is not None and name not in entry.before else ""


def nothing_to_prove(tree, slug):
    text = sections(tree.read("HEAD", f"plans/{slug}.plan.md")).get("Proof")
    return text or "The plan has no Proof section."


def write(paths, slug, commits, shown):
    """commits: the one proven, and the old code's, or None."""
    paths[0].parent.mkdir(parents=True, exist_ok=True)
    paths[0].write_text(page.render(slug, commits, shown), encoding="utf-8")
    for path in paths[1:]:
        path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(paths[0], path)


def latest_page(repo, slug):
    return repo.main_checkout() / ".autopilot/proof" / f"{slug}.html"


def by_hand(slug):
    """The same page from the checkout this runs in, for Stage 4."""
    tree = Repo(AUTOPILOT.parent.parent)
    if dirt := tree.dirt():
        raise Stopped(f"commit or stash first: the commands run on what is committed\n{dirt}")
    if tree.read("HEAD", f"plans/{slug}.plan.md") is None:
        raise Stopped(f"plans/{slug}.plan.md isn't committed here")
    shown, base = collect(tree, slug, config.load(AUTOPILOT / "config.json"))
    if not shown:
        print(nothing_to_prove(tree, slug))
        return 0
    path = latest_page(tree, slug)
    write([path], slug, (tree.head(), base), shown)
    print(f"{summary(shown)}\n\nThe page: {path}")
    return 1 if any(entry.failed for entry in shown) else 0


def main(args):
    if len(args) != 1:
        print("usage: python3 .claude/autopilot/proof.py <slug>", file=sys.stderr)
        return 2
    try:
        return by_hand(args[0])
    except (Stopped, config.ConfigError) as stop:
        print(stop, file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
