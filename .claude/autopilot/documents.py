"""Reads briefs and plans: sections, placeholders, steps and paths."""

import re
import textwrap

DESCRIPTION = 71  # characters, the … of a cut one included


def sections(text):
    """Heading -> body, for every `## ` heading."""
    parts = re.split(r"^## +(.+?) *$", text, flags=re.MULTILINE)
    return {name: body.strip() for name, body in zip(parts[1::2], parts[2::2])}


def placeholders(text, template):
    """What of the template was left unfilled in the text: whole lines, and
    <phrases like this>. A single word in angle brackets is too common in
    real prose to count on its own."""
    lines = {
        line.strip()
        for line in template.splitlines()
        if "<" in line or line.rstrip().endswith("...")
    }
    left = [line.strip() for line in text.splitlines() if line.strip() in lines]
    flat = " ".join(text.split())
    phrases = re.findall(r"<[^<>]*\s[^<>]*>", template)
    left += [
        phrase
        for phrase in (" ".join(phrase.split()) for phrase in phrases)
        if phrase in flat and not any(phrase in line for line in left)
    ]
    return list(dict.fromkeys(left))


def work_steps(plan):
    """The numbered steps of the Work order."""
    return numbered(sections(plan).get("Work order", ""))


def description(step):
    """What a Work order step is about, in short: how it begins, up to the
    first stop of any kind."""
    text = re.sub(r"^\d+\. ", "", step).replace("**", "")
    begins = re.split(r"[:.](?=\s|$)|\s[—–-]\s", text)[0]
    return textwrap.shorten(begins, DESCRIPTION, placeholder="…")


def numbered(text):
    """A numbered list's items, each with its whole text: up to a paragraph
    that isn't indented, such as the plan template's closing one."""
    items = re.split(r"^(?=\d+\. )", text, flags=re.MULTILINE)[1:]
    return [re.split(r"\n\s*\n(?=\S)", item)[0].strip() for item in items]


def proof_entries(plan):
    """The Proof section's entries: (number, command, test, what to look
    for). An entry gives a command in backticks, or `e2e` and the name of an
    end-to-end test in backticks, or neither when it says None. There are no
    entries when the whole section says None."""
    entries = []
    for item in numbered(sections(plan).get("Proof", "")):
        number, text = item.split(". ", 1)
        text = " ".join(text.split())
        found = re.match(r"(e2e:? )?(`+) ?(.+?) ?\2(?!`)(.*)", text, flags=re.IGNORECASE)
        if not found:
            entries.append((int(number), None, None, text))
            continue
        command = None if found[1] else found[3]
        test = found[3] if found[1] else None
        entries.append((int(number), command, test, found[4].strip(" —-:")))
    return entries


def named_test(step):
    """What a step says after `test:`, or `tests:` when it has several."""
    found = re.search(r"\btests?:(.*)", step, flags=re.DOTALL)
    return found[1].strip(" *`\n") if found else ""


def needs_test(step):
    """Not when it says "test: none", alone or followed by the reason. A test
    may be called none_found."""
    return not re.match(r"none\s*([^\w\s]|$)", named_test(step), flags=re.IGNORECASE)


def has_line(plan, section, name):
    """Whether a section has a bullet `- <name>: ...`."""
    bullet = rf"^[-*] +\**{re.escape(name)}\**:"
    return bool(re.search(bullet, sections(plan).get(section, ""), flags=re.MULTILINE))


def project_command(instructions, name):
    """The command on CLAUDE.md's `- <name>:` line, which may say more after
    it. None if there is none, or only the template's placeholder."""
    found = re.search(rf"^- {name}: `([^`]+)`", instructions, flags=re.MULTILINE)
    return None if not found or found[1].startswith("<") else found[1]


def affected_paths(plan):
    """The files and directories (ending in /) the plan says it changes: what
    is in backticks before the dash of each bullet."""
    bullets = re.split(r"^- ", sections(plan).get("Affected files", ""), flags=re.MULTILINE)
    paths = set()
    for bullet in bullets[1:]:
        names = re.findall(r"`([^`\s]+)`", bullet.split(" — ")[0])
        paths.update(name for name in names if "/" in name or "." in name)
    return paths


def shared_paths(ours, theirs):
    return sorted(
        {
            max(our, their, key=len)
            for our in ours
            for their in theirs
            if our == their or under(our, their) or under(their, our)
        }
    )


def under(path, directory):
    return directory.endswith("/") and path.startswith(directory)
