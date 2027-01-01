# Found along the way — 073-stop-after-throw

- `e2e/agentRuns.spec.ts:106`: fails intermittently in full runs (1 of the
  verifier's 4). The test reloads and expects its new draft on page 1, but
  `PAGE_SIZE` is 3 and the specs share one database, so rows that another spec
  adds meanwhile push it to page 2 and the click times out. (found in Ship)
- `e2e/archive.spec.ts:34`: fails intermittently in full runs (2 of the
  verifier's 4). After a save, a 5 s expectation times out: at line 45 the
  Company field still holds "Archivco", at line 55 the archived row is still
  visible. The cause isn't known. (found in Ship)
