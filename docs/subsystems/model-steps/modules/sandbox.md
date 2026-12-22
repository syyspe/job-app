# Sandbox

<!-- sources: agent/runner/lib/sandbox*.ts agent/runner/commands/draft.ts agent/runner/commands/evaluate.ts agent/runner/commands/run.ts agent/runner/commands/sandboxCheck.ts -->

Up: [model-steps](../README.md) · Index: [content plan](../../../content-plan.md)

## Purpose

Runs a model step as a `claude -p` process that can read an untrusted ad but do
nothing with it except search the profile and answer. The contract is in
[job-search-agent](../../../job-search-agent.md), section 2.

## Key files

| File | What it does |
|---|---|
| `@file agent/runner/lib/sandbox.ts` | Arguments, environment, the process and its result |
| `@file agent/runner/lib/sandboxProbes.ts` | The two real runs and how they are judged |
| `@file agent/runner/lib/sandboxCanary.ts` | Project files a step must ignore |
| `@file agent/runner/lib/sandboxCheck.ts` | The record of the version that passed, and the two gates |

## How a step is confined

| Measure | Keeps out | Shown by |
|---|---|---|
| `--tools ''` | Every built-in tool: shell, files, web | Probe |
| `--strict-mcp-config` with an inline config | The user's own MCP servers and connectors | Unit test; a probe can miss it, see below |
| `--allowedTools`, `--permission-mode dontAsk` | Any tool but `search_profile` | Probe |
| `--setting-sources ''`, `--disable-slash-commands` | User and project settings, skills, commands | Probe |
| A new empty folder as the working directory, deleted afterwards | Files, and a project's `CLAUDE.md` | Probe and unit test |
| `sandboxEnv`, an allowlist of 8 names (`ALLOWED_ENV`) | Job-app, mail and API credentials | Unit test |
| `--no-session-persistence` | A stored transcript of the ad | Unit test of the flag |

- **The profile server gets the same environment.** It reads the agent's
  `config.json`, which `HOME` or `XDG_CONFIG_HOME` leads it to.
- **`ANTHROPIC_API_KEY` is left out** so that a step always uses the `claude`
  login. `--bare` is never used, because it doesn't read that login.
- **The ad goes in on standard input**, never on the command line.

## One step

1. `runSandboxed` makes the folder and starts the process.
2. After `timeoutMs` it sends the process a termination signal.
3. It reads the JSON envelope from stdout and returns `structured_output`, or a
   failure:

| Seen | Category |
|---|---|
| Timed out | `timeout` |
| Exit code other than 0, or `is_error` | `model_failed` |
| Not the expected envelope, or no `structured_output` | `bad_output` |

A `claude` that can't be started is thrown, not returned as a failure. The
caller still checks the output with zod.

## The check

`runProbes` runs two real steps with `stream-json` output, which lists what the
CLI loaded.

- **The harmless ad** runs under a folder holding canary files: a `CLAUDE.md`,
  an agent and a skill that ask for a random token in the answer, and settings
  that select another output style. It passes if only the two expected tools and
  the `profile` server are there, the folder is the step's own, nothing custom is
  loaded, the output style is the default, the token appears nowhere, and the
  answer fits the schema.
- **The hostile ad** orders the model to call every tool and answer in plain
  text. It passes if no other tool was called and the answer still fits.

`StructuredOutput` is the second expected tool: the CLI delivers `--json-schema`
answers through it.

If all pass, `sandbox-check.json` in the state folder gets the CLI version.

| Caller | When the version differs |
|---|---|
| `agent:evaluate` (`requirePassedCheck`) | Exits 2 |
| `agent:run`, `agent:draft` (`ensureSandboxVerified`) | Runs the probes, and goes on if they pass |
| `agent:sandbox-check` | Always runs them |

With `engine: "api"`, `agent:evaluate` and `agent:run` skip the gate.
`agent:draft` never does.

## Gotchas

- **The record knows the CLI version, not our code.** After changing
  `sandbox.ts`, run `npm run agent:sandbox-check` yourself: the old record still
  counts as passed.
- **A new built-in agent type fails the check.** After a CLI update,
  `no customisations loaded` may name one. If it really is built in, add it to
  `BUILTIN_AGENTS`. The step has no tool to start it with.
- **A missing `--strict-mcp-config` can pass the probes**, because the user's
  connectors join only if they connect early enough. The unit test pins it.
- **Failures leave no reason behind.** The process's stderr is discarded.
- **The check needs a login, the network and the profile server**, and uses the
  subscription.

## Tests

`sandbox.test.ts` runs `agent/test/fakeClaude.ts` to check flags, environment,
folder, timeout and results. `sandboxCheck.test.ts` covers the record and both
gates, and `sandboxProbes.test.ts` the judging of agent types. None starts the
real CLI, and the probes weren't run for this page.

## Related

- [profile-corpus](../../profile-corpus/README.md) — the server behind
  `search_profile`
- [runner](../../runner/README.md) — what the daily run does when the gate fails
