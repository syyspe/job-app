"""What a run that opened its PR ends with: what is left for the user to do."""

from shlex import quote

from found import found_entries
from proof import latest_page

FOUND = """
   The PR lists problems that this change didn't cause. To pick the ones that become
   briefs, start claude in the worktree below and ask for it. After the merge, a
   session on the default branch reminds you."""


def next_steps(job, address):
    """address: the PR's."""
    main = job.repo.main_checkout()
    work = quote(str(job.worktree.path))
    proof = "."
    if (job.run.dir / "proof.html").exists():
        proof = f", and the proof page:\n   {latest_page(job.repo, job.slug)}"
    found = FOUND if found_entries(job) else ""
    ready = ", with its dependencies installed" if job.config["setup"] else ""
    cleanup = job.config["cleanup"] and f"   (cd {work} && {job.config['cleanup']})\n"
    return f"""The PR is open, as a draft: {address}
No person has read this code yet. What's left is yours:

1. Read the PR, its Assumptions first{proof}{found}
2. Try it. The branch is checked out here{ready}:
   cd {work}
   Build and run it as CLAUDE.md says. Commit and push any fixes from here.
3. Mark the PR ready and merge it, on GitHub.
4. Then update your checkout and clean up:
   cd {quote(str(main))}
   git switch {job.repo.default_branch()} && git pull
{cleanup}   git worktree remove {work}
   git branch -d {job.slug}"""
