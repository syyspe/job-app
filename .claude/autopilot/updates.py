#!/usr/bin/env python3
"""Follows a run's output and prints what is worth telling the user: a line
when the stage changes, and each failed gate.

    python3 .claude/autopilot/updates.py <file with run.py's output>

For a session that started the run in the background (the autopilot skill). On
output that is there already it prints only the latest update, so it can be
started again halfway. It ends when the run does.
"""

import re
import sys
import time

from config import STAGES

STAGE = re.compile(rf"^({'|'.join(STAGES)}): (?!ok: |FAILED: )")
FAILED = re.compile(r"^[\w -]+: FAILED: ")
END = "Used: "  # printed when a run finishes, stops or crashes
LOOK_SECONDS = 1


class Updates:
    """Picks the updates out of the lines, given in order."""

    def __init__(self):
        self.stage = ""

    def has(self, line):
        turn = STAGE.match(line)
        if not turn:
            return bool(FAILED.match(line))
        changed = turn[1] != self.stage
        self.stage = turn[1]
        return changed


def read_new(output):
    """The lines written since the last call. One still being written is left
    for the next."""
    start = output.tell()
    text = output.read()
    whole = text[: text.rfind(b"\n") + 1]
    output.seek(start + len(whole))
    return whole.decode(errors="replace").split("\n")


def tell(lines):
    for line in lines:
        print(line, flush=True)


def follow(output):
    updates = Updates()
    lines = read_new(output)
    tell([line for line in lines if updates.has(line)][-1:])
    while not any(line.startswith(END) for line in lines):
        time.sleep(LOOK_SECONDS)
        lines = read_new(output)
        tell(filter(updates.has, lines))


def main(path):
    try:
        with open(path, "rb") as output:
            follow(output)
    except OSError as err:
        print(f"{path}: {err.strerror}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
