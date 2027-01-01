"""Proof for a web UI: the screenshots that the plan's e2e tests take.

The runner runs the project's E2E command once, unchanged, and asks for a
report through environment variables, one for each test runner, which the
other ignores: Playwright's JSON reporter, added beside the ones its config
names, or pytest-playwright's shots and JUnit report (pytest_proof.py). It
takes each named test's result and screenshots from the report. A Playwright
test attaches a screen with `testInfo.attach("<screen name>", ...)`.
"""

import base64
import json
import re
import shlex
import tempfile
from pathlib import Path

from pytest_proof import pytest_options, pytest_runs
from shell import run_command

# PW_TEST_REPORTER is undocumented, but unlike --reporter it adds a reporter
# rather than replacing the config's. PYTEST_ADDOPTS keeps what the user's
# environment already gives it.
REPORTERS = (
    "export PW_TEST_REPORTER=json PLAYWRIGHT_JSON_OUTPUT_FILE={report} "
    'PYTEST_ADDOPTS="${{PYTEST_ADDOPTS:-}} "{pytest}; {command}'
)
COLOURS = re.compile(r"\x1b\[[0-9;]*m")
NO_SHOT = (
    'it took no screenshot. A Playwright test attaches one with testInfo.attach("<screen '
    'name>", ...); a pytest one has one if it uses the `page` fixture, with '
    "pytest-playwright 0.10.0 or later, and the E2E command doesn't set --screenshot itself"
)


def show_tests(entries, command, cwd):
    """Fills in each entry's screenshots, or its problem."""
    if not command:
        for entry in entries:
            entry.problem = "CLAUDE.md has no E2E command to run it"
        return
    found, problem = e2e_run(command, cwd, [entry.test for entry in entries])
    for entry in entries:
        if problem:
            entry.problem = problem
        else:
            show(entry, found.get(entry.test))


def e2e_run(command, cwd, names):
    """name -> (ok, shots, errors) for each named test that one run of the
    E2E command ran, and why there are none if it wrote no report or couldn't
    start its tests. The shots are read before the report's folder goes."""
    with tempfile.TemporaryDirectory() as folder:
        folder = Path(folder)
        report = folder / "report.json"
        pytest = shlex.quote(pytest_options(folder))
        line = REPORTERS.format(report=shlex.quote(str(report)), pytest=pytest, command=command)
        exit_code, output = run_command(line, cwd)
        if report.exists():
            runs = playwright_runs(report, names)
        elif (folder / "junit.xml").exists():
            runs = pytest_runs(folder / "junit.xml", cwd, names)
        else:
            return {}, (
                f"`{command}` exited {exit_code} and wrote no report. Web proof needs "
                "Playwright Test, or pytest-playwright 0.10.0 or later. An E2E command that "
                "sets pytest's --junitxml itself overrides the runner's.\n"
                f"{output[-2000:]}"
            )
    if runs is None:
        return {}, f"`{command}` exited {exit_code} before it ran any test:\n{output[-2000:]}"
    return runs, ""


def playwright_runs(report, names):
    """name -> (ok, shots, errors) for each named test in the JSON report.
    None if Playwright stopped before any test, since its web server didn't
    start or a test file didn't load: it writes a report all the same."""
    results = json.loads(report.read_text(encoding="utf-8"))
    found = list(every_spec(results))
    if results["errors"] and not found:
        return None
    runs = {}
    for name in names:
        if matching := named(name, found):
            runs[name] = attached(matching)
    return runs


def every_spec(report):
    """(titles, spec) for each test in the report. The titles are its
    describe blocks' and its own, without the file's."""
    for suite in report["suites"]:
        yield from specs(suite, ())


def specs(suite, titles):
    for spec in suite.get("specs", []):
        yield titles + (spec["title"],), spec
    for child in suite.get("suites", []):
        yield from specs(child, titles + (child["title"],))


def show(entry, run):
    """run: what the E2E run showed of the entry's test, None if it has no
    such test."""
    if run is None:
        entry.problem = "the E2E run has no test of that name"
        return
    ok, shots, errors = run
    entry.shots += shots
    if not ok:
        entry.problem = "it failed:\n" + errors
    elif not entry.shots:
        entry.problem = NO_SHOT


def named(test, found):
    """(titles, spec) for each test of that name: its title, or its titles
    joined with ` › ` as Playwright prints them."""
    return [(titles, spec) for titles, spec in found if test in (titles[-1], " › ".join(titles))]


def attached(matching):
    """Whether the tests passed, their screenshots as (caption, data URI),
    and their errors. When the name matches tests in several files or
    describe blocks, each caption names the test's, so their shots don't
    pair with each other's."""
    # pytest_proof.results decides the same for pytest, by module or class.
    several = len({(spec["file"], titles) for titles, spec in matching}) > 1
    shots, errors = [], []
    for titles, spec in matching:
        place = " › ".join((spec["file"], *titles[:-1])) if several else ""
        for project, result in last_tries(spec):
            images = [item for item in result["attachments"] if is_image(item)]
            shots += [(caption(item["name"], place, project), data_uri(item)) for item in images]
            errors += [error.get("message", "") for error in result["errors"]]
    ok = all(spec["ok"] for _, spec in matching)
    return ok, shots, COLOURS.sub("", "\n".join(errors)).strip()


def last_tries(spec):
    """(project, its last try), for each project the spec's test ran in."""
    for test in spec["tests"]:
        yield from ((test["projectName"], result) for result in test["results"][-1:])


def is_image(attachment):
    return attachment["contentType"].startswith("image/")


def caption(name, place, project):
    """Such as `export-page · chromium`, or `export-page · a.spec.ts › group ·
    chromium`."""
    return " · ".join(part for part in (name, place, project) if part)


def data_uri(attachment):
    if "body" in attachment:
        body = attachment["body"]
    else:
        body = base64.b64encode(Path(attachment["path"]).read_bytes()).decode()
    return f"data:{attachment['contentType']};base64,{body}"
