#!/usr/bin/env bash
# Tests for the proof of a UI tested with pytest-playwright, such as
# Django's: the shot of each test's last screen, from the JUnit report that
# PYTEST_ADDOPTS asks for. The rest of the proof is in proof.test.sh. No
# network, no cost.
#
# Run: bash .claude/autopilot/tests/proof-django.test.sh

set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/fixture.sh"

body() { cat "$(tail -1 "$fake/pr")"; }
page() { cat .autopilot/runs/001-export/*/proof.html; }
dirt() { git -C "$work" status --porcelain; }

# proved <sed script> [line for CLAUDE.md]: a built stream whose plan's
# Proof section the script changed. Call 1 is the first after the proof.
proved() {
  planned "${2:-}"
  by_hand "sed -i '$1' $P && git commit -qam 'plan proof'"
  by_hand "$RED; $GREEN; $PLAIN" && rm "$fake"/*
}

WEB='- E2E: `fake-e2e`'
TO_DJANGO="s|1. \`sh src/export.sh\` — prints a,b|1. e2e \`test_export_page\` — the export page|"
AFTER='<properties><property name="playwright_screenshot" value="OUTPUT/test-finished-1.png" /></properties>'
BEFORE='<properties><property name="playwright_screenshot" value="OUTPUT/test-failed-1.png" /></properties>'
FAILURE='<failure message="AssertionError: no saved banner">trace</failure>'

# junit <case's content> [call]: what the fake E2E run reports, for one test,
# e2e/test_export.py::TestExport::test_export_page in chromium. On every
# call, or that one. The shots are in its folder.
junit() {
  printf after >"$fake/test-finished-1.png"
  printf before >"$fake/test-failed-1.png"
  cat >"$fake/e2e${2:+.$2}.xml" <<EOF
<testsuites><testsuite name="pytest"><testcase classname="e2e.test_export.TestExport"
 name="test_export_page[chromium]">$1</testcase></testsuite></testsuites>
EOF
}

proved "$TO_DJANGO" "$WEB" && approves 1
junit "$AFTER"
junit "$BEFORE$FAILURE" 3
autopilot
same "django: passes" "$code $(calls)" "0 2"
expect "django: asks pytest for shots and a report" "$(cat "$fake/e2e.2.opts")" "--screenshot=on --output="
expect "django: the PR names the screen" "$(body)" '1. e2e `test_export_page`: passed, screenshots: last screen · chromium. Look for: the export page'
expect "django: the page pairs the last screens" "$(page)" '<figure><img src="data:image/png;base64,YmVmb3Jl" alt="last screen · chromium, before"><figcaption>last screen · chromium, before</figcaption></figure>
<figure><img src="data:image/png;base64,YWZ0ZXI=" alt="last screen · chromium, after">'
expect "django: why the old code's differs" "$(page)" "it failed on the old code, as expected before the change:
AssertionError: no saved banner"
same "django: the tree is as committed" "$(dirt)" ""

proved "s|1. \`sh src/export.sh\` — prints a,b|1. e2e \`e2e/test_export.py::TestExport::test_export_page\` — x|" "$WEB" && approves 1
junit "$AFTER"
autopilot
same "django: a test named by its node id" "$code" 0

# django_fails <name> <expected problem> <case's content>
django_fails() {
  proved "$TO_DJANGO" "$WEB"
  set_config 's/"rework_rounds": 2/"rework_rounds": 0/'
  junit "$3"
  autopilot
  same "django: $1 stops" "$code $(calls)" "1 0"
  expect "django: $1" "$out" "$2"
}
django_fails "a failing test" 'e2e `test_export_page`: it failed:
AssertionError: no saved banner' "$BEFORE$FAILURE"
expect "django: its last screen is still on the page" "$(page)" "YmVmb3Jl"
django_fails "a test with no screenshot" 'it took no screenshot' ""
expect "django: names --screenshot as a cause" "$out" "the E2E command doesn't set --screenshot itself"
django_fails "a skipped test" 'e2e `test_export_page`: it failed:
skipped: needs a database' '<skipped type="pytest.skip" message="needs a database" />'
TO_DJANGO="s|1. \`sh src/export.sh\` — prints a,b|1. e2e \`test_import_page\` — x|"
django_fails "a test that isn't there" 'e2e `test_import_page`: the E2E run has no test of that name' "$AFTER"
TO_DJANGO="s|1. \`sh src/export.sh\` — prints a,b|1. e2e \`test_export_page\` — the export page|"

# never_ran [call]: what pytest reports when it can't import a test file. It
# then runs none of the others.
never_ran() {
  cat >"$fake/e2e${1:+.$1}.xml" <<EOF
<testsuites><testsuite name="pytest" errors="1" tests="1"><testcase classname="" name="e2e.test_new">
 <error message="collection failure">ModuleNotFoundError: No module named 'nope'</error></testcase></testsuite></testsuites>
EOF
}
proved "$TO_DJANGO" "$WEB" && approves 1
junit "$AFTER"
never_ran 3
autopilot
same "django: tests that can't load on the old code pass" "$code" 0
expect "django: the page says so, with the output" "$(page)" '`fake-e2e` exited 0 before it ran any test:
fake e2e ran'
same "django: and calls no screen new for it" "$(page | grep -c 'New:')" 0
proved "$TO_DJANGO" "$WEB"
set_config 's/"rework_rounds": 2/"rework_rounds": 0/'
never_ran
autopilot
same "django: tests that can't load stop" "$code $(calls)" "1 0"
expect "django: and it says so, with the output" "$out" 'e2e `test_export_page`: `fake-e2e` exited 0 before it ran any test:
fake e2e ran'

proved "$TO_DJANGO" "$WEB" && approves 1
junit "$AFTER"
PYTEST_ADDOPTS=-q autopilot
same "django: passes with the user's PYTEST_ADDOPTS" "$code" 0
expect "django: and keeps them" "$(cat "$fake/e2e.2.opts")" "-q --screenshot=on --output="

# A function name that tests in two modules have: each shot names its
# module, so before and after pair test by test.
proved "$TO_DJANGO" "$WEB" && approves 1
junit "$AFTER"
cat >"$fake/e2e.xml" <<EOF
<testsuites><testsuite name="pytest">
<testcase classname="e2e.test_a" name="test_export_page[chromium-x]"><properties>
 <property name="playwright_screenshot" value="OUTPUT/test-finished-1.png" />
 <property name="playwright_screenshot" value="OUTPUT/test-failed-1.png" /></properties></testcase>
<testcase classname="e2e.test_b" name="test_export_page[chromium-x]">$BEFORE</testcase>
</testsuite></testsuites>
EOF
autopilot
same "django: a name two modules use passes" "$code" 0
expect "django: their shots name the module" "$(body)" "screenshots: last screen · e2e.test_a · chromium-x, last screen 2 · e2e.test_a · chromium-x, last screen · e2e.test_b · chromium-x."
expect "django: and pair by it" "$(page)" '<figure><img src="data:image/png;base64,YmVmb3Jl" alt="last screen · e2e.test_b · chromium-x, before">'

finish
