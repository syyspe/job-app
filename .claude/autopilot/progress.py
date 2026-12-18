"""Where a build is, read off its commits.

A step that names a test takes a `Red:` commit and then at least one more. A
step without one takes just the latter. Every commit names its step.
"""

from dataclasses import dataclass

from documents import description, needs_test
from shell import Stopped


@dataclass
class Task:
    """What the build agent does next, up to the next gates."""

    step: int  # counted from 1, None for rework
    # "red", "green" after it, "plain" for a step without a test, or "rework"
    # on the finished build
    kind: str
    text: str  # the step's, or what has to be fixed
    total: int = None  # how many steps there are, None for rework

    @property
    def label(self):
        """For the user: what is being done, and how far the build is."""
        if not self.step:
            return f"fixing what was found ({self.kind})"
        part = {"red": ", test", "green": ", code", "plain": ""}[self.kind]
        return f"{description(self.text)} (step {self.step}/{self.total}{part})"

    @property
    def name(self):
        """For the logs and the agent."""
        return f"step {self.step} {self.kind}" if self.step else self.kind


def next_task(commits, steps):
    """None when every step is built. Stops the run on commits that don't
    follow the steps: the red-first evidence isn't there."""
    done, red = 0, False
    for commit in commits:
        if problem := misfit(commit, steps, (done, red)):
            raise Stopped(
                f"commit {commit.title} {problem}. The autopilot can't continue "
                "from that: correct the commits, or finish the build by hand"
            )
        if commit.is_red:
            red = True
        elif commit.step > done:
            done, red = done + 1, False
    if done == len(steps):
        return None
    text = steps[done]
    kind = "green" if red else "red" if needs_test(text) else "plain"
    return Task(done + 1, kind, text, len(steps))


def rework_misfits(commits, steps):
    """The commits on a finished build that the next run couldn't read."""
    problems = [(commit, misfit(commit, steps, (len(steps), False))) for commit in commits]
    return [f"{commit.title} {problem}" for commit, problem in problems if problem]


def misfit(commit, steps, position):
    """Why the commit can't come at this position, empty if it can."""
    done, red = position
    if commit.step is None:
        return "doesn't name its step: its message needs a line `Step: <number>`"
    if not 1 <= commit.step <= len(steps):
        return f"is for step {commit.step}, which the Work order doesn't have"
    if commit.step <= done:  # more work on a finished step
        return "is a `Red:` commit for a step that is built" if commit.is_red else ""
    if commit.step != done + 1:
        return f"is for step {commit.step}, but step {done + 1} comes first"
    if commit.is_red and red:
        return f"is a second `Red:` commit for step {commit.step}"
    if not commit.is_red and not red and needs_test(steps[done]):
        return f"has the code of step {commit.step}, with no `Red:` commit before it"
    return ""
