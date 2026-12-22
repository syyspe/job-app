"""Commands the runner runs itself, and the exception that ends a run."""

import os
import re
import signal
import subprocess
import tempfile
import time
from collections import Counter
from contextlib import suppress
from pathlib import Path

from sandbox import SECRET_VARS

# Only there so that a hung test command can't hold a run forever.
COMMAND_MINUTES = 30
# A command told to stop gets this long before it is killed.
STOP_SECONDS = 5
# The exit code of a command the runner stopped, whatever it exited with: srt
# exits 0 on SIGTERM (README, fact 30).
STOPPED = -signal.SIGKILL
TAIL = 4000

# What a refusal looks like in a command's output (README, fact 23). A
# refused read looks like any missing file, so it can't be told.
REFUSALS = (
    "Read-only file system", "Operation not permitted",  # a write
    "CONNECT tunnel failed", "host is not on the allow list",  # a host
)  # fmt: skip
REFUSAL_LINES = 10
# What srt writes to its own stderr: with SRT_DEBUG set, a line per refused
# host (README, fact 29), and why it couldn't run the command at all.
LOG_MARK = "[SandboxDebug]"
REFUSED_HOST = re.compile(r"^\[SandboxDebug\] .*blocked to (\S+):\d+$", re.MULTILINE)
SRT_FAILED = re.compile(r"^(Error: |Process killed by signal).*", re.MULTILINE | re.DOTALL)
# npm asks a refused host again without end (README, fact 28). Other tools give
# up after a few tries.
LOOP_REFUSALS = 1000
LOOK_SECONDS = 1

# The run's Sandbox once preflight has written it, None when its runs aren't
# sandboxed. Set once per run, so that every project command is covered
# without each caller passing it on. The auth checks run before it is set.
_sandbox = None


def sandbox_commands(sandbox):
    """From now on, each command runs in sandbox, a Sandbox or None."""
    global _sandbox
    _sandbox = sandbox


def shell_program(command):
    """The program that runs a shell command, and its environment, None for
    the runner's own. In the sandbox it runs without the credentials."""
    if _sandbox is None:
        return ["sh", "-c", command], None
    env = {name: value for name, value in os.environ.items() if name not in SECRET_VARS}
    return ["srt", "--settings", str(_sandbox.srt), "-c", command], env


class Stopped(Exception):
    """The run can't go on. The message tells the user why."""


class Terminated(KeyboardInterrupt):
    """The user's stop, by SIGTERM. SIGKILL may follow within two seconds."""


def run_program(command, cwd):
    """Runs a program given as a list. Returns the CompletedProcess."""
    return subprocess.run(
        command, cwd=cwd, stdin=subprocess.DEVNULL, capture_output=True,
        encoding="utf-8", errors="replace",
    )  # fmt: skip


def stop(process):
    """Ends a command started in a session of its own, and all it started.
    SIGTERM first: srt then removes its placeholder files."""
    signal_group(process, signal.SIGTERM)
    with suppress(subprocess.TimeoutExpired):
        process.wait(STOP_SECONDS)
    signal_group(process, signal.SIGKILL)
    process.wait()


def signal_group(process, number):
    with suppress(ProcessLookupError):  # all of it has exited
        os.killpg(process.pid, number)


def refusal_note(output):
    """For a failed command: what in its output the sandbox may have refused,
    and what to change if the project needs it. "" if nothing."""
    if _sandbox is None:
        return ""
    lines = [line for line in output.splitlines() if any(text in line for text in REFUSALS)]
    if not lines:
        return ""
    return (
        "\n\nThe sandbox may have refused these:\n" + "\n".join(lines[:REFUSAL_LINES])
        + '\nIf the project needs them, add the host to "network" or the path to "writable" '
        "in .claude/autopilot/config.json."
    )  # fmt: skip


def srt_note(log):
    """For a failed command: what srt's log says about it, "" if nothing."""
    if failed := SRT_FAILED.search(log):
        return "\n".join(line for line in failed[0].splitlines() if not line.startswith(LOG_MARK))
    hosts = dict.fromkeys(REFUSED_HOST.findall(log))
    if not hosts:
        return ""
    return (
        f"The sandbox refused these hosts: {', '.join(hosts)}. If the project needs "
        'them, add them to "network" in .claude/autopilot/config.json.'
    )


def wait(process, log):
    """Waits for a command, at most COMMAND_MINUTES. Returns its exit code and
    why it has to be stopped, "" if it ended by itself."""
    deadline = time.monotonic() + COMMAND_MINUTES * 60
    while (left := deadline - time.monotonic()) > 0:
        with suppress(subprocess.TimeoutExpired):
            return process.wait(min(LOOK_SECONDS, left)), ""
        host, count = most_refused(read(log))
        if count >= LOOP_REFUSALS:
            return STOPPED, f"stopped: it kept asking for {host}, which the sandbox refuses"
    return STOPPED, f"killed after {COMMAND_MINUTES} minutes"


def most_refused(log):
    """The host srt refused most often, and how often."""
    counts = Counter(REFUSED_HOST.findall(log))
    return max(counts.items(), key=lambda item: item[1], default=("", 0))


def read(log):
    """By name: the command writes at the position of the file it shares with us."""
    return Path(log.name).read_text(encoding="utf-8", errors="replace")


def run_command(command, cwd):
    """Runs a shell command. Returns its exit code and the end of its output,
    with what the sandbox refused it if it failed."""
    # All of the command's output goes to stdout, so stderr has only srt's log.
    program, env = shell_program(f"exec 2>&1\n{command}")
    if _sandbox:
        env["SRT_DEBUG"] = "1"
    with tempfile.TemporaryFile() as output, tempfile.NamedTemporaryFile() as log:
        process = subprocess.Popen(
            program, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
            stdout=output, stderr=log, start_new_session=True,
        )  # fmt: skip
        try:
            exit_code, stopped = wait(process, log)
        finally:
            if process.poll() is None:
                stop(process)
        output.seek(0)
        text = output.read().decode(errors="replace").strip()
        refused = srt_note(read(log)) if exit_code else ""
    return exit_code, "\n".join(part for part in (text[-TAIL:], stopped, refused) if part)
