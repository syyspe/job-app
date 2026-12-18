"""What a run that opened its PR ends with: what is left for the user to do."""

from shlex import quote

from proof import latest_page


def next_steps(job, address):
    """address: the PR's."""
    main = job.repo.main_checkout()
    work = quote(str(job.worktree.path))
    proof = "."
    if (job.run.dir / "proof.html").exists():
        proof = f", and the proof page:\n   {latest_page(job.repo, job.slug)}"
    ready = ", with its dependencies installed" if job.config["setup"] else ""
    cleanup = job.config["cleanup"] and f"   (cd {work} && {job.config['cleanup']})\n"
    return f"""The PR is open, as a draft: {address}
No person has read this code yet. What's left is yours:

1. Read the PR, its Assumptions first{proof}
2. Try it. The branch is checked out here{ready}:
   cd {work}
   Build and run it as CLAUDE.md says. Commit and push any fixes from here.
3. Mark the PR ready and merge it, on GitHub.
4. Then update your checkout and clean up:
   cd {quote(str(main))}
   git switch {job.repo.default_branch()} && git pull
{cleanup}   git worktree remove {work}
   git branch -d {job.slug}"""
