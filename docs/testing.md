# Testing

<!-- sources: vite.config.ts playwright.config.ts playwright.prod.config.ts e2e/login.ts e2e/fixtures/ src/test/setupTests.ts .github/workflows/claude-review.yml -->

Up: [architecture](architecture.md) · Index: [content plan](content-plan.md)

Where each kind of test lives, what it runs against, and which helpers exist.
The helper folders are left out of the inventory, so `doc-check` won't notice
when a helper changes: update the tables here when you add or remove one.

## Where to look

| I am testing | Put it in | Start from |
|---|---|---|
| A React component or hook | Beside it, `src/**/*.test.tsx` | [Client tests](#client-tests) |
| An API route | Beside it, `server/routes/*.test.ts` | [Server tests](#server-tests) |
| A migration | `server/lib/migrations.test.ts` | An old-shape table built by hand |
| An MCP tool | Beside it, `mcp/tools/*.test.ts` | `startHarness` |
| A runner step or module | Beside it, `agent/runner/lib/*.test.ts` | The [agent fakes](#agent-tests) |
| A command, as a process | Beside it, `agent/*/commands/*.test.ts` | `runNode` |
| A user's path through the real app | `e2e/*.spec.ts` | [End-to-end tests](#end-to-end-tests) |

## Running

| Command | Runs |
|---|---|
| `npm test -- --maxWorkers=4` | Every Vitest test, once |
| `npm test -- <path>` | The files whose path matches |
| `npm run test:watch` | Vitest, watching |
| `npm run test:e2e` | Playwright against the dev servers it starts |
| `npm run test:e2e:prod` | The same specs against `npm start`, the production build |

`npm test` and `npm run test:watch` start Vitest through
[`private-net.sh`](../.claude/scripts/private-net.sh), in a network namespace
of its own. WSL gives Linux only a few hundred ephemeral ports, and the tests
that listen on port 0 can use them up; the namespace has Linux's full default
range. It also has only a loopback interface, so a unit test can't reach the
LAN or the internet.

- **`npx vitest` skips the script** and uses the shared ports.
- **Where a namespace can't be made**, the script says so on stderr and runs
  the tests on the shared ports. `CLAUDE.md`, "Things Claude gets wrong here",
  describes the symptom.
- **Keep the four workers.** With one per core, tests can time out.
- `npm test` doesn't run the script's own test. After changing the script, run
  [`private-net.test.sh`](../.claude/scripts/tests/private-net.test.sh) with
  `bash`.

CI runs no tests. Its one workflow reviews pull requests.

## Vitest

`@file vite.config.ts` sets the four include globs (`src/`, `server/`, `mcp/`,
`agent/`), jsdom as the default environment and `src/test/setupTests.ts` as
the setup file. That file adds the jest-dom matchers and unmounts after each
test.

- **Tests outside `src/` start with `// @vitest-environment node`.** Without
  that line they run in jsdom. The tests in `agent/runner/lib/sources/` don't
  have it.
- **The suite runs in `Europe/Helsinki`**, set by `test.env` in the config,
  whatever the machine's zone. Expect local times in that zone. Playwright
  doesn't read it: an e2e spec that checks times sets `timezoneId` itself.
- `vitest` globals are off: import `test`, `expect` and `vi`.
- No test uses `vi.mock`. Code takes what it depends on as arguments, and
  tests pass fakes or real local servers.

### Client tests

Most components take data and callbacks as props, so their tests render them
directly. The views and hooks that load data (`App`, `ApplicationsView`,
`AdsView`, `AdminView`, `useAgentRuns`) run the real `src/lib/api.ts` over a
stubbed global `fetch` (`vi.stubGlobal`).

### Server tests

Route tests use no mocks: a real `createApp` on port 0, a database in a temp
folder and real HTTP, with the session cookie passed by hand.

| Helper | Gives you |
|---|---|
| `server/test/auth.ts` | `loginAs`: logs in, returns the cookie header |
| `server/test/adsApi.ts` | `withAdsApi`: an app, two users and their cookies around each test, plus helpers to ingest and move ads. For the `ads.*.test.ts` files |
| `server/test/fakeChild.ts` | `fakeChild`: a child process whose output and exit the test controls, for agent runs |

### MCP tests

`mcp/test/harness.ts` has `startHarness`: the real API on port 0 and a real
MCP client linked in memory. `callTool`, `textOf` and `jsonOf` call a tool and
read its answer. Only `mcp/`'s harness and tests import `server/` code beyond
`types.ts`.

### Agent tests

Nothing here reaches a real mailbox, job site, model or Ollama.

| Helper in `agent/test/` | Stands in for |
|---|---|
| `fakeJobApp.ts`, `fakeJobAppAds.ts` | The job-app API over HTTP: records requests and can fail on demand. It copies the server's ad rules by hand, so change both together |
| `fakeOllama.ts` | Ollama over HTTP, with repeatable vectors. `UNREACHABLE_URL` is one that refuses |
| `fakeClaude.ts` | The `claude` CLI: an executable that records how it was called |
| `fakeAnthropic.ts` | The Claude API client, answering from a script |
| `fakeAnthropicServer.ts` | The Claude API over HTTP, for a command run as a process. Answers from a function of the request, or with `{}`, and keeps the request bodies |
| `fakeSmtp.ts` | A mail server that can refuse, drop or hang |
| `fakeMailbox.ts` | The alert mailbox, in memory |
| `fakeSources.ts` | The polite HTTP client; also `fixture` and `alert` for connector tests |
| `memoryLedger.ts` | The API spend file |
| `fakeRunHolder.ts` | A live process holding `run.lock` |

| Helper in `agent/test/` | Sets up |
|---|---|
| `tempDir.ts` | A temp folder to write files into |
| `profileFixture.ts` | A temp `HOME` with corpus, config and fake Ollama; `runNode` runs a command as a process |
| `dailyRunFixture.ts` | Everything `runDaily` needs, recording each step, progress text and sent mail |
| `progressDemo.ts` | Not used by a test: `node agent/test/progressDemo.ts` runs a daily run on that fixture and prints its output; with `interrupted`, the run is killed while evaluating |
| `evalFixture.ts` | A temp `HOME` with invented eval cases, prompts and config, plus fake Ollama and Claude API servers, for `eval.test.ts` and the demo |
| `evalDemo.ts` | Not used by a test: `node agent/test/evalDemo.ts <scenario>` runs an eval command on that fixture and prints what it did |
| `runCommandFixture.ts` | The script `cliError.test.ts` spawns |
| `fakeHttp.ts` | JSON helpers for the fake job-app and Claude API servers |

`agent/runner/lib/sources/fixtures/` holds one alert email and one ad page per
source. They are synthetic: don't paste real ones in.

## End-to-end tests

Both configs create a fresh temp database, seed it with the user in
`e2e/credentials.ts`, and set `PAGE_SIZE` to 3 so a few rows fill a page.

| | `playwright.config.ts` | `playwright.prod.config.ts` |
|---|---|---|
| Serves | Vite on 5173, API on 3001 | The built app and API on 3002 |
| Port already taken | Fails | Reuses what is there, unless `CI` is set |

- **Check port 3002 first.** With the production config, anything already
  listening there gets tested instead of this branch.
- **Specs share one database and can run in parallel.** Create rows with
  unique names, and don't assert totals. The specs share one user's list, so a
  row can move off page 1 while others add theirs. `applications.spec.ts`,
  `archive.spec.ts` and `saveConflicts.spec.ts` give their row a late deadline
  and sort by it to keep it there. Those three rows fill page 1, so a fourth
  spec needs another way.
- `e2e/login.ts` has `logIn` and `logInAs`, which open the app first, and
  `submitLogin` for a login form that is already on the page.
- **Runs are stubs.** `AGENT_RUNNER_ROOT` points at `e2e/fixtures/runner/`,
  which has `run.ts` and `collect.ts` but no `draft.ts`. `run.ts` stays running
  for about 5 s, so that the panel can be seen while a run is going. A spec that
  starts a draft run needs that stub added.

## Not covered by any test

The real `claude` sandbox. `npm run agent:sandbox-check` probes it against the
installed CLI. On a version that hasn't passed, `agent:draft` runs the probes
itself first.

## Related

- [architecture](architecture.md)
- [data-model](data-model.md)
