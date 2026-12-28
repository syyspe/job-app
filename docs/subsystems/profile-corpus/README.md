# Profile corpus

<!-- sources: agent/lib/ agent/profile/ -->

Up: [architecture](../../architecture.md) · Index: [content plan](../../content-plan.md)

## Purpose

A local search index over the user's own CVs, letters and notes. Evaluating and
drafting an ad search it through one tool, `search_profile`. It holds no job-app
credentials, because it is what a model step can reach.

This page also covers `agent/lib/`, the two helpers all of `agent/` shares.

## Where to look

| Task or question | Go to |
|---|---|
| Configure the corpus or Ollama | [README](../../../README.md), "Profile corpus" |
| Config keys and their checks | `@file agent/profile/lib/config.ts` |
| Which files are indexed | `@file agent/profile/lib/corpus.ts` |
| How text is cut up | `@file agent/profile/lib/chunk.ts` |
| Change what the model is told about the tool | `@file agent/profile/lib/searchTool.ts` |
| How the index is stored | `@file agent/profile/lib/store.ts`, the only file that knows |
| Where the agent's files live: config, credentials, prompts, eval cases, state, index | `@file agent/lib/paths.ts` |
| Fail with a message for the user | `CliError` in `@file agent/lib/cliError.ts` |

## Building the index

`npm run profile:index`, or the sync step in [runner](../runner/README.md):

1. `loadProfileConfig` reads `config.json` and adds `syncFolder`, if set, as one
   more `style` entry.
2. `listCorpusFiles` walks the entries for `.txt` and `.md`. Other files are
   listed as skipped. A file reached from two entries is an error, because its
   label would be ambiguous.
3. The caller checks Ollama with `checkOllama`.
4. `buildIndex` drops files that are gone, and skips a file whose SHA-256 and
   label haven't changed. The rest are cut into chunks of whole paragraphs, up
   to 1500 characters, and embedded 16 at a time. A longer paragraph is split.
5. The embedding model's name is stored last. A model change wipes the index
   first, so an interrupted rebuild leaves an index that search refuses.

**Labels.** `facts` is the truth about the user. `style` is only an example of
tone. Every search result carries its label, and the tool's description tells
the model that a `style` result never supplies a fact.

## A search, end to end

1. The model calls `search_profile` with a query, and optionally a label and a
   limit of 1 to 20.
2. `searchIndexFile` opens the index read-only for this one search. A rebuild
   between two calls is therefore seen, and a missing index is an error of the
   call, not of startup.
3. It refuses if there is no completed build, or if the model or the vector size
   doesn't match. The message says to run `npm run profile:index`.
4. It embeds the query, scores every chunk by cosine similarity in JavaScript
   and returns the best.

Three callers share this: the stdio server in `@file agent/profile/index.ts`
for `claude -p` steps, the runner in-process for Claude API steps, and
`npm run profile:search`. The first two share the description and schema in
`searchTool.ts`, so they can't drift apart.

## Rules

- **`agent/profile/` never imports `agent/runner/`.** The other way is fine.
- **The stdio server writes nothing to stdout.** It is the JSON-RPC channel. The
  commands do print their results there.
- **Every command runs under `runCommand`.** A `CliError` prints one line to
  stderr and sets its exit code: 2 for configuration, 1 for a failure at run
  time. Any other error keeps its stack.
- **`checkOllama` returns a reason, never throws**, so that the daily run can
  skip the model steps and go on.

## Gotchas

- **Changing the corpus does nothing until the next build.** The daily run
  rebuilds only when `syncFolder` is set.
- **A marked attachment that isn't `.txt` or `.md` is copied but not indexed.**
  The build output lists it as skipped.
- **Before the first sync, `syncFolder` may not exist**, and `profile:index`
  then exits 2. Create it, or run `profile:sync`.
- The index holds the full text of the corpus, unencrypted. It can be deleted
  and rebuilt at any time.

## Tests

A test beside most files; `store.ts` and `searchTool.ts` are covered through
the build, search and server tests. The commands and the stdio server are run
as processes on `agent/test/profileFixture.ts`, with a fake Ollama.

## Related

- [model-steps](../model-steps/README.md) — the steps that search
- [runner](../runner/README.md) — sync, which feeds `syncFolder`
- [job-search-agent](../../job-search-agent.md) — the agreed contract
