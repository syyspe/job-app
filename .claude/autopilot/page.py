"""The proof page: one HTML file with nothing outside it, so it can be opened,
mailed or attached as it is."""

from datetime import datetime
from html import escape

STYLE = """
body { font: 15px/1.5 system-ui, sans-serif; max-width: 60rem; margin: 2rem auto; padding: 0 1rem; color: #1d1d1f; }
h1 { font-size: 1.4rem; margin-bottom: .2rem; }
.meta { color: #666; margin-top: 0; }
section { border-top: 1px solid #ddd; padding: 1rem 0; }
h2 { font-size: 1.05rem; margin: 0 0 .5rem; }
.verdict { font-size: .8rem; font-weight: 600; padding: .1rem .5rem; border-radius: .7rem; margin-left: .5rem; }
.ran { background: #e3f4e6; color: #1b5e20; }
.failed { background: #fde7e7; color: #a11; }
.none { background: #eee; color: #555; }
pre { background: #f6f6f6; padding: .6rem .8rem; overflow-x: auto; white-space: pre-wrap; margin: .3rem 0 .8rem; }
pre.command { background: #1d1d1f; color: #f5f5f5; }
pre.stderr { background: #fff4f4; }
figure { margin: .3rem 0 1rem; }
figure img { max-width: 100%; border: 1px solid #ddd; }
figcaption { font-size: .85rem; color: #666; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1rem; }
.pair figure { margin: 0; }
.missing { border: 1px dashed #bbb; min-height: 6rem; display: flex; align-items: center; justify-content: center; color: #666; font-size: .85rem; }
.label { font-size: .8rem; color: #666; text-transform: uppercase; letter-spacing: .04em; }
"""


def render(slug, commits, shown):
    """commits: the one proven, and the one the before shots were taken on,
    or None."""
    commit, base = commits
    when = datetime.now().strftime("%Y-%m-%d %H:%M")
    before = (
        f" Before shots: the same tests on {base[:10]}, where the branch started, "
        "with the branch's test files."
    ) if base else ""  # fmt: skip
    head = (
        f"<h1>Proof: {escape(slug)}</h1>\n"
        f'<p class="meta">Commit {commit[:10]}, run {when}. Each command and '
        f"test ran in the checkout, by the runner, not by an agent.{before}</p>"
    )
    body = "\n".join(entry_html(entry) for entry in shown)
    return (
        f'<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
        f"<title>Proof: {escape(slug)}</title>\n<style>{STYLE}</style>\n</head>\n"
        f"<body>\n{head}\n{body}\n</body>\n</html>\n"
    )


def entry_html(entry):
    title = f"<h2>{entry.number}. {escape(entry.item)}{verdict(entry)}</h2>"
    if entry.test:
        return "<section>\n" + "\n".join([title, *test_html(entry)]) + "\n</section>"
    if entry.command is None:
        return f"<section>\n{title}\n<p>{escape(entry.look_for)}</p>\n</section>"
    parts = [
        title,
        f"<p><span class=\"label\">Look for</span><br>{escape(entry.look_for)}</p>",
        block("Command", f"$ {entry.command}", "command"),
        block("Output", entry.stdout or "(nothing)", "stdout"),
    ]
    if entry.stderr:
        parts.append(block("Errors", entry.stderr, "stderr"))
    parts.append(f'<p class="label">Exit code {entry.exit_code}</p>')
    return "<section>\n" + "\n".join(parts) + "\n</section>"


def test_html(entry):
    """The e2e test's screenshots, in the order it took them."""
    parts = [
        f"<p><span class=\"label\">Look for</span><br>{escape(entry.look_for)}</p>",
        block("E2E test", entry.test, "command"),
    ]
    if entry.before is None:
        parts += [figure(name, uri) for name, uri in entry.shots]
    else:
        parts += [pair(name, uri, entry.before.get(name)) for name, uri in entry.shots]
    if entry.before_note:
        parts.append(block("Before", entry.before_note, "stdout"))
    if entry.problem:
        parts.append(block("Errors", entry.problem, "stderr"))
    return parts


def pair(name, uri, old):
    """The screen on the old code and on the new, side by side."""
    before = figure(f"{name}, before", old) if old else (
        f'<figure><div class="missing">New: the old code didn\'t show it</div>'
        f"<figcaption>{escape(name)}, before</figcaption></figure>"
    )  # fmt: skip
    return f'<div class="pair">\n{before}\n{figure(f"{name}, after", uri)}\n</div>'


def figure(name, uri):
    name = escape(name)
    return f'<figure><img src="{escape(uri)}" alt="{name}"><figcaption>{name}</figcaption></figure>'


def verdict(entry):
    if entry.test and entry.failed:
        return '<span class="verdict failed">failed</span>'
    if entry.test:
        return '<span class="verdict ran">passed</span>'
    if entry.command is None:
        return '<span class="verdict none">nothing to run</span>'
    kind = "failed" if entry.failed else "ran"
    return f'<span class="verdict {kind}">{entry.outcome}</span>'


def block(label, text, kind):
    return f'<div class="label">{label}</div>\n<pre class="{kind}">{escape(text)}</pre>'
