#!/usr/bin/env python3
"""Runs sessions for session.test.sh and prints what came of them.

drive.py <run dir> <limits, as JSON> <stage ...>

One send() per stage named; naming a stage again resumes its session, and
"new:<stage>" starts another session for it. The limits are generous unless
the JSON says otherwise: {"run": {...}, "build": {...}}.
With DRIVE_CTRL_C set, presses Ctrl-C half a second into the run.
"""

import json
import os
import signal
import sys
from pathlib import Path
from threading import Timer

sys.path.insert(0, str(Path(__file__).parent.parent))

import call
from config import STAGES
from session import Run, Session

GENEROUS = {"turns": 100, "usd": 10, "tokens": 1000000, "minutes": 5}

call.GRACE_SECONDS = 0.5
run_dir, limits, *sends = sys.argv[1:]
limits = json.loads(limits)
config = {
    "run": {**GENEROUS, **limits.get("run", {})},
    "stages": {stage: {**GENEROUS, **limits.get(stage, {})} for stage in STAGES},
}
run = Run(config, run_dir)
run.place = {"cwd": ".", "env": os.environ}
if os.environ.get("DRIVE_CTRL_C"):
    Timer(0.5, os.kill, (os.getpid(), signal.SIGINT)).start()

sessions = {}
for number, name in enumerate(sends, 1):
    stage = name.removeprefix("new:")
    if name != stage or stage not in sessions:
        sessions[stage] = Session(run, stage, f"autopilot-{stage}")
    outcome = sessions[stage].send(f"prompt {number}", step=str(number))
    print(f"{number}: {outcome.end}: {outcome.detail}")

used = run.meter.used
print(f"turns={used['turns']} usd={used['usd']:.8f} tokens={used['tokens']}")
log = Path(run_dir, "turns.jsonl")
lines = [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []
print(f"turn lines={len(lines)} usd={sum(line['usd'] for line in lines):.8f}")
for line in lines:
    who = line["message"] and (line["agent"] or "main")
    print(line["session"], line["step"], who, line["model"], line.get("tools"),
          line["tokens"]["output"], f"{line['usd']:.8f}")  # fmt: skip
