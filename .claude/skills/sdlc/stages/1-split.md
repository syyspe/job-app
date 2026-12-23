# Stage 1 — Split

For work that is too big for one stream: it needs more than one plan and PR.
This session writes one shared document and the streams' briefs. It builds
nothing.

If the work fits one plan and one PR, go back to `1-brief.md`. Two streams
that only make sense merged together are one stream.

## The branch

`backlog-<name>`, from `origin/HEAD`. If a numbered branch was already made for
the work and has nothing committed, rename it: `git branch -m backlog-<name>`.

## Cut the work

Interview the user about the whole first: the problem, what done looks like,
what is out of scope. Then propose the cut, and agree it with them.

- **One plan and one PR per stream.** Each leaves the default branch working
  when it merges.
- **Decisions that block others come first.** What several streams depend on
  is decided here, with the user, and written in the shared document. A
  decision that needs work of its own, such as trying something out, is a
  stream, and the ones it blocks need it.
- **Streams that change the same files run in sequence**, through `needs`.
  The rest can run at the same time.
- **The old way keeps working until a last cut-over stream**, when the work
  replaces something. That stream needs all the others.

## Write it down

1. **The shared document**: copy `brief/TEMPLATE.split.md` to
   `brief/split-<name>.md`. It holds only what more than one stream needs to
   know. What concerns one stream goes in its brief. It has no state column:
   `streams.sh` reads state off git.
2. **A brief per stream**, from `brief/TEMPLATE.md`, numbered in build order
   (`SKILL.md` says how to pick numbers). In each:
   - `needs: [061-run-ownership, 063-json-body-limit]` in the frontmatter:
     the whole slugs of the streams that have to merge before this one starts,
     on one line. Name only the direct ones. `needs: []` when there are none.
   - A link to the shared document, under Related streams.
3. **A `later` row** in the document's table for a stream that is still too
   vague to brief. Don't write a brief to fill the gap.

The table's Needs column is for the reader. The `needs:` line in the brief is
what counts.

If you come across a problem that this stream didn't cause and won't fix, record
it in `brief/found-<branch>.md`: `SKILL.md` "Problems found along the way".

## Check and ship

Commit, then:

```bash
bash .claude/skills/sdlc/streams.sh HEAD
```

It reads this branch as if it had merged. Each new stream says `ready` or what
it waits for. Fix `(no such stream)` and `an unreadable needs line`. If no
stream of the split is ready, and they wait only for each other, the needs go
in a circle: cut it.

Then ship by Stage 4's light path. The briefs only count once they're on the
default branch. In the PR, say which streams can start first.
