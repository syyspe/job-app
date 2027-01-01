"""Reads and checks config.json: the limits for a run and for each stage.

gate_retries is how often an agent may try again after the same gate failed.
rework_rounds is how often a built branch may go back to the build agent for
what the verifier or the review found.
setup is a command that makes a fresh worktree able to run the tests, such as
"npm ci"; it runs at the start of every run, and may be empty.
cleanup is a command that takes away what a run leaves outside its worktree,
such as containers. It is only shown to the user, with the steps that are left.
test_files are patterns for the project's test files, where * also matches "/".
Code in them can't be told from tests, so tests need files of their own.
e2e_files are such patterns too, for the files the e2e tests need: the ones
before.py puts on the old code. Without it, they are test_files.
security_paths are such patterns too, for files that call for a security review
when a branch changes them. The list may be empty.
before_after, true unless it says false, runs the proof's e2e tests a second
time, on the code the stream started from, for before shots beside the after.
A stage may also name a "model" and an "effort"; without them the session
uses the user's own defaults.
sandbox says whether the runs are sandboxed (sandbox.py). Without it, the
project hasn't decided yet, and run.py stops until it has. When it is true,
network lists the domains the sandbox lets through, and writable the paths
outside the worktree it lets commands write to, such as a package cache.
"""

import json

KEYS = (
    "setup", "gate_retries", "rework_rounds", "test_files", "security_paths",
    "run", "stages",
)  # fmt: skip
OPTIONAL = ("cleanup", "before_after", "e2e_files", "sandbox", "network", "writable")
LIMITS = ("turns", "usd", "tokens", "minutes")
WHOLE_NUMBERS = ("turns", "tokens")
STAGES = ("plan", "plan-check", "build", "verify", "review", "docs")
STAGE_OPTIONS = ("model", "effort")


class ConfigError(Exception):
    """config.json can't be used. The message says what to change."""


def load(path):
    try:
        with open(path, encoding="utf-8") as file:
            config = json.load(file)
    except OSError as err:
        raise ConfigError(f"{path}: {err.strerror}") from err
    except ValueError as err:
        raise ConfigError(f"{path}: not valid JSON: {err}") from err
    check_keys(config, "config", KEYS, OPTIONAL)
    config.setdefault("cleanup", "")
    for name in ("setup", "cleanup"):
        if not isinstance(config[name], str):
            raise ConfigError(f"{name}: must be a string")
    config.setdefault("before_after", True)
    if not isinstance(config["before_after"], bool):
        raise ConfigError("before_after: must be true or false")
    for name in ("gate_retries", "rework_rounds"):
        check_count(config[name], name)
    config.setdefault("e2e_files", config["test_files"])
    for name in ("test_files", "e2e_files", "security_paths"):
        check_patterns(config[name], name)
    check_sandbox(config)
    for name in ("test_files", "e2e_files"):
        if not config[name]:
            raise ConfigError(f"{name}: must have at least one pattern")
    check_limits(config["run"], "run")
    check_keys(config["stages"], "stages", STAGES)
    for stage, settings in config["stages"].items():
        check_stage(settings, f"stages.{stage}")
    return config


def check_count(value, name):
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ConfigError(f"{name}: must be a whole number, 0 or more")


def check_patterns(patterns, name):
    if not isinstance(patterns, list):
        raise ConfigError(f"{name}: must be a list of patterns")
    if not all(isinstance(pattern, str) and pattern for pattern in patterns):
        raise ConfigError(f"{name}: every pattern must be a non-empty string")


def check_sandbox(config):
    if config.get("sandbox") not in (None, True, False):
        raise ConfigError("sandbox: must be true or false")
    if config.get("sandbox") is not True:
        return
    if "network" not in config:
        raise ConfigError("config: 'network' is missing")
    config.setdefault("writable", [])
    for name in ("network", "writable"):
        check_strings(config[name], name)


def check_strings(values, name):
    if not isinstance(values, list):
        raise ConfigError(f"{name}: must be a list of strings")
    if not all(isinstance(value, str) and value for value in values):
        raise ConfigError(f"{name}: every entry must be a non-empty string")


def check_keys(table, name, required, optional=()):
    if not isinstance(table, dict):
        raise ConfigError(f"{name}: must be an object")
    for key in required:
        if key not in table:
            raise ConfigError(f"{name}: '{key}' is missing")
    for key in table:
        if key not in required + optional:
            raise ConfigError(f"{name}: unknown key '{key}'")


def check_limits(table, name, optional=()):
    check_keys(table, name, LIMITS, optional)
    for key in LIMITS:
        wanted = int if key in WHOLE_NUMBERS else (int, float)
        value = table[key]
        # bool is an int in Python, and true is not a limit.
        if isinstance(value, bool) or not isinstance(value, wanted) or value <= 0:
            kind = "whole number" if key in WHOLE_NUMBERS else "number"
            raise ConfigError(f"{name}.{key}: must be a {kind} above 0")


def check_stage(settings, name):
    check_limits(settings, name, STAGE_OPTIONS)
    for key in STAGE_OPTIONS:
        value = settings.get(key, "unset")
        if not isinstance(value, str) or not value:
            raise ConfigError(f"{name}.{key}: must be a non-empty string")
