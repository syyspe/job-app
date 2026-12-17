# Recordings

What Claude Code 2.1.346 really sent, for `tests/bin/claude` to replay.
`<name>.jsonl` is the stream of one call; `.transcript.jsonl` and
`.subagent.jsonl` are what that call added to the session's transcripts.

Every field the autopilot doesn't read was dropped, text and tool input
replaced by `...`, and ids renumbered. Keep it that way when adding one: the
originals hold local paths, account details and the user's plugin list.

The `init` events list only the skills the autopilot asks for, and no recorded
session loaded one: `tests/bin/claude` adds that event, copied from a real
stream.

| Recording | What it is |
|---|---|
| `start` | Two turns on Haiku, with a three-turn Sonnet subagent between them |
| `resume` | The same session resumed, two turns |
| `interrupted` | SIGINT in the middle of a message |
| `max-turns`, `max-budget` | Stopped by the CLI's own cap |
