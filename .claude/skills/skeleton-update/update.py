"""Updates a project from the skeleton it was made from.

Run from anywhere in the project:
    python3 .claude/skills/skeleton-update/update.py status
    python3 .claude/skills/skeleton-update/update.py plan <version>
    python3 .claude/skills/skeleton-update/update.py apply <version>
    python3 .claude/skills/skeleton-update/update.py check <version>
    python3 .claude/skills/skeleton-update/update.py finish <version>

SKILL.md beside this file has the whole flow.
"""

import os
import subprocess
import sys
import tempfile
from pathlib import Path

from classify import classify, differences
from skeleton import (Stop, fetch_versions, git, prepare, read_marker, span, tag,
                      version_key, write_marker)


def changelog_entries(newer_than, up_to):
    """The changelog entries after one version up to another, newest first."""
    text = git("show", f"{tag(up_to)}:meta/CHANGELOG.md")
    entries = ["## " + part for part in ("\n" + text).split("\n## ")[1:]]
    low, high = version_key(newer_than), version_key(up_to)
    return [entry.strip() for entry in entries
            if low < version_key(entry.split()[1]) <= high]


def status():
    marker = read_marker()
    newest = fetch_versions(marker)[-1]
    local = marker["version"]
    if local == newest:
        print(f"Skeleton {local}: up to date.")
        return
    print(f"This repo: skeleton {local}. Newest: {newest}.\n")
    print("\n\n".join(changelog_entries(local, newest)))


def show(rows):
    for kind, path, reason in rows:
        print(f"{kind}: {path} ({reason})")


def plan(target):
    show(classify(prepare(target)))


def apply(target):
    """Does what plan shows, staged, and shows what is left to ask about."""
    if git("status", "--porcelain", "--untracked-files=no"):
        raise Stop("There are uncommitted changes. Commit or stash them first.")
    update = prepare(target)
    show([act(update, row) for row in classify(update)])


def act(update, row):
    kind, path, _ = row
    if kind == "copy":
        git("checkout", update.target, "--", path)
    if kind == "delete":
        git("rm", "-q", "--", path)
    if kind == "merge":
        return merge(update, path)
    return row


def merge(update, path):
    """A three-way merge of the project's file with the skeleton's change.
    Written and staged when clean; left as it was when it conflicts."""
    with tempfile.TemporaryDirectory() as tmp:
        base, theirs = Path(tmp, "base"), Path(tmp, "theirs")
        # A file the skeleton adds has no base: an empty one stands in.
        base.write_text(git("show", f"{update.base}:{path}", check=False))
        theirs.write_text(git("show", f"{update.target}:{path}"))
        result = subprocess.run(["git", "merge-file", "-p", path, base, theirs],
                                capture_output=True, text=True)
    if result.returncode != 0:
        return "ask", path, "the merge conflicts"
    Path(path).write_text(result.stdout)
    git("add", "--", path)
    return "merge", path, "merged; review it"


def report(rows, version):
    for kind, path in rows:
        print(f"{kind}: {path}")
    if not rows:
        print(f"Matches skeleton {version}.")


def check(version):
    """Every skeleton file at version that the project neither has as
    shipped nor claims."""
    report(differences(span(version)), version)


def finish(target):
    """Writes the marker at target, once nothing differs from it."""
    rows = differences(prepare(target))
    if rows:
        report(rows, target)
        raise Stop(f"Not at {target} yet. Take the skeleton's version of each "
                   "file above, or claim it on project_owned.")
    write_marker(target)


COMMANDS = {"status": status, "plan": plan, "apply": apply, "check": check,
            "finish": finish}


def main(args):
    if not args or args[0] not in COMMANDS:
        print(f"usage: update.py {{{'|'.join(COMMANDS)}}} [version]", file=sys.stderr)
        return 2
    try:
        os.chdir(git("rev-parse", "--show-toplevel").strip())
        COMMANDS[args[0]](*args[1:])
    except Stop as stop:
        print(stop, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
