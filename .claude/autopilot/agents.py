"""Talking to the agents: anything but a finished turn ends the run."""

from shell import Stopped


def work(author, prompt, task=None):
    """For an agent that reports done or blocked. Returns its report."""
    report = ask(author, prompt, task)
    if report["status"] == "blocked":
        raise Stopped(f"the {author.agent} agent is blocked: {report['reason']}")
    return report


def ask(session, prompt, task=None):
    """The agent's report. task: the build's, None in the other stages."""
    doing = task.label if task else f"{session.agent} is working"
    session.run.note(f"{session.stage}: {doing}")
    outcome = session.send(prompt, task and task.name)
    if outcome.end != "done":
        raise Stopped(outcome.detail)
    report = outcome.result.get("structured_output")
    if not report:
        raise Stopped(f"the {session.agent} agent ended without a report")
    return report
