"""Puts each path an update touches in one class: skip, merge, copy, delete
or ask. The table in SKILL.md says when each applies."""

from pathlib import Path

from skeleton import MARKER, git, tree, under


def blob(ref, path):
    return git("rev-parse", f"{ref}:{path}").strip()


def local_blob(path):
    return git("hash-object", "--", path).strip() if Path(path).is_file() else None


def classify(update):
    """(class, path, reason) for every path the update touches."""
    diff = git("diff", "--no-renames", "--name-status", update.base, update.target)
    own = own_files(update)
    rows = [row(update, line.split("\t"), own) for line in diff.splitlines()]
    return rows + left_behind(update)


def row(update, change, own):
    status, path = change
    if path == MARKER:
        return "skip", path, "the marker: finish writes it"
    if under(path, update.skip):
        return "skip", path, "skeleton-only"
    if under(path, update.declined):
        return "skip", path, "the project declined it"
    local = local_blob(path)
    if under(path, update.owned):
        return owned_row(status, path, local)
    if status == "D":
        return deleted_row(update, path, local, own)
    return changed_row(update, status, path, local)


def owned_row(status, path, local):
    if status == "D":
        return "ask", path, "the skeleton deletes a file the project owns"
    if local is None:
        return "copy", path, "new here"
    return "merge", path, "the project owns it"


def changed_row(update, status, path, local):
    if local is None and status == "A":
        return "copy", path, "new here"
    if local is None:
        return "ask", path, "the project deleted it"
    shipped = blob(update.base, path) if status == "M" else None
    if local in (shipped, blob(update.target, path)):
        return "copy", path, "unchanged here"
    if status == "A":
        return "ask", path, "the project has its own file here"
    return "ask", path, "the project changed it"


def deleted_row(update, path, local, own):
    if local is None:
        return "skip", path, "already gone"
    if local != blob(update.base, path):
        return "ask", path, "the project changed it"
    naming = sorted(own & set(git("grep", "-l", "-F", "-e", path, check=False).split()))
    if naming:
        return "ask", path, f"still named in {', '.join(naming)}"
    return "delete", path, "unchanged here"


def differences(update):
    """(missing|differs, path) for each skeleton file at the target that the
    project hasn't claimed or declined and doesn't have as shipped."""
    shipped = {}
    for line in git("ls-tree", "-r", update.target).splitlines():
        meta, path = line.split("\t", 1)
        shipped[path] = meta.split()[2]
    rows = []
    for path in sorted(shipped):
        if path == MARKER or under(path, update.skip + update.owned + update.declined):
            continue
        local = local_blob(path)
        if local != shipped[path]:
            rows.append(("missing" if local is None else "differs", path))
    return rows


def own_files(update):
    """The project's own files: tracked, and not shipped by the skeleton or
    claimed by the project."""
    shipped = tree(update.base)
    return {f for f in git("ls-files").splitlines()
            if f not in shipped or under(f, update.owned)}


def parents(path):
    parts = path.split("/")[:-1]
    return {"/".join(parts[:i]) for i in range(1, len(parts) + 1)}


def left_behind(update):
    """Project files in a folder the skeleton removes entirely."""
    shipped = tree(update.base)
    kept = set().union(*map(parents, tree(update.target)))
    removed = set().union(*map(parents, shipped)) - kept
    return [("ask", f, "the skeleton removes its folder")
            for f in git("ls-files").splitlines()
            if f not in shipped and not under(f, update.skip) and parents(f) & removed]
