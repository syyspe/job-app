#!/usr/bin/env python3
"""Takes a stream from its committed brief to an open PR, unattended.

    python3 .claude/autopilot/run.py 007-csv-export

Exits 0 when the PR is open, as a draft that the user reviews and merges, 1 when
the run stopped (it says why), 2 when it couldn't start. Running it again
continues from the last commit.
"""

import fcntl
import re
import signal
import sys
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import config
from build_stage import build_stage
from docs_stage import docs_stage
from finish import next_steps
from gates import GateLog
from plan_stage import plan_stage
from preflight import preflight
from repo import Repo
from sandbox import Sandbox
from session import Run
from shell import Stopped, Terminated
from ship import ship
from summary import write_run_summary
from sync import sync
from verify_stage import verify_stage

AUTOPILOT = Path(__file__).resolve().parent
UNDECIDED = """This project hasn't decided whether the autopilot runs sandboxed.
Run `/autopilot {slug}` to choose, or set "sandbox" in .claude/autopilot/config.json."""


@dataclass
class Job:
    """One run on one stream."""

    slug: str
    repo: Repo  # the checkout the autopilot was started from
    config: dict
    run: Run
    gates: GateLog
    worktree: Repo = None  # where the agents work, set by preflight
    start: str = None  # the last commit that passed its gates
    test: str = None  # the project's commands, from its CLAUDE.md
    lint: str = None  # None if it has no linter
    e2e: str = None  # None if it has no end-to-end tests
    building: bool = False  # code has landed, so the plan isn't checked again
    skills: list = None  # the ones the build has to load
    sandbox: Sandbox = None  # None when the runs aren't sandboxed

    @property
    def brief(self):
        return f"brief/{self.slug}.md"

    @property
    def plan(self):
        return f"plans/{self.slug}.plan.md"

    @property
    def found(self):
        """Problems the stream came across and didn't cause. Not there without any."""
        return f"brief/found-{self.slug}.md"


@contextmanager
def only_run(directory):
    """The lock goes when the process does, however it ends."""
    directory.mkdir(parents=True, exist_ok=True)
    with open(directory / "lock", "w", encoding="utf-8") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as err:
            raise Stopped("the autopilot is already running on this stream") from err
        yield


def execute(slug, settings):
    repo = Repo(AUTOPILOT.parent.parent)
    logs = repo.main_checkout() / ".autopilot/runs" / slug
    with only_run(logs):
        run_dir = logs / datetime.now().strftime("%Y-%m-%dT%H-%M-%S")
        run = Run(settings, run_dir)
        print(f"Logs: {run_dir}", flush=True)
        job = Job(slug, repo, settings, run, GateLog(run))
        ending = "Crashed. The terminal has the error."
        try:
            ending = next_steps(job, brief_to_pr(job))
        except Stopped as stop:
            ending = f"Stopped: {stop}"
            raise
        except KeyboardInterrupt:
            ending = "Stopped by the user."
            raise
        finally:
            write_run_summary(job, ending)
            used = run.meter.used
            print(f"Used: {used['turns']} turns, ${used['usd']:.2f}, {used['minutes']:.0f} min")
    print(f"\n{ending}")


def brief_to_pr(job):
    """Every stage in order. Returns the PR's address."""
    preflight(job)
    job.run.work_in(job.worktree, job.sandbox)
    if not job.building:
        plan_stage(job)
    builder = build_stage(job)
    sync(job)
    verify_stage(job, builder)
    sync(job)  # what merged meanwhile
    return ship(job, docs_stage(job))


def terminate(*_):
    """On SIGTERM, which Claude Code sends to stop a background task. Only the
    first counts: another must not cut off the run's ending."""
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    raise Terminated


def main(args):
    if len(args) != 1 or not re.fullmatch(r"[0-9]{3}-[A-Za-z0-9._-]+", args[0]):
        print("usage: python3 .claude/autopilot/run.py <slug, like 007-csv-export>", file=sys.stderr)
        return 2
    try:
        settings = config.load(AUTOPILOT / "config.json")
    except config.ConfigError as err:
        print(err, file=sys.stderr)
        return 2
    if "sandbox" not in settings:
        print(UNDECIDED.format(slug=args[0]), file=sys.stderr)
        return 2
    signal.signal(signal.SIGTERM, terminate)
    try:
        execute(args[0], settings)
    except Stopped as stop:
        print(f"\nStopped: {stop}\n\nTo continue, sort that out and run the same command again.")
        return 1
    except KeyboardInterrupt:
        print("\nStopped by the user. Run the same command again to continue.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
