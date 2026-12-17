# Architecture

<!-- sources: <pathspec of the entry points and top-level config this page describes> -->

Up: [content plan](content-plan.md)

## Purpose

`<What the system does and for whom, in two or three sentences.>`

## Parts

`<The top-level parts — packages, services, apps, layers — one line each:
what lives there and why it's separate. A small diagram if the parts talk
to each other in a way a list can't show.>`

## Entry points

`<Where execution starts for each way the system runs (server, CLI, worker,
build), each with its file path.>`

## How the parts talk

`<Calls, messages, shared data — and the direction of dependencies: which
part may use which, and which must not.>`

## Subsystems

One line each, linking down to Tier 2:

- [`<name>`](subsystems/<name>/README.md) — `<one line>`

## Contracts and compatibility

`<Optional. Anything another program depends on — a wire format, a public
API, a file or database schema — and what a change to it requires (a
version bump, a migration). Delete the section if nothing qualifies.>`

## Related

- `<other Tier 1 docs, when there are any>`
