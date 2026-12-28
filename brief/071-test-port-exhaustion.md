---
slug: 071-test-port-exhaustion
date: 2026-12-28
needs: []
---

# Unit tests don't run out of ports under WSL

## Problem

WSL's mirrored networking leaves Linux about 300 ephemeral ports. The tests
that start a server use them up, and a random few then fail with `listen
EADDRINUSE`. `CLAUDE.md` gives `--maxWorkers=2` as the way to avoid that, but it
isn't enough: a failure that has nothing to do with the branch still costs a
rerun and a wait.

Seen while shipping `070-logout-expired-toast`, on 2026-12-28:

- The full suite at two workers passed, and left 279 sockets in TIME-WAIT.
- `server/` and `mcp/` alone at two workers, started with the sockets drained,
  failed: 2 of 589 tests, in `server/app.test.ts` and `mcp/tools/ads.test.ts`.
- The same tests in five batches, drained before each, all passed.
- `agent/` tests open ports too, so running them beside `server/` makes it worse.

`CLAUDE.md` also gives the range as 60600–60900. It was 60700–61000 that day.

## What done looks like

1. The `Test:` command in `CLAUDE.md` passes several times in a row under WSL,
   without waiting for sockets to drain in between.
2. `CLAUDE.md` and `docs/testing.md` describe the limit and the way around it as
   they are, and don't give a fixed range if it changes.

## Approach

Left to the plan. To consider:

- **Increase the port range WSL gets.** The user asked for this to be
  considered. `CLAUDE.md` now says not to change the sysctl or the WSL
  networking mode, so choosing it means changing that rule too. Find out what
  sets the range, whether it can be raised safely and survives a restart, and
  what it does to the Windows side and to LAN access. It would be a setting on
  the machine, not in the repo.
- **Use fewer ports in the tests**, such as one server per file instead of one
  per test, or connections that are reused.

## Out of scope

- The ports of the e2e tests (5173, 3001, 3002).

## Open questions

- Does something other than the tests hold ports in the range?
- Is a larger range enough by itself, or do the tests need to change as well?

---

**Next stage:** run `/sdlc`.
