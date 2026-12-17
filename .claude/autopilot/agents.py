"""Talking to the agents: anything but a finished turn ends the run."""

from shell import Stopped


def work(author, prompt, step=None):
    """For an agent that reports done or blocked. Returns its report."""
    report = ask(author, prompt, step)
    if report["status"] == "blocked":
        raise Stopped(f"the {author.agent} agent is blocked: {report['reason']}")
    return report


def ask(session, prompt, step=None):
    """The agent's report."""
    at = f" ({step})" if step else ""
    session.run.note(f"{session.stage}: {session.agent} is working{at}")
    outcome = session.send(prompt, step)
    if outcome.end != "done":
        raise Stopped(outcome.detail)
    report = outcome.result.get("structured_output")
    if not report:
        raise Stopped(f"the {session.agent} agent ended without a report")
    return report
