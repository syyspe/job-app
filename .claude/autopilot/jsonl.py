"""Reads a file with one JSON object per line."""

import json


def read(path):
    """Not with splitlines(): that also splits at characters such as U+2028,
    which JSON allows inside a string and the CLI writes there."""
    with open(path, encoding="utf-8") as file:
        return [json.loads(line) for line in file]
