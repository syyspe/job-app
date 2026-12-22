---
slug: 064-local-times
date: 2026-12-22
---

# Show database times in local time

## Problem

The API sends database times as `YYYY-MM-DD HH:MM:SS` in UTC with no zone
marker, and `src/lib/dates.ts` parses them as local time. An application's
"Created" and "Updated" are 2 or 3 hours off in Finland. The day shown for an
untitled ad in the inbox can be the previous one.

## What done looks like

1. "Created" and "Updated" show the browser's local time, in summer and
   winter time alike.
2. An untitled ad's label shows the local day it was first seen.
3. Agent run times, which carry a `Z`, are unchanged.
4. "Date applied" and "Deadline", which are plain dates, are unchanged.
5. A test fails on the old code whatever the machine's time zone is.

## Approach

Fix the parsing in `formatTimestamp` and `formatDay`: a time without a zone
marker is UTC. The API and the database stay as they are.

Rejected: sending ISO times from the API, which also changes what `mcp/` and
the runner read.

## Out of scope

- The times Claude Desktop gets through `mcp/`.

## Open questions

- How the tests fix the time zone: for the whole suite, or in the date tests
  only? Today's test expects UTC input to come out unchanged.

---

**Next stage:** run `/sdlc`.
