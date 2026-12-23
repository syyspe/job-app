# Stage 2 — Plan

Call `EnterPlanMode` yourself, as the first action of the stage. Don't wait to
be asked and don't assume the user started the session in plan mode.

Then read `brief/<slug>.md` and iterate until the plan could be implemented
from the file alone, without the conversation that produced it.

If the brief links to a split document (`brief/split-<name>.md`), read that
too: the plan keeps to what the streams agreed there. If it can't, settle the
change with the user, and make it in the document in this stream's PR.

If the brief's `needs` names a stream that isn't done (`streams.sh` says so),
tell the user before planning. Either this stream waits, or it is stacked on
that one: see Sequence below.

Use the docs to find where the change lands, before drafting the Affected
files. Read `docs/architecture.md` and `docs/content-plan.md` to see which
subsystems the brief touches, then those subsystems' pages, and the module
pages under them where they exist. Their `sources` lines name the files each
one describes, and they record the rules and patterns already in place, so
start from them rather than searching the code cold. Then read the code
they point at: the docs are a map, and the code decides. A project with no
`docs/content-plan.md` yet skips this.

Before settling the Affected files, check them against the other streams in
flight. Worktrees share one repo, so their branches are visible from here:

```bash
git fetch --quiet origin
me=$(git rev-parse --abbrev-ref HEAD)
git for-each-ref --no-merged=origin/HEAD --format='%(refname:short)' refs/heads refs/remotes/origin \
  | while read -r ref; do
      slug=${ref#origin/}; [ "$slug" = "$me" ] && continue
      git show "$ref:plans/$slug.plan.md" 2>/dev/null \
        | sed -n '/^## Affected files/,/^## Work order/p' | sed "s#^#$ref: #"
    done
```

A file on both lists, or a contract this plan changes that another relies on,
is an overlap. Git catches a shared file at merge time; it never catches a
contradiction. For each overlap, read that stream's plan and pick one, with
the user:

- **Sequence** — this stream waits for the other to merge, or branches from
  it (stacked; see the `worktree` skill).
- **Extract** — the shared groundwork becomes its own small slug that lands
  first, and both streams build on it.
- **Merge** — they're one feature; fold this brief into the other stream.

Record the choice under the plan's Parallel streams section. A stream with a
brief but no plan yet can't be checked this way. If the brief's Related
streams names one, ask the user what it's going to touch.

If you come across a problem that this stream didn't cause and won't fix, record
it in `brief/found-<branch>.md`: `SKILL.md` "Problems found along the way".
In plan mode, write it down together with the plan.

Anything the plan decides that neither the brief nor the user said goes under
its Assumptions, with the reason. Ask instead of assuming when the answer
would change what gets built.

Once the Affected files are settled, fill the plan's Docs section from the
docs you read: which ones this change will make untrue, and whether it adds
an area that needs a page of its own. Stage 4's docs step works from that
list.

Fill the Proof section with what shows each item of the brief's "What done
looks like" working: a command and what to look for in its output, numbered
as the brief's items, such as `` 1. `./notes add "x" && ./notes list` — the
new note is listed ``. It runs with `sh -c` from the repository's root on
the finished build, and has to exit 0. An item with nothing a command could
show says `None — <why>`, and so does the whole section for a change such as
a refactor.

The command shows the program's output to a person; the tests check it. So
let what the program prints reach the page: don't capture it in a variable,
compare it, or send it to `/dev/null`. A command that passes in silence
shows nothing. For an item where the program is meant to fail, end the
entry with `; echo "exit $?"`: the entry exits 0 and the page shows the
program's error and its exit code, such as `` `./notes remove 9; echo "exit
$?"` — the error, then exit 1 ``.

An item a user sees in the browser is shown by an e2e test instead, when
`CLAUDE.md`'s `E2E:` command runs Playwright Test: `` 1. e2e `saves the
theme` — the saved banner over the form ``. Name the test by its title, or
by its describe blocks' titles and its own joined with ` › `, as Playwright
prints them. A name that tests in several files share names all of them,
and each shot's caption says which file it came from. The runner runs
`E2E:` once for all of them and puts each
screenshot the named test attaches on the page; the test has to pass and
attach at least one. Write the test so that it attaches each screen
explicitly, under a stable name for that screen, as soon as it gets there
and before any assertion about the new behaviour. The runner then runs the
same tests on the code the branch started from, and puts each screen's shot
from there beside the new one. A test that fails there before reaching a
screen marks it new; one that attaches first shows what the screen was:

```ts
await page.goto("/settings");
await testInfo.attach("settings-page", { body: await page.screenshot(), contentType: "image/png" });
```

Not `screenshot: 'on'` in the config: its shots have no screen names.

When `E2E:` runs pytest with pytest-playwright, as a Django project's does,
an `e2e` entry names the test by its function name or its node id, without
the browser in brackets: `` 1. e2e `test_saves_theme` — the saved banner
over the form `` or `` e2e `e2e/test_theme.py::test_saves_theme` ``. A
function name that tests in several files share names all of them; the node
id names one. The
runner has pytest-playwright take one screenshot per test, of the page as
the test ends, so the test needs no screenshot code; it has to use the
`page` fixture. End the test on the screen that shows its brief item, and
use a test per screen worth showing. On the code the branch started from,
the same test usually fails partway, and its shot shows where it got to.

Write the Work order as steps the build takes red, green, refactor. Each
step that changes behaviour names its test: the one that fails until the
step is done. A step that changes none says "none: no behaviour change". The
build commits each named test failing before its code, and `verifier` checks
that order (`3-build.md`), but only for the steps that name a test. A step
with no test named escapes both. If you can't name a step's test, the step
is too big or too vague: split it or make it concrete.

A test that an earlier step's code already makes pass can't fail first, so
it is never a step of its own. Name it as one more test of the step that
makes it pass, such as `` test: e2e `keeps the count`, e2e `ignores a bad
stored count` ``. That holds for a test written for the Proof section too.

When `CLAUDE.md` has an `E2E:` command, a step that changes what a user sees
or does in the UI names an end-to-end test, in `e2e/`, that drives it in the
browser. A unit test of the component can come with it, but doesn't replace
it. The autopilot runs `E2E:` after `Test` at every red and green, so the e2e
test going red counts.

If the plan adds code that can fail at a boundary, follow the `error-handling`
skill: list the failure cases under Tests. If `CLAUDE.md`'s `Errors:` line
says the contract isn't decided, decide it in this plan — and the `Logging:`
contract with it, per the `logging` skill.

If the plan adds or reshapes UI, use the `frontend-design` skill when the
session lists it. If `CLAUDE.md`'s `UI:` line says the visual direction isn't
decided, decide it under the plan's Contracts, so the build session follows a direction
instead of inventing one.

Once `ExitPlanMode` is approved, write the plan into `plans/<slug>.plan.md` in
`plans/TEMPLATE.plan.md`'s shape and commit it.

Approving `ExitPlanMode` approves the plan, not the build. After committing,
stop: don't open a file from the work order, don't do step 1 "while we're
here" — say the plan is committed and name its first step in one line.

Then hand off: `SKILL.md` "Handing off".
