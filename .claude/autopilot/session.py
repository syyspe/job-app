"""Runs one agent as a `claude -p` session, within limits, and logs it.

    run = Run(config, run_dir)
    run.work_in(worktree, sandbox)
    build = Session(run, "build", "autopilot-build")
    outcome = build.send("Write the failing test for step 1.", step="1")
    outcome = build.send("Gate passed. Go to green.", step="1")

The first send() starts the session and the next ones resume it. Each returns
an Outcome; only end == "done" means the agent finished its turn by itself.
Limits cover every session of a stage together, and the whole run.
"""

import json
import os
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

import usage
from call import Call
from config import LIMITS
from reports import SCHEMAS

# Only the runner pushes and opens PRs. The rules miss `git -C . push` and the
# like, which no_push() catches.
DENIED_TOOLS = ("Bash(git push *)", "Bash(gh *)")
CLI_CAPS = {"error_max_turns": "turns", "error_max_budget_usd": "usd"}


@dataclass
class Outcome:
    """How a call ended.

    end: "done", the limit that was reached ("turns", "usd", "tokens",
    "minutes"), "usage-window", "interrupted" or "failed".
    result: the CLI's result event, None if it ended without one.
    """

    end: str
    detail: str = ""
    result: dict = None


@dataclass
class Meter:
    """What one stage, or the run, has used of its limits."""

    name: str
    limits: dict
    used: dict = field(default_factory=lambda: dict.fromkeys(LIMITS, 0))

    def left(self, kind):
        return self.limits[kind] - self.used[kind]

    def reached(self, kind):
        return f"{self.name} reached its limit: {self.limits[kind]} {kind}"


class Run:
    """What the sessions of one autopilot run share."""

    def __init__(self, config, run_dir):
        self.stages = config["stages"]
        self.dir = Path(run_dir)
        self.sessions = 0
        self.notes = []
        self.sandbox = None  # set by work_in()
        self.meter = Meter("run", config["run"])
        self.stage_meters = {
            stage: Meter(f"{stage} stage", limits)
            for stage, limits in self.stages.items()
        }
        self.dir.mkdir(parents=True, exist_ok=True)

    def note(self, text):
        """A line of the run's timeline, on the terminal and in run.md."""
        self.notes.append(f"{datetime.now():%H:%M:%S} {text}")
        print(text, flush=True)

    def work_in(self, worktree, sandbox):
        """Where the sessions run, a Repo, and their Sandbox, None for none.
        AUTOPILOT_RUN keeps the SessionStart hook from giving them its
        instructions for interactive sessions."""
        env = {**os.environ, "AUTOPILOT_RUN": "1", **no_push(worktree)}
        self.place = {"cwd": worktree.path, "env": env}
        self.sandbox = sandbox


def no_push(worktree):
    """Git settings that send a push to origin's address nowhere, however the
    command is written. Other addresses still work: the project's own tests
    may push to a scratch repo. Git skips this if the remote has a pushurl."""
    number = int(os.environ.get("GIT_CONFIG_COUNT", 0))
    return {
        "GIT_CONFIG_COUNT": str(number + 1),
        f"GIT_CONFIG_KEY_{number}": "url.agents-do-not-push://.pushInsteadOf",
        f"GIT_CONFIG_VALUE_{number}": worktree.git("remote", "get-url", "origin"),
    }


class Session:
    def __init__(self, run, stage, agent):
        self.run = run
        self.stage = stage
        self.agent = agent
        self.settings = run.stages[stage]
        self.meters = (run.stage_meters[stage], run.meter)
        self.id = str(uuid.uuid4())
        self.calls = 0
        self.seen = set()

    def send(self, prompt, step=None):
        for kind in LIMITS:
            if self.tightest(kind).left(kind) <= 0:
                return Outcome(kind, self.tightest(kind).reached(kind))
        if not self.calls:
            self.run.sessions += 1
            self.name = f"{self.run.sessions:02d}-{self.stage}"
        self.log_prompt(prompt)
        call = Call(
            self.command(),
            self.run.place,
            {kind: self.tightest(kind).left(kind) for kind in ("tokens", "minutes")},
        )
        self.calls += 1
        call.play(prompt, self.stream)
        outcome = self.outcome(call)
        self.record(call, step)
        return outcome

    @property
    def stream(self):
        return self.run.dir / f"{self.name}.stream.jsonl"

    def tightest(self, kind):
        return min(self.meters, key=lambda meter: meter.left(kind))

    def command(self):
        # The CLI counts both caps from zero on every call, so each call gets
        # what is left.
        command = [
            "claude", "-p", "--agent", self.agent,
            "--resume" if self.calls else "--session-id", self.id,
            "--max-turns", str(self.tightest("turns").left("turns")),
            "--max-budget-usd", f"{self.tightest('usd').left('usd'):.6f}",
            "--output-format", "stream-json", "--verbose",
            "--include-partial-messages", "--include-hook-events",
            "--forward-subagent-text",
            "--permission-mode", "auto", "--permission-prompts", "none",
            "--strict-mcp-config",
        ]  # fmt: skip
        for option in ("model", "effort"):
            if option in self.settings:
                command += [f"--{option}", self.settings[option]]
        if self.run.sandbox:
            command += ["--settings", str(self.run.sandbox.claude)]
        if self.agent in SCHEMAS:
            command += ["--json-schema", json.dumps(SCHEMAS[self.agent])]
        return [*command, "--disallowedTools", *DENIED_TOOLS]

    def outcome(self, call):
        result = call.result
        if call.stopped == "interrupted":
            return Outcome("interrupted", "stopped by the user", result)
        # A session that finished before the stop reached it is still done. Its
        # exit code doesn't say so: the interrupt can hit it on the way out.
        if result and not result["is_error"]:
            return Outcome("done", "", result)
        end = call.stopped or CLI_CAPS.get(result and result["subtype"], "failed")
        if end in LIMITS:
            return Outcome(end, self.tightest(end).reached(end), result)
        if end == "usage-window":
            return Outcome(end, call.window, result)
        return Outcome(end, failure(call, result), result)

    def record(self, call, step):
        """Adds the call to the meters and its turns to turns.jsonl."""
        models = usage.billed(call.results)
        spent = {
            "turns": len(call.turns),
            "usd": sum(model["usd"] for model in models.values()),
            "tokens": call.limit_tokens(),
            "minutes": call.minutes,
        }
        if models:
            spent["tokens"] = sum(
                count
                for model in models.values()
                for kind, count in model["tokens"].items()
                if kind != "cache_read"
            )
        for meter in self.meters:
            for kind in LIMITS:
                meter.used[kind] += spent[kind]
        turns = usage.read_turns(self.id, self.seen)
        self.seen.update(turn["message"] for turn in turns)
        with open(self.run.dir / "turns.jsonl", "a", encoding="utf-8") as log:
            for line in usage.price(turns, models):
                line = {"session": self.name, "step": step, **line}
                log.write(json.dumps(line) + "\n")

    def log_prompt(self, prompt):
        now = datetime.now(timezone.utc).isoformat(timespec="seconds")
        path = self.run.dir / f"{self.name}.prompt.md"
        with open(path, "a", encoding="utf-8") as log:
            log.write(f"<!-- prompt {self.calls + 1}, {now} -->\n{prompt}\n\n")


def failure(call, result):
    if result:
        reasons = result.get("errors") or [result.get("result") or ""]
        if any(reasons):
            return "; ".join(reasons)
    return call.stderr.strip()[-2000:] or f"claude exited with {call.exit_code}"
