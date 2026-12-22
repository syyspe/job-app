---
brief: brief/061-run-ownership.md
branch: 061-run-ownership
date: 2026-12-22
---

# Close only the agent runs whose server is gone — Plan

## Context

On startup `closeInterruptedRuns` closes every open `agent_runs` row, on the
assumption that the previous server is dead. A second server on the same
database breaks that assumption and marks a live run as interrupted. Each run
will instead record which server process owns it, and the clean-up will skip
rows whose owner is still running.

**Identity:** one text value, `<boot id>:<pid>:<start time>`.

- Boot id: `/proc/sys/kernel/random/boot_id`, trimmed.
- Start time: field 22 of `/proc/<pid>/stat`, in clock ticks since boot.
- A reused pid has another start time. After a reboot, where pid and ticks
  could both repeat, the boot id differs.

An owner is alive when the identity computed now for its pid equals the stored
value.

## Affected files

- `server/lib/processIdentity.ts` (new) — `processIdentity(pid: number):
  string | undefined` and `isAlive(identity: string): boolean`.
- `server/lib/processIdentity.test.ts` (new) — its tests.
- `server/db/index.ts` — `owner TEXT` as the last column of `agent_runs` in
  `SCHEMA`.
- `server/lib/migrations.ts` — `migrateAgentRunsOwner`, called last in
  `migrate`. It must follow `migrateAgentRunsDraft`, whose rebuild has no
  `owner` column.
- `server/lib/migrations.test.ts` — tests for that migration.
- `server/models/agentRun.ts` — `owner: string | null` on `AgentRunRow`.
  `toAgentRun` stays as it is, so the API never returns the owner.
- `server/lib/agentRuns.ts` — `insertRun` stores the owner;
  `closeInterruptedRuns` skips live ones.
- `server/lib/agentRuns.test.ts` — new tests, and the existing clean-up test
  changed.
- `server/index.test.ts` — a second real server leaves a live run open.

`server/index.ts` doesn't change: `closeInterruptedRuns(db)` keeps its
signature, return value and place before the port is bound. Neither `types.ts`
changes.

## Work order

1. `Identify a process`: add `processIdentity.ts`.
   - `processIdentity` reads `/proc/<pid>/stat` first and returns `undefined`
     when the process is gone: `ENOENT`, or `ESRCH` if it exits during the
     read. Any other error is rethrown, as in `agent/runner/lib/lock.ts`.
   - The command name, field 2, may contain spaces and parentheses. Take the
     text after the last `') '` and split it on spaces: the start time is
     index 19.
   - `isAlive` takes the pid from the identity's second `:` part.

   — test: `processIdentity.test.ts`: `a running process is alive under its
   own identity`, `a process that has exited is not alive`, `a reused pid with
   another start time is not alive`, `the same pid and start time from another
   boot is not alive`, `a process name with a space does not shift the start
   time`
2. `Add the owner column`: `SCHEMA`, `migrateAgentRunsOwner` and
   `AgentRunRow`. The migration returns early if the table is missing or has
   the column, else runs `ALTER TABLE agent_runs ADD COLUMN owner TEXT`.
   — test: `migrations.test.ts`: `migrating a legacy database leaves existing
   runs without an owner`, `migrating the run owner twice is a no-op the
   second time`
3. `Record the owner`: `insertRun` also stores
   `processIdentity(process.pid) ?? null`. — test: `agentRuns.test.ts`: `a
   started run is owned by this server process`
4. `Close only ownerless runs`: `closeInterruptedRuns` selects `id, owner` of
   the open rows, keeps those whose owner is null or not alive, and closes
   each by id with the same update as today. The update keeps `AND finished_at
   IS NULL`, so two servers starting together don't both append the line. It
   returns the sum of `changes`. Replace the comment above it, which says the
   children died with the previous server.
   — test: `agentRuns.test.ts`: `a run whose server is alive stays open`, `a
   run whose server has died is closed`, `a run with a reused pid is closed`,
   and the updated clean-up test; `index.test.ts`: `a second server leaves a
   live run open when its port is taken`, `a second server on another port
   leaves a live run open`

## Assumptions

- Boot id, pid and start time identify a process — this settles the brief's
  open question. All three come from `/proc`, which the runner's lock already
  relies on, so no dependency is needed.
- One text column, not three — the parts are only ever compared together.
- A null owner counts as dead — this is how runs from before the change are
  closed (item 3). If an old server is still running a job during the upgrade,
  that one run is closed wrongly, once.
- Without `/proc`, on macOS for example, the owner is null and every open run
  is closed, as today.
- Clean-up still runs only at startup. If two servers share a database and the
  owner dies, its run blocks the other until the next start. The brief asks for
  "at the next start".
- Servers in different containers sharing a database aren't handled — they
  don't see each other's pids, and this app isn't run that way.
- The owner isn't logged or returned by the API — nobody needs it there.

## Parallel streams

- `066-api-404-and-port` — no branch yet. It waits for this stream because of
  `server/index.ts`, which this plan turns out not to change; both do add to
  `server/index.test.ts`. Sequence, as its brief says: 061 merges first.

## Tests

- New: those named in the work order. For the unit tests, the live process is
  the test's own; the dead one is a spawned child whose identity is read before
  it is killed and its exit awaited; the reused pid is the test's own identity
  with the start time changed. The process with a space in its name is `sleep`
  run through a symlink called `a b`, and its start time must not be 0.
- `index.test.ts` seeds a user and inserts an open run owned by the test
  process. It starts the real server once on a port held by a `node:net`
  server, expecting exit 2, and once on port 0, waiting for `api listening`.
  The run must still be open after each.
- Updated: `closing interrupted runs closes only open rows and says the server
  restarted`. `startRun` now makes the live test process the owner, so the test
  sets `owner` to null before the clean-up. That also covers item 3.
