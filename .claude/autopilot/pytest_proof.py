"""Proof for a UI tested with pytest-playwright, such as Django's: the
screenshot it takes of each test's last screen.

The runner adds `--screenshot=on`, `--output` and `--junitxml` through
PYTEST_ADDOPTS, so the E2E command stays as it is. pytest-playwright 0.10.0
and later write each shot's path into the JUnit report, as a
`playwright_screenshot` property of its test. A shot is taken at the end of
the test, passed or failed, so it's a record of where the test got to, not a
check: the test's assertions are the check.
"""

import base64
import shlex
import xml.etree.ElementTree as ElementTree
from pathlib import Path

SHOT = "playwright_screenshot"


def pytest_options(folder):
    """What PYTEST_ADDOPTS adds: a shot of every test, and the report."""
    shots = shlex.quote(str(folder / "shots"))
    report = shlex.quote(str(folder / "junit.xml"))
    return f"--screenshot=on --output={shots} --junitxml={report}"


def couldnt_start(cases):
    """Whether pytest stopped before any test because a test file didn't
    import. The report then has that file as a case without a class name,
    which every test has."""
    failed = any(case.find("error") is not None for case in cases)
    return failed and not any(case.get("classname") for case in cases)


def pytest_runs(report, cwd, names):
    """name -> (ok, shots, errors) for each named test the report has. Its
    shot paths are absolute, since the runner's shots folder is outside the
    project. An E2E command that sets its own --output inside the project
    gets paths relative to where pytest started, which is cwd unless the
    command changes folder. None if no test could start."""
    cases = list(ElementTree.parse(report).iter("testcase"))
    if couldnt_start(cases):
        return None
    runs = {}
    for name in names:
        if matching := [case for case in cases if dotted(name) in case_names(case)]:
            runs[name] = results(matching, cwd)
    return runs


def dotted(name):
    """A test named by its node id, `e2e/test_theme.py::test_saves`, in the
    dotted form the JUnit report uses. A function name stays as it is."""
    return name.split("[")[0].replace(".py::", ".").replace("::", ".").replace("/", ".")


def case_names(case):
    """A test case answers to its function's name, and to its dotted node id."""
    function = case.get("name").split("[")[0]
    return function, f"{case.get('classname')}.{function}"


def results(cases, cwd):
    """All of the cases: one test in each browser or parameter, and, for a
    function name that tests in several modules or classes have, each of
    those. A skipped test didn't pass: it showed nothing."""
    # web_proof.attached decides the same for Playwright, by file and describe
    # blocks.
    several = len({case.get("classname") for case in cases}) > 1
    ok, shots, errors = True, [], []
    for case in cases:
        problems = case.findall("failure") + case.findall("error") + case.findall("skipped")
        ok = ok and not problems
        errors += [message(problem) for problem in problems]
        shots += screenshots(case, cwd, several)
    return ok, shots, "\n".join(errors)


def message(problem):
    text = problem.get("message", "")
    return f"skipped: {text}" if problem.tag == "skipped" else text


def screenshots(case, cwd, several):
    """(caption, data URI) for each page the test had open at its end. The
    caption is the same on the old code, passed or failed, so before and
    after pair. It names the test's module or class when the entry's name
    matches tests in several, so their shots don't pair with each other's."""
    place = case.get("classname") if several else ""
    params = case.get("name").partition("[")[2][:-1]
    paths = [item.get("value") for item in case.iter("property") if item.get("name") == SHOT]
    shots = enumerate(paths, 1)
    return [(caption(index, place, params), data_uri(Path(cwd) / path)) for index, path in shots]


def caption(index, place, params):
    """Such as `last screen · chromium`, or `last screen 2 · e2e.test_a ·
    chromium-x`."""
    screen = "last screen" if index == 1 else f"last screen {index}"
    return " · ".join(part for part in (screen, place, params) if part)


def data_uri(path):
    return f"data:image/png;base64,{base64.b64encode(path.read_bytes()).decode()}"
