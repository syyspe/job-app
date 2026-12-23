"""Problems the agents come across that the stream didn't cause.

The plan, build and docs agents write them in the stream's found file
themselves. The other agents change nothing, so they report them, and the
runner writes them down.
"""


def record_found(job, stage, problems):
    """Commits them, and lets the branch continue from there."""
    if not problems:
        return
    tree = job.worktree
    text = tree.read("HEAD", job.found) or f"# Found along the way — {job.slug}\n\n"
    lines = text.splitlines()
    lines += [f"- {' '.join(problem.split())} (found in {stage})" for problem in problems]
    (tree.path / job.found).write_text("\n".join(lines) + "\n", encoding="utf-8")
    tree.git("add", "--", job.found)
    tree.git(*tree.own_committer(), "commit", "--quiet", "-m", f"Record what {stage} found")
    job.start = tree.head()
    job.run.note(f"{stage}: found {len(problems)} problem(s) this stream didn't cause")


def found_already(job):
    """For the prompt of an agent that reports them: each is a new session."""
    if job.worktree.read("HEAD", job.found) is None:
        return ""
    return f" {job.found} has the problems found already: leave those out of `found`."


def found_entries(job):
    """The file's text without its heading, empty if there is no file."""
    text = job.worktree.read("HEAD", job.found) or ""
    return "\n".join(line for line in text.splitlines() if not line.startswith("# ")).strip()
