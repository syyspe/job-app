---
brief: brief/071-test-port-exhaustion.md
branch: 071-test-port-exhaustion
date: 2026-12-28
---

# Unit tests get their own ports — Plan

## Context

WSL's mirrored networking gives Linux 301 ephemeral ports (60700–61000 today,
60600–60900 before). The tests that start servers fill them with TIME-WAIT
sockets, and random tests then fail with `listen EADDRINUSE`.

The range belongs to a network namespace, not to the whole machine. A new
namespace starts with Linux's default, 32768–60999: about 28,000 ports. So
`npm test` will run Vitest in a private namespace with only a loopback
interface, using `unshare`. That needs no root, changes no machine setting,
and starts every run with no TIME-WAIT sockets.

Measured on 2026-12-28, 143 files and 1476 tests, runs back to back with no
draining:

| Workers | Result | Time |
|---|---|---|
| 2 | 1 of 1 passed | 206 s |
| 4 | 2 of 2 passed | 185 s, 145 s |
| default (8 cores) | 3 of 4 passed | 130–161 s |

A run left up to 427 TIME-WAIT sockets in its namespace, more than WSL's whole
range, and none on the host. The failed run had 5 tests in 2 files; those
shown were 5-second timeouts, not port errors.

The brief's questions:

- **Does something else hold ports?** Yes, about 20: `claude` and other local
  processes. The tests are the main user.
- **Is a larger range enough by itself?** Yes. The tests don't need to change.
- **Raise WSL's own range instead?** Not chosen. The range moved by itself
  between days, so WSL appears to set it, and a search found no documented
  setting for it. A `sysctl` would need root and could pick ports that Windows
  uses (its dynamic range is 49152–65535). That risk is an inference; it was
  not tried. `CLAUDE.md`'s rule against it stays.

## Affected files

- `.claude/scripts/private-net.sh` — new. Runs the command it is given in a
  private network namespace, or directly where that isn't possible.
- `.claude/scripts/tests/private-net.test.sh` — new. Its tests.
- `package.json` — `test` and `test:watch` go through the script.
- `CLAUDE.md` — the `Test:` command and the "Things Claude gets wrong
  here" entry.
- `docs/testing.md` — see Docs.

## Work order

1. `Private network script`: add `.claude/scripts/private-net.sh` —
   test: `.claude/scripts/tests/private-net.test.sh`, the three checks under
   Tests.

   ```sh
   #!/bin/sh
   # Runs a command with its own ports: WSL's mirrored networking shares only
   # about 300 with Linux, and tests that start servers can need more.
   isolate='unshare --user --map-current-user --keep-caps --net'
   if $isolate ip link set lo up 2>/dev/null; then
     exec $isolate sh -c 'ip link set lo up && exec "$@"' sh "$@"
   fi
   echo 'private-net: no private network here, using the shared ports' >&2
   exec "$@"
   ```

   This draft was tried: arguments with spaces and the exit code come through,
   only `lo` exists inside, and it falls back when `unshare` is missing.
2. `Run the tests through it`: `"test": "sh
   .claude/scripts/private-net.sh vitest run"` and `"test:watch": "sh
   .claude/scripts/private-net.sh vitest"` — test: none:
   no behaviour change in the product. Run the Test command three times in a
   row, without draining.
3. `CLAUDE.md`: the command becomes `npm test -- --maxWorkers=4`. Replace the
   ports entry with what is true now: the tests have their own ports; an
   `EADDRINUSE` means the script fell back (look for its line on stderr);
   `npx vitest` directly skips the script; WSL's range is small and moves, so
   read it from `/proc/sys/net/ipv4/ip_local_port_range`. Full parallel can
   time tests out. Keep the sysctl rule — test: none: no behaviour change.

## Assumptions

- The script lives in `.claude/scripts/`, and its test is a shell script like
  the autopilot's — the user wants to port both to the skeleton once this has
  merged, so they carry nothing specific to this project or to Node. The port
  itself is not part of this stream.
- `npm test` doesn't run the script's test — it is run by hand when the script
  changes, like the autopilot's tests. If the script broke, `npm test` itself
  would show it.
- Four workers instead of two — two was only there to save ports, and four is
  faster. The default isn't used because one run of four timed out.
- The script falls back instead of failing — macOS, or a system that blocks
  user namespaces, can still run the tests. The stderr line says it happened.
  It also worked inside a plain `bwrap` sandbox; the autopilot's own `srt`
  sandbox wasn't tried.
- `unshare` and `ip` aren't new dependencies — both are installed here already.
- The unit tests can't reach the LAN or the internet any more. None needs to,
  and `docs/testing.md` already says so.

## Tests

- New, `.claude/scripts/tests/private-net.test.sh`, run as `bash
  .claude/scripts/tests/private-net.test.sh`. It runs the script and checks
  that it:
  - passes arguments and the exit code through;
  - gives the command a network with only loopback, read from `/proc/net/dev`
    (skipped, and said so, where `unshare` can't make a namespace);
  - runs the command anyway when there is no `unshare`: an empty `PATH`
    folder; expects the command's output and the stderr line.
- Failure cases: no namespace possible → runs on the shared ports and says so.
  The command fails → its own exit code.
- Verification command: `npm test -- --maxWorkers=4`, three times in a row;
  `bash .claude/scripts/tests/private-net.test.sh`;
  `npm run build`; `npm run lint`; then `npx playwright test`, after checking
  that 5173 and 3001 are free.

## Docs

- Update: `docs/testing.md` — the command and the "Keep the two workers"
  paragraph, and that the tests have no outside network. Link the script and
  its test. No fixed port range.
- Unchanged: `docs/content-plan.md` — `.claude/` is already outside its
  inventory, and its Baseline section records a past run.
- New: none.

## Proof

1. `npm test -- --maxWorkers=4 server/ mcp/ && npm test -- --maxWorkers=4 server/ mcp/` — `Test Files N passed` twice, with no wait between. These
   are the tests that failed in the brief; the full suite three times is in
   Verification, as it takes too long for a proof entry.
2. `grep -n "private-net\|ip_local_port_range" CLAUDE.md docs/testing.md` —
   both describe the private ports, with no fixed range.

---

**Next stage:** run `/sdlc`.
