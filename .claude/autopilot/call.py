"""One `claude -p` process: copies its stream to the log, and interrupts it
when it runs past its tokens or minutes, or the usage window is reached."""

import json
import os
import signal
import subprocess
import tempfile
import time
from datetime import datetime
from threading import Timer

from shell import Terminated
from usage import SYNTHETIC, limit_tokens

# An interrupted session gets this long to send its result before it is killed.
GRACE_SECONDS = 30


class Call:
    def __init__(self, command, place, limits):
        """place: the cwd and env to run in."""
        self.command = command
        self.place = place
        self.limits = limits
        self.results = []
        self.result = None  # the last one, unless a new turn began after it
        self.turns = []  # message ids of the main session, cut-off ones included
        self.tokens = {}  # message id -> tokens counted towards the limit
        self.stopped = None
        self.window = ""
        self.timers = []

    def play(self, prompt, stream_path):
        started = time.monotonic()
        with (
            tempfile.TemporaryFile() as stdin,
            tempfile.TemporaryFile() as stderr,
            open(stream_path, "ab") as log,
        ):
            stdin.write(prompt.encode())
            stdin.seek(0)
            # Its own process group: Ctrl-C reaches only the runner, which
            # then interrupts the session and waits for its result.
            self.process = subprocess.Popen(
                self.command, **self.place, stdin=stdin, stdout=subprocess.PIPE,
                stderr=stderr, start_new_session=True,
            )  # fmt: skip
            self.after(self.limits["minutes"] * 60, self.stop, "minutes")
            try:
                self.follow_until_exit(log)
            finally:
                for timer in self.timers:
                    timer.cancel()
                self.kill()
            stderr.seek(0)
            self.stderr = stderr.read().decode(errors="replace")
        self.exit_code = self.process.returncode
        self.minutes = (time.monotonic() - started) / 60

    def follow_until_exit(self, log):
        try:
            self.follow(log)
        except Terminated:  # no time to wait for its result
            self.stopped = "interrupted"
            self.kill()
        except KeyboardInterrupt:
            self.stopped = None  # the user's stop outranks a limit's
            self.stop("interrupted")
            self.follow(log)

    def follow(self, log):
        for line in self.process.stdout:
            log.write(line)
            try:
                event = json.loads(line)
            except ValueError:
                continue  # cut short by a kill; the log still has it
            self.watch(event)
        self.process.wait()

    def watch(self, event):
        if event["type"] == "result":
            self.results.append(event)
            self.result = event
        elif event["type"] == "stream_event":
            self.count_main(event["event"])
        elif event["type"] == "assistant" and event["parent_tool_use_id"]:
            self.count(event["message"]["id"], event["message"])
        elif event["type"] == "rate_limit_event":
            self.check_window(event["rate_limit_info"])

    def count_main(self, event):
        """Partial messages come for the main session only."""
        if event["type"] == "message_start" and event["message"]["model"] != SYNTHETIC:
            self.result = None
            self.turns.append(event["message"]["id"])
            self.count(self.turns[-1], event["message"])
        elif event["type"] == "message_delta":
            self.count(self.turns[-1], event)

    def count(self, message_id, message):
        """A subagent's output is undercounted here until the call ends: its
        events carry a partial count."""
        self.tokens[message_id] = limit_tokens(message["usage"])
        if self.limit_tokens() >= self.limits["tokens"]:
            self.stop("tokens")

    def limit_tokens(self):
        return sum(self.tokens.values())

    def check_window(self, info):
        if info["status"] == "rejected":
            resets = datetime.fromtimestamp(info["resetsAt"]).astimezone()
            kind = info["rateLimitType"].replace("_", "-")
            self.window = f"{kind} usage window reached, resets {resets:%Y-%m-%d %H:%M %Z}"
            self.stop("usage-window")

    def stop(self, reason):
        if self.stopped:
            return
        self.stopped = reason
        self.process.send_signal(signal.SIGINT)
        self.after(GRACE_SECONDS, self.kill)

    def kill(self):
        """Takes the session's whole process group, commands it started too."""
        if self.process.poll() is None:
            os.killpg(self.process.pid, signal.SIGKILL)
            self.process.wait()

    def after(self, seconds, action, *args):
        timer = Timer(seconds, action, args)
        timer.daemon = True
        timer.start()
        self.timers.append(timer)
