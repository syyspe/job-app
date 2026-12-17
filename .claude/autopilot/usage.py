"""Turns, tokens and cost of a session, from what the CLI recorded.

The stream can't give this on its own: its `assistant` events carry a partial
output count. The transcripts under ~/.claude/projects/ have the final count
of each message, subagents' included. The result event has what was billed.
"""

import os
from pathlib import Path

import jsonl

# What a token costs relative to an input token. Only the ratios are fixed
# here: price() scales them to the billed amount, so no price list is needed,
# and a ratio that is out of date shifts cost between turns, never the total.
WEIGHTS = {
    "input": 1,
    "cache_write_5m": 1.25,
    "cache_write_1h": 2,
    "cache_read": 0.1,
    "output": 5,
}
# The models that differ from WEIGHTS["cache_read"].
CACHE_READ_WEIGHTS = {
    "claude-opus-5-5": 0.05,
    "claude-sonnet-5-5": 0.05,
    "claude-fable-5-1": 0.025,
    "claude-fable-5-2": 0.025,
}
BILLED_NAMES = {
    "input": "inputTokens",
    "cache_write_5m": "cacheCreationEphemeral5mInputTokens",
    "cache_write_1h": "cacheCreationEphemeral1hInputTokens",
    "cache_read": "cacheReadInputTokens",
    "output": "outputTokens",
}
# Written by the CLI itself, for an API error for example. Never billed.
SYNTHETIC = "<synthetic>"


def limit_tokens(usage):
    """Tokens that count towards a limit: everything except cache reads."""
    return (
        usage["input_tokens"]
        + usage["cache_creation_input_tokens"]
        + usage["output_tokens"]
    )


def read_turns(session_id, seen):
    """The session's turns whose message id isn't in `seen`, oldest first."""
    home = os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude"
    projects = Path(home) / "projects"
    turns = {}
    for path in [
        *projects.glob(f"*/{session_id}.jsonl"),
        *projects.glob(f"*/{session_id}/**/*.jsonl"),
    ]:
        for entry in jsonl.read(path):
            add_to_turns(turns, entry)
    new = [turn for turn in turns.values() if turn["message"] not in seen]
    return sorted(new, key=lambda turn: turn["at"])


def add_to_turns(turns, entry):
    """One message is spread over several lines, one per content block."""
    if entry.get("type") != "assistant" or entry["message"]["model"] == SYNTHETIC:
        return
    message = entry["message"]
    turn = turns.setdefault(
        message["id"],
        {
            "at": entry["timestamp"],
            "message": message["id"],
            "agent": entry.get("agentId"),
            "model": message["model"],
            "tools": [],
        },
    )
    turn["tools"] += [
        block["name"] for block in message["content"] if block["type"] == "tool_use"
    ]
    usage = message["usage"]
    turn["tokens"] = {
        "input": usage["input_tokens"],
        "cache_write_5m": usage["cache_creation"]["ephemeral_5m_input_tokens"],
        "cache_write_1h": usage["cache_creation"]["ephemeral_1h_input_tokens"],
        "cache_read": usage["cache_read_input_tokens"],
        "output": usage["output_tokens"],
    }


def billed(results):
    """Tokens and USD per model, over the result events of one call."""
    models = {}
    for result in results:
        for name, usage in result["model_usage_since_last_result"].items():
            model = models.setdefault(
                usage.get("canonicalModel", name),
                {"tokens": dict.fromkeys(WEIGHTS, 0), "usd": 0},
            )
            model["usd"] += usage["costUSD"]
            for kind, billed_name in BILLED_NAMES.items():
                model["tokens"][kind] += usage[billed_name]
    return models


def price(turns, models):
    """The turns with their cost, plus a line for whatever no turn explains.

    A message cut off by an interrupt is billed but never reaches the
    transcript. Its line has no message id, and makes the costs add up to the
    billed total.
    """
    lines = [{**turn, "usd": None} for turn in turns]
    for name, model in models.items():
        weight = weigh(model["tokens"], name)
        if not weight:
            continue
        rate = model["usd"] / weight
        rest = dict(model["tokens"])
        for line in [line for line in lines if line["model"] == name]:
            line["usd"] = weigh(line["tokens"], name) * rate
            rest = {kind: rest[kind] - line["tokens"][kind] for kind in rest}
        if any(rest.values()):
            usd = weigh(rest, name) * rate
            lines.append({"message": None, "model": name, "tokens": rest, "usd": usd})
    return lines


def weigh(tokens, model):
    cache_read = CACHE_READ_WEIGHTS.get(model, WEIGHTS["cache_read"])
    weights = {**WEIGHTS, "cache_read": cache_read}
    return sum(tokens[kind] * weight for kind, weight in weights.items())
