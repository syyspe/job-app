# `<Subsystem name>`

<!-- sources: <pathspec ...> -->

Up: [architecture](../../architecture.md) · Index: [content plan](../../content-plan.md)

## Purpose

`<What this subsystem is responsible for, in one or two sentences — and what
it is not responsible for, if that's a common confusion.>`

## Key files

| File | What it does |
|---|---|
| `@file <path>` | `<one line>` |

## How it works

`<The structure inside the subsystem and how data moves through it, from the
input it receives to the output it produces. Trace one real flow end to end
rather than describing each file in turn.>`

## Interfaces

`<What other subsystems call here, and what this subsystem calls elsewhere —
with links sideways to their docs.>`

## Contracts and compatibility

`<Optional, as in architecture.md. Delete if nothing qualifies.>`

## Gotchas

`<Known issues, surprising behaviour, debt a reader should know before
changing anything. Delete the section if there are none — don't invent
some.>`

## Modules

Tier 3 pages, where a module needed one:

- [`<module>`](modules/<module>.md) — `<one line>`

## Related

- Sideways: `<links to subsystems this one depends on or is depended on by>`
- Patterns: [patterns](patterns.md), if this subsystem has repeated ways of
  doing things worth naming
