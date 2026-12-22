---
slug: 061-run-ownership
date: 2026-12-22
---

# Close only the agent runs whose server is gone

## Problem

On startup the server closes every open row in `agent_runs`, before it binds
its port. A second server on the same database therefore marks a live run as
interrupted, whether it then fails with `EADDRINUSE` or runs on another port.
Until the real run finishes and corrects its row, the inbox reports it
wrongly and the API would accept a second run.

## What done looks like

1. Starting a second server on the same database leaves a live run open, both
   when its port is taken and when it listens on another port.
2. A run whose server has died is still closed at the next start, with the
   `(server restarted)` line and a null exit code, as today.
3. A leftover open run from before this change is closed at the next start.
4. A reused process id can't keep a dead run open: an open run blocks all
   new ones.

## Approach

Store the identity of the owning server process on each run, and have
`closeInterruptedRuns` skip rows whose owner is still alive. This needs a new
`agent_runs` column and a migration. A bare pid isn't enough, because of
point 4.

Rejected: only moving the clean-up to after the port is bound. It leaves the
second-port case broken.

## Out of scope

- Stopping, or reattaching to, a runner process that outlives its server.
- Preventing two servers on one database.

## Related streams

- `066-api-404-and-port` also changes `server/index.ts` and waits for this one.

## Open questions

- What identifies a process beyond its pid: its start time from `/proc`, or
  something else? The runner's `lock.ts` solves a similar problem, but
  `server/` may not import from `agent/`.

---

**Next stage:** run `/sdlc`.
