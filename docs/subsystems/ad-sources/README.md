# Ad sources

<!-- sources: agent/runner/commands/collect.ts agent/runner/lib/sources/ agent/runner/lib/collectRun.ts agent/runner/lib/mailbox.ts agent/runner/lib/politeHttp.ts agent/runner/lib/fetch*.ts agent/runner/lib/screen.ts agent/runner/lib/titleRules.ts -->

Up: [architecture](../../architecture.md) · Index: [content plan](../../content-plan.md)

## Purpose

Where ads come from: reading job alert emails, turning each into ads, rejecting
some by title, and later opening the pages of the promising ones. Judging an ad
is [model-steps](../model-steps/README.md); what the server does with one is
[ad-inbox](../ad-inbox/README.md).

## Where to look

| Task or question | Go to |
|---|---|
| Set up the mailbox or enable a source | [README](../../../README.md), "Alert sources" |
| A site changed its emails or pages | Its file in `agent/runner/lib/sources/`; the opening comment describes the markup it expects |
| Add a source | [Adding a source](#adding-a-source) |
| What a connector must provide | `@file agent/runner/lib/sources/types.ts` |
| Pull text, links or JSON-LD out of HTML | `@file agent/runner/lib/sources/html.ts` |
| Request limits, headers, redirects | `@file agent/runner/lib/politeHttp.ts` |
| What became of one ad's fetch | Its `fetch ad <id>` lines in the run's output: see [runner](../runner/README.md#summary-and-output) |
| Which ads get their page opened | `wanted` in `@file agent/runner/lib/fetchRun.ts` |
| How a title is rejected | `@file agent/runner/lib/titleRules.ts` |
| Why Duunitori may be fetched | [job-search-agent](../../job-search-agent.md), section 10 |

## The sources

| Id | Mode | Company from | Ad text from |
|---|---|---|---|
| `academicwork` | automatic | The page | First `<section>` of `<main>` |
| `valtiolle` | automatic | The email | `<article>`; the page's JSON-LD adds company and deadline |
| `nordea` | automatic | Always "Nordea" | The `jobdescription` span |
| `duunitori` | handover | The email, else the page | The page's JSON-LD |

**Mode decides where an ad waits**, not whether it is fetched. An automatic
source's ads wait in `new`, a hand-over source's in `awaiting_handover`, where
the user can also supply the text through Claude Desktop. All four have a
`fetchAd`.

## From an email to a ready ad

Collecting, in `agent:collect` and as the first step of `agent:run`:

1. `openMailbox` opens INBOX read-only. `messagesAfter` yields the messages
   above the stored UID, in order.
2. The first enabled connector whose `matches` accepts the message parses it.
   `parseAlert` reads the email only. It keeps links that are `https` on the
   connector's own hosts, and stores them without the query string.
3. Each candidate goes to `POST /api/ads`. The server answers 201 for a new ad
   and 200 for a known one, by source and external id.
4. Once all of a message's ads are in, the stored UID moves past it.
5. `screenNewAds` moves each `new` ad whose title matches a reject phrase to
   `title_rejected`, and the other hand-over ads to `awaiting_handover`.

Fetching, only in `agent:run`, after the [pre-screen](../model-steps/README.md):

6. For each enabled source with `fetch: "automatic"`, the default,
   `fetchSource` takes its waiting ads that the pre-screen called promising,
   oldest first.
7. `fetchAd` gets the ad's own page through `PoliteHttp` and extracts the text.
8. `applyFetch` turns the result into a move:

| Result | The ad |
|---|---|
| `ok` | To `ready` with its text; the server may answer `duplicate` |
| `ok`, but the API refuses the text as too large (413) | Stays without the text; one attempt is counted with `too_large`, and the third fails it |
| `gone` (404, 410) | To `failed` at once |
| `failed` | Stays; one attempt is counted, and the third fails it |
| `blocked` (401, 403, 429, 503) | Untouched; the source's day ends |

## Rules

- **A connector reaches the network only through `PoliteHttp`.** It allows only
  `https` on `fetchHosts`, for every redirect too, sends no cookies, waits
  `minDelayMs` between requests and stops at `dailyOpenCap` or the first block.
  The count and the block are kept on disk, so they hold across runs that day.
- **Emails and pages are untrusted.** A link to any other host is dropped.
  Valtiolle's links go through a click tracker: the target is decoded from the
  link, and the tracker is never requested.
- **A source that fetches can't be enabled without `termsCheckedOn`**, the date
  the user read the site's terms.
- **Title phrases match whole words**, ignoring case. Letters of any script
  count, so `intern` doesn't match `international`.

## Adding a source

1. Write `agent/runner/lib/sources/<id>.ts` against the contract in `types.ts`.
   Start it with a comment on what identifies its alerts and where each value
   sits, as the others do.
2. Add it to `CONNECTORS` in `@file agent/runner/lib/sources/index.ts`. The first
   match in that order takes a message.
3. Add a synthetic alert and page to `fixtures/`, and a test beside the
   connector. Real samples stay outside the repository.
4. Add its label to `@file src/lib/sources.ts`. The server needs no change: it
   accepts any source name.
5. The user enables it under `sources` in `config.json`.

Don't rename an id later. It is half of an ad's unique key, so known ads would
come in again.

## Gotchas

- **An alert that parses to nothing is the sign of a changed layout.** It is
  recorded as `empty_alert` and reported in the summary, and the message is
  still passed: fixing the connector doesn't reread it.
- **Enabling a source doesn't backfill.** Messages no enabled source claims are
  passed too.
- **If the server renumbers the mailbox** (a new `uidValidity`), all of INBOX is
  read again. Ads still stored are recognised by their key.
- **An error while ingesting stops collecting**, and the same message comes
  first next time. A connector must therefore never throw on odd markup.
- **`fetch: "requested"` fetches nothing**, despite its name. A hand-over
  source's ads then wait for `handover_ad` in `mcp/` or expire. An automatic
  source's stay in `new`, as they never expire.
- **An ad too large to store is fetched again** on later runs, until its third
  attempt. Any other refusal by the API ends the fetch step.
- **HTML is read with regular expressions**, so attribute order and class names
  in the patterns matter.
- Duunitori's closing dates have no year. The connector picks the next such date
  on or after the email's own.

## Tests

A test beside each connector, on `fixtures/`; the `alert` and `fixture` helpers
are in `agent/test/fakeSources.ts`. `collectRun` and `fetchRun` run against the
fake job-app, `politeHttp` against an injected `fetch` and clock. `screen.ts` is
covered through the runs that call it.

## Related

- [runner](../runner/README.md) — the daily run, the config loaders and the
  state files used here
- [ad-inbox](../ad-inbox/README.md) — states, attempts and duplicates
- [job-search-agent](../../job-search-agent.md) — section 6 is the connector
  contract
