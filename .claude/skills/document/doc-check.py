#!/usr/bin/env python3
"""Checks docs/ against the code, from git alone. Read-only.

Reports, one finding per line:

  STALE      a doc's sources changed in a commit after the doc's last commit
  UNHOMED    an inventory file under no doc's sources and no open area
  ORPHAN     a sources or open pathspec that matches no file
  BROKEN     a relative link or @file reference that resolves to nothing
  PENDING    a link to a doc the content plan names but nobody wrote yet
  UNINDEXED  a doc that docs/content-plan.md doesn't name

then a coverage line. PENDING alone is not a failure.

Nothing here knows a language or a stack. What counts as source is the
```inventory block in docs/content-plan.md, as git pathspecs; which files a
doc describes is its `<!-- sources: ... -->` line, also pathspecs.

Why "changed after the doc's last commit" and not a recorded commit id: a
squash merge drops the branch's commits from the default branch, so an id
written on the branch would point at nothing once it merges. Git history
answers the same question and survives the squash: code and doc land in the
same commit, so the doc isn't stale. A doc with uncommitted edits counts as
checked now.

Exit 0: no failures. Exit 1: failures. Exit 2: couldn't run (not a git
repo, no content plan, inventory not filled in).

Run: python3 .claude/skills/document/doc-check.py
"""

import os
import re
import subprocess
import sys

DOCS = "docs"
PLAN = DOCS + "/content-plan.md"


def git(*args):
    out = subprocess.run(["git", *args], capture_output=True, text=True)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip() or "git " + " ".join(args))
    return out.stdout


def stop(message):
    print("doc-check: " + message, file=sys.stderr)
    sys.exit(2)


def files(pathspecs, exclude=()):
    """Tracked and untracked-but-not-ignored text files matching pathspecs."""
    if not pathspecs:
        return set()
    specs = list(pathspecs) + [":(exclude)" + x for x in exclude]
    tracked = git("ls-files", "--eol", "-z", "--", *specs).split("\0")
    found = set()
    for entry in tracked:
        if "\t" not in entry:
            continue
        info, path = entry.split("\t", 1)
        if info.split()[0] != "i/-text":  # git's own binary detection
            found.add(path)
    untracked = git("ls-files", "-o", "--exclude-standard", "-z", "--", *specs)
    found.update(p for p in untracked.split("\0") if p and is_text(p))
    return found


def matches(spec):
    """Whether a pathspec matches any file at all, text or not."""
    return bool(git("ls-files", "-co", "--exclude-standard", "--", spec).strip())


def is_text(path):
    try:
        with open(path, "rb") as f:
            return b"\0" not in f.read(8000)
    except OSError:
        return False


def inventory(plan_text):
    block = re.search(r"^```inventory\n(.*?)^```", plan_text, re.M | re.S)
    if not block:
        stop(PLAN + " has no ```inventory block")
    keys = {"include": [], "exclude": [], "open": []}
    for line in block.group(1).splitlines():
        line = line.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        key, _, value = line.partition(":")
        if key.strip() in keys:
            value = re.sub(r"<[^>]*>", "", value)  # unfilled template placeholders
            keys[key.strip()] = value.split()
    if not keys["include"]:
        stop("the inventory's include line isn't filled in yet")
    return keys


def sources_of(text):
    match = re.search(r"<!--\s*sources:(.*?)-->", text, re.S)
    return match.group(1).split() if match else []


def strip_fences(text):
    return re.sub(r"^```.*?^```", "", text, flags=re.M | re.S)


