# Found along the way — 068-agent-evals

- `e2e/archive.spec.ts:13`: its row can leave page 1 when parallel specs add
  three newer applications while it runs, as the e2e list shows three rows a
  page and all specs share one user. The spec then fails now and then, without
  a fault in the app. `applications.spec.ts` had the same race and was fixed
  here, by sorting on a late deadline. (found in Build)
