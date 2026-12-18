"""Gates: what the runner checks between two turns of an agent."""

import json
from collections import Counter
from dataclasses import asdict, dataclass
from datetime import datetime, timezone

from shell import Stopped, refusal_note, run_command


@dataclass
class Result:
    """What a gate found.

    problem: what is wrong, worded for the agent that has to fix it. Empty
    when the gate passed.
    final: an agent can't fix this, so the run stops at once.
    """

    gate: str
    problem: str = ""
    final: bool = False
    command: str = None
    exit_code: int = None
    output: str = ""


def command_gate(gate, command, cwd):
    """Passes when the command exits 0."""
    exit_code, output = run_command(command, cwd)
    problem = ""
    if exit_code:
        problem = f"`{command}` exited {exit_code}:\n{output}{refusal_note(output)}"
    return Result(gate, problem, command=command, exit_code=exit_code, output=output)


def branch_problem(job):
    """What the agent did to the branch itself since job.start."""
    tree = job.worktree
    branch = tree.git("rev-parse", "--abbrev-ref", "HEAD")
    if branch != job.slug:
        return f"the worktree is on {branch}: work on {job.slug}"
    if not tree.ok("merge-base", "--is-ancestor", job.start, "HEAD"):
        return f"commit {job.start[:10]} is gone from the branch: leave it and older ones alone"
    return ""


class GateLog:
    """gates.jsonl, and a line in the run's timeline per gate."""

    def __init__(self, run):
        self.run = run
        self.results = []  # every (stage, Result), in order

    def add(self, stage, result):
        now = datetime.now(timezone.utc).isoformat(timespec="seconds")
        line = {"at": now, "stage": stage, "passed": not result.problem, **asdict(result)}
        with open(self.run.dir / "gates.jsonl", "a", encoding="utf-8") as log:
            log.write(json.dumps(line) + "\n")
        self.results.append((stage, result))
        self.run.note(f"{stage}: {'FAILED' if result.problem else 'ok'}: {result.gate}")

    def last(self, gate):
        """The gate's latest result."""
        return next(result for _, result in reversed(self.results) if result.gate == gate)

    def require(self, stage, result):
        """For a gate no agent can fix."""
        self.add(stage, result)
        if result.problem:
            raise Stopped(result.problem)

    def first_failure(self, stage, gates):
        for gate in gates:
            result = gate()
            self.add(stage, result)
            if result.problem:
                return result
        return None

    def retry(self, gates, fix, retries):
        """Runs the gates in order, and all of them again after each fix.
        `gates` is a stage name and its gates."""
        failures = Counter()
        while failed := self.first_failure(*gates):
            failures[failed.gate] += 1
            if failed.final:
                raise Stopped(failed.problem)
            if failures[failed.gate] > retries:
                raise Stopped(
                    f"gate '{failed.gate}' failed {failures[failed.gate]} times. "
                    f"The last time:\n{failed.problem}"
                )
            fix(failed)
