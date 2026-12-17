"""The skeleton as the project sees it: its marker, its tags and the span of
an update. Its tags are fetched into refs/skeleton/, apart from the
project's own tags."""

import json
import subprocess
from dataclasses import dataclass
from pathlib import Path

MARKER = ".claude/skeleton.json"
TAGS = "refs/skeleton/"


class Stop(Exception):
    """The update can't go on. The message says why."""


def git(*args, check=True):
    result = subprocess.run(["git", *args], capture_output=True, text=True)
    if check and result.returncode != 0:
        raise Stop(f"git {' '.join(args)}: {result.stderr.strip()}")
    return result.stdout


def version_key(version):
    return tuple(int(part) for part in version.split("."))


def tag(version):
    return f"{TAGS}v{version}"


def repo_id(url):
    """owner/repo of a remote, whatever its scheme."""
    url = url.strip().rstrip("/").removesuffix(".git").replace(":", "/")
    return "/".join(url.split("/")[-2:]).lower()


def read_marker():
    path = Path(MARKER)
    if not path.exists():
        raise Stop(f"No {MARKER}: this repo has no skeleton version to update from.")
    marker = json.loads(path.read_text())
    origin = git("remote", "get-url", "origin", check=False)
    if origin and repo_id(origin) == repo_id(marker["source"]):
        raise Stop("This is the skeleton itself (origin is its source): nothing to update.")
    return marker


def fetch_versions(marker):
    """The skeleton's versions, oldest first, after fetching its tags."""
    git("fetch", "-q", "--no-tags", marker["source"], f"+refs/tags/v*:{TAGS}v*")
    refs = git("for-each-ref", "--format=%(refname)", TAGS).split()
    versions = sorted((ref.removeprefix(TAGS + "v") for ref in refs), key=version_key)
    known(marker["version"], versions)
    return versions


def known(version, versions):
    if version not in versions:
        raise Stop(f"The skeleton has no tag v{version}.")


def shipped_marker(version):
    return json.loads(git("show", f"{tag(version)}:{MARKER}"))


def tree(ref):
    return set(git("ls-tree", "-r", "--name-only", ref).splitlines())


def under(path, prefixes):
    """Whether path is one of prefixes, or inside one that ends in /."""
    return any(path == p or (p.endswith("/") and path.startswith(p)) for p in prefixes)


@dataclass
class Update:
    """From the local version to a target: the two tags, the skeleton-only
    paths and the project-owned ones, each from both markers, and the paths
    the project declined, from its own."""
    base: str
    target: str
    skip: list
    owned: list
    declined: list


def span(version):
    """From the local version to version, which may be the same one."""
    marker = read_marker()
    known(version, fetch_versions(marker))
    theirs = shipped_marker(version)
    return Update(
        base=tag(marker["version"]),
        target=tag(version),
        skip=marker["skeleton_only"] + theirs["skeleton_only"],
        owned=marker.get("project_owned", []) + theirs.get("project_owned", []),
        declined=marker.get("declined", []),
    )


def prepare(target):
    """The update to target, after checking it is one."""
    update = span(target)
    local = update.base.removeprefix(TAGS + "v")
    if version_key(target) <= version_key(local):
        raise Stop(f"{target} is not newer than {local}.")
    return update


def write_marker(version):
    """The marker at version: the skeleton's lists, plus the project's claims."""
    marker = read_marker()
    theirs = shipped_marker(version)
    marker["version"] = version
    marker["skeleton_only"] = theirs["skeleton_only"]
    marker["project_owned"] = sorted(
        set(marker.get("project_owned", [])) | set(theirs.get("project_owned", [])))
    Path(MARKER).write_text(json.dumps(marker, indent=2, ensure_ascii=False) + "\n")
    git("add", "--", MARKER)