- Failure cases: a process that is gone gives `undefined`, not an error. Any
  other `/proc` read error is thrown: a 500 from `POST /api/agent/runs`, or a
  failed start. To avoid leaving a spawned child with no row in that case,
  `startRun` keeps its order and no handling is added: reading one's own
  `/proc` entry doesn't fail in practice.
- Verification command: `npm test -- --maxWorkers=2`, `npm run lint`,
  `npm run build`, then `npx playwright test` after checking that ports 5173
  and 3001 are free.

## Docs

- Update: `docs/subsystems/api-core/README.md` — remove the gotcha "A second
  server on the same database closes the first one's runs"; add
  `processIdentity.ts` to a page's `sources` (ad-inbox fits best, beside
  `agentRuns.ts`).
- Update: `docs/subsystems/api-core/modules/migrations.md` — add
  `migrateAgentRunsOwner` to the table, with its order after the rebuild.
- Update: `docs/subsystems/ad-inbox/README.md` — the gotcha saying that startup
  closes every open run.
- Update: `docs/data-model.md` — `owner` under `agent_runs`, and that
  `toAgentRun` drops it.
- Update: `docs/in-app-agent.md` — the `agent_runs` table and the paragraph on
  server start.
- `README.md` stays true: a stopped server's run is still closed at the next
  start.

## Proof

Not run yet: the build session tries these once step 4 is done.

1. `d=$(mktemp -d); mkdir -p $d/agent/runner/commands; echo 'setTimeout(() => {}, 20000)' > $d/agent/runner/commands/collect.ts; export DB_PATH=$d/a.db UPLOADS_DIR=$d/u SEED_USERNAME=p SEED_PASSWORD=p AGENT_RUNNER_ROOT=$d PORT=3971; node server/seed.ts; node server/index.ts & a=$!; sleep 2; curl -s -c $d/c -H 'Content-Type: application/json' -d '{"username":"p","password":"p"}' http://localhost:3971/api/login; curl -s -b $d/c -H 'Content-Type: application/json' -d '{"kind":"collect"}' http://localhost:3971/api/agent/runs; node server/index.ts; echo "exit $?"; PORT=0 timeout 3 node server/index.ts; curl -s -b $d/c http://localhost:3971/api/agent/runs; kill $a`
   — the second server fails with `EADDRINUSE` and exit 2, the third logs `api
   listening`, no `interrupted agent runs closed` line appears, and the last
   response still has the run as `current`
2. `d=$(mktemp -d); mkdir -p $d/agent/runner/commands; echo 'setTimeout(() => {}, 20000)' > $d/agent/runner/commands/collect.ts; export DB_PATH=$d/a.db UPLOADS_DIR=$d/u SEED_USERNAME=p SEED_PASSWORD=p AGENT_RUNNER_ROOT=$d PORT=3972; node server/seed.ts; node server/index.ts & a=$!; sleep 2; curl -s -c $d/c -H 'Content-Type: application/json' -d '{"username":"p","password":"p"}' http://localhost:3972/api/login; curl -s -b $d/c -H 'Content-Type: application/json' -d '{"kind":"collect"}' http://localhost:3972/api/agent/runs; kill -9 $a; wait $a; node server/index.ts & b=$!; sleep 2; curl -s -b $d/c http://localhost:3972/api/agent/runs; kill $b`
   — after the kill, the new server logs `interrupted agent runs closed` with
   count 1; the last response has `current` null, and the run in `recent` with
   a null `exitCode` and `(server restarted)`
3. `export DB_PATH=$(mktemp -d)/a.db UPLOADS_DIR=/tmp PORT=0; node --input-type=module -e "import { openDatabase } from './server/db/index.ts'; import { seedUser } from './server/lib/seed.ts'; const db = openDatabase(process.env.DB_PATH); db.prepare('INSERT INTO agent_runs (kind, started_by, started_at) VALUES (?, ?, ?)').run('collect', seedUser(db, 'p', 'p'), '2026-01-01T00:00:00.000Z'); console.log(db.prepare('SELECT * FROM agent_runs').all())"; timeout 3 node server/index.ts; node --input-type=module -e "import { openDatabase } from './server/db/index.ts'; console.log(openDatabase(process.env.DB_PATH).prepare('SELECT * FROM agent_runs').all())"`
   — the run starts open with `owner: null`, and ends with a `finished_at` and
   `(server restarted)`
4. `export DB_PATH=$(mktemp -d)/a.db UPLOADS_DIR=/tmp PORT=0 LIVE_PID=$$; node --input-type=module -e "import { openDatabase } from './server/db/index.ts'; import { seedUser } from './server/lib/seed.ts'; import { processIdentity } from './server/lib/processIdentity.ts'; const db = openDatabase(process.env.DB_PATH); const now = processIdentity(Number(process.env.LIVE_PID)); const owner = now.slice(0, now.lastIndexOf(':')) + ':1'; console.log({ now, owner }); db.prepare('INSERT INTO agent_runs (kind, started_by, started_at, owner) VALUES (?, ?, ?, ?)').run('collect', seedUser(db, 'p', 'p'), '2026-01-01T00:00:00.000Z', owner)"; timeout 3 node server/index.ts; node --input-type=module -e "import { openDatabase } from './server/db/index.ts'; console.log(openDatabase(process.env.DB_PATH).prepare('SELECT * FROM agent_runs').all())"`
   — the stored owner has a live pid but another start time, and the run still
   ends with a `finished_at` and `(server restarted)`

## Risks / rollback

The migration adds one nullable column and has no down step. Older code works
with the column in place, since its inserts name their columns, so a rollback
needs only the code reverted.

---

**Next stage:** run `/sdlc`.