LINK = re.compile(r"\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
AT_FILE = re.compile(r"@file\s+([^\s`)\]]+)")


def references(doc, text):
    """(shown target, repo-relative path) for each local reference."""
    body = strip_fences(text)
    for target in LINK.findall(body):
        if re.match(r"[a-zA-Z][a-zA-Z0-9+.-]*:", target) or target.startswith("#"):
            continue
        if "<" in target:
            continue  # an unfilled template placeholder
        path = target.split("#", 1)[0]
        if path.startswith("/"):
            resolved = path.lstrip("/")
        else:
            resolved = os.path.join(os.path.dirname(doc), path)
        yield target, os.path.normpath(resolved)
    for target in AT_FILE.findall(body):
        target = target.rstrip(".,;:")  # sentence punctuation, not the path
        if "<" in target or ">" in target:
            continue
        path = re.split(r"[:#]", target, maxsplit=1)[0]
        yield "@file " + target, os.path.normpath(path)


def dirty(pathspecs):
    if not pathspecs:
        return set()
    out = git("status", "--porcelain", "-z", "--untracked-files=all", "--", *pathspecs)
    return {entry[3:] for entry in out.split("\0") if len(entry) > 3}


class Report:
    """What one run found, plus what it needs from the content plan."""

    def __init__(self, plan_text, exclude):
        self.plan_text = plan_text
        self.exclude = exclude
        self.findings = []
        self.pending = []

    def indexed(self, path):
        return path in self.plan_text or os.path.relpath(path, DOCS) in self.plan_text


def changed_since(doc, sources, report):
    """Described files changed after the doc's last commit, or uncommitted."""
    last = git("log", "-1", "--format=%H", "--", doc).strip()
    changed = dirty(sources)
    if last:
        specs = sources + [":(exclude)" + x for x in report.exclude]
        log = git("log", "--format=", "--name-only", f"{last}..HEAD", "--", *specs)
        changed |= {p for p in log.splitlines() if p}
    # Binary and excluded files aren't described, so they can't stale a doc;
    # a deleted file can.
    described = files(sources)
    return {p for p in changed if p in described or not os.path.exists(p)}


def check_links(doc, text, report):
    for shown, path in references(doc, text):
        if os.path.exists(path):
            continue
        if path.startswith(DOCS + "/") and report.indexed(path):
            report.pending.append(
                f"PENDING    {doc}  link '{shown}' (planned in {PLAN})"
            )
        else:
            report.findings.append(f"BROKEN     {doc}  '{shown}' resolves to nothing")


def check_doc(doc, report):
    """Checks one doc; returns the inventory files its sources line covers."""
    text = open(doc, encoding="utf-8").read()
    if doc != PLAN and not report.indexed(doc):
        report.findings.append(f"UNINDEXED  {doc}  (not named in {PLAN})")

    sources = sources_of(text)
    for spec in (s for s in sources if not matches(s)):
        report.findings.append(f"ORPHAN     {doc}  sources '{spec}' matches no file")

    mine = files(sources)
    changed = (
        changed_since(doc, sources, report) if mine and not dirty([doc]) else set()
    )
    if changed:
        listed = ", ".join(sorted(changed)[:5])
        more = f" and {len(changed) - 5} more" if len(changed) > 5 else ""
        report.findings.append(
            f"STALE      {doc}  (sources changed since its last commit: {listed}{more})"
        )

    check_links(doc, text, report)
    return mine


def open_repo():
    try:
        os.chdir(git("rev-parse", "--show-toplevel").strip())
    except (RuntimeError, FileNotFoundError):
        stop("not inside a git repository")
    if not os.path.isfile(PLAN):
        stop(PLAN + " not found (bootstrap or /document-baseline creates it)")
    return open(PLAN, encoding="utf-8").read()


def main():
    plan_text = open_repo()
    inv = inventory(plan_text)
    report = Report(plan_text, inv["exclude"])
    in_scope = files(inv["include"], inv["exclude"])

    for spec in (s for s in inv["open"] if not matches(s)):
        report.findings.append(f"ORPHAN     {PLAN}  open area '{spec}' matches no file")
    open_files = files(inv["open"])

    docs = sorted(p for p in files([DOCS]) if p.endswith(".md"))
    covered = set()
    for doc in docs:
        covered |= check_doc(doc, report)

    for path in sorted(in_scope - covered - open_files):
        report.findings.append(
            f"UNHOMED    {path}  (in the inventory, under no doc's sources or open area)"
        )

    for line in report.findings + report.pending:
        print(line)
    in_open = len((in_scope - covered) & open_files)
    print(
        f"coverage: {len(in_scope & covered)}/{len(in_scope)} inventory files under "
        f"a doc's sources; {in_open} more in open areas; {len(docs)} docs"
    )
    sys.exit(1 if report.findings else 0)


if __name__ == "__main__":
    main()
