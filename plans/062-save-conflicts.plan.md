---
brief: brief/062-save-conflicts.md
branch: 062-save-conflicts
date: 2026-12-22
---

# Saving an application keeps newer changes — Plan

## Context

A new `PATCH /api/applications/:id` takes each edited field with the value it
was edited from:

```json
{ "notes": { "from": "old text", "to": "new text" } }
```

In one transaction the server compares every `from` with the row, builds the
merged application, validates it as a whole and writes it. A `from` that
doesn't match is a 409 and nothing is saved. The `PUT` stays as it is, for
`mcp/`.

The edit form gets its own component, because it now differs from the add form
in what it holds and in what a submit means. It holds three things, and three
pure functions in `src/lib/applicationEdits.ts` work on them:

```ts
export interface ApplicationEdit {
  base: ApplicationInput             // the values the edits are made from
  input: ApplicationInput            // what the form shows
  newer: Partial<ApplicationInput>   // refused fields: the value to show below
}
export interface SaveOutcome {
  saved?: Application    // the save went through
  latest?: Application   // it was refused; the application as it is now
}
```

- `changesOf(edit)`: every field where `input` differs from `base`, as
  `{ from: base, to: input }`.
- `afterRefusal(edit, latest)`: `edited` is the fields where `input` differs
  from `base`. `base` becomes `latest`. `input` keeps the edited fields and
  takes the others from `latest`. `newer` gets `latest`'s value for each
  edited field where `latest` differs from the old `base` or that was already
  in `newer`.
- `afterSave(edit, submitted, saved)`: `typedSince` is the fields where
  `input` differs from `submitted`, the input that was sent. Those keep their
  typed value in `input` and take `base` from `submitted`, not from `saved`:
  otherwise a value that arrived with the answer would be overwritten unseen
  by the next save. Every other field takes `saved` in both. `newer` is
  emptied.

## Affected files

Server:

- `server/routes/applications.ts` — new `changesHandler`, mounted as
  `router.patch('/applications/:id', …)`. `updateHandler` calls the extracted
  `updateApplication` and behaves as before.
- `server/lib/applications.ts` — `updateApplication(db, existing, input)`: the
  `UPDATE` and the `touchApplication` that are now in `updateHandler`.
  `mergeChanges(row, changes)`: returns the merged input, or throws the 409.
- `server/lib/validation.ts` — the `ApplicationChanges` type
  (`Partial<Record<keyof ApplicationInput, { from: string; to: string }>>`)
  and `validateChanges(body)`.
- `server/models/application.ts` — `toInput(row): ApplicationInput`, which
  `mergeChanges` compares against and merges into.
- `server/routes/applications.changes.test.ts` — new: the route's tests. A
  file of its own, so `applications.test.ts` doesn't change here.

Client:

- `src/types.ts` — `ApplicationChanges`, beside `ApplicationInput`.
- `src/lib/applicationEdits.ts` — new: the types and functions above, and
  `toInput(application)`, moved from `ApplicationDetail.tsx`.
- `src/lib/applicationEdits.test.ts` — new.
- `src/lib/api.ts` — `updateApplication` (`PUT`) is replaced by
  `saveApplicationChanges(id, changes)` (`PATCH`). `checkOk` throws
  `ApiError extends Error`, exported and with the same message, where it threw
  a plain `Error`. It means "the server answered, and refused".
- `src/lib/dates.ts` — `formatDateOrText`: `formatDate`, or the text itself
  when it isn't a valid date.
- `src/components/ApplicationFields.tsx` — new: the field components moved out
  of `ApplicationForm.tsx`, exported as one `ApplicationFields` with props
  `{ input, newer?, onChange }`. Step 5 adds the newer value below a field.
- `src/components/ApplicationForm.tsx` — only the add form is left: props
  `submitLabel` and `onSubmit`. `initial`, `children` and `actions` go.
- `src/components/ApplicationForm.test.tsx` — the three tests that pass
  `initial` move to the edit form's test.
- `src/components/ApplicationEditForm.tsx` — new: holds the `ApplicationEdit`.
  Props `application`, `onSave: (changes) => Promise<SaveOutcome>`, `children`
  and `actions`.
- `src/components/ApplicationEditForm.test.tsx` — new.
- `src/components/ApplicationDetail.tsx` — renders `ApplicationEditForm`. The
  prop `onUpdate` keeps its name and becomes
  `(changes: ApplicationChanges) => Promise<SaveOutcome>`.
- `src/components/ApplicationList.tsx` — the type of `onUpdate`, twice.
- `src/components/ApplicationsView.tsx` — `handleUpdate` leaves
  `changeHandlers` for a `saveHandler(run, reload)` that returns the outcome.
  `useApplications` is at the 40-line limit, so its list, page size, `reload`,
  `load` and effect move to a hook `useLoadedApplications(run)` in this file.
- `src/components/ApplicationsView.test.tsx` — tests for the outcome.
- `src/applications.css` — `.newer-value`.
- `e2e/saveConflicts.spec.ts` — new: one test per brief item 1 to 6.

## Work order

1. PATCH saves the edited fields: `validateChanges`, `toInput`,
   `updateApplication`, `mergeChanges` without its conflict check, and the
   route. The handler validates the body, then runs find (404 if it isn't the
   caller's), merge, `validateInput(merged)` and `updateApplication` in
   `db.transaction(…).immediate(…)`, and answers like the `PUT`. Immediate, so
   that a second process can't write between the read and the write.
   — test: in `applications.changes.test.ts`, `saves the given fields and keeps
   the others`, `checks the rules across fields on the merged result`, `an empty
   object changes nothing, updated_at included`, `rejects a malformed change
   with 400`, `404s for an unknown id and for another user's application`,
   `401s with no cookie`, `an upload or an edited attachment since doesn't
   refuse the save`
2. PATCH refuses a stale edit: `mergeChanges` collects every field whose `from`
   isn't the row's value and throws `HttpError(409, 'not saved, changed
   elsewhere: dateApplied, notes')`, with the fields in the order of
   `ApplicationInput`. The conflict check comes before the validation of the
   merged result. — test: in `applications.changes.test.ts`, `a stale from
   value is a 409 that names every such field, and saves nothing`. Step 1's
   attachment test guards this step too: it must stay green.
3. Split the edit form from the add form: create `ApplicationFields.tsx` and
   `ApplicationEditForm.tsx`, move `toInput` and the three `initial` tests, and
   extract `useLoadedApplications`. The edit form still sends the whole input
   through the `PUT` here. The moved tests pass `application` instead of
   `initial`. — test: none: no behaviour change
4. Save sends only the edits: `changesOf` and `afterSave`,
   `saveApplicationChanges`, and `saveHandler` returning `{ saved }`. The form
   applies `afterSave` with a functional state update. It ignores a submit
   while its save is still running: a double click would otherwise send the
   same `from` twice and be refused because of its own first save. `saved` is
   set before the list reloads, so a failed reload doesn't leave the form on
   its old base. A refusal shows the server's message as a toast, through
   `run`, and leaves the form alone.
   — test: e2e `saving keeps a change made elsewhere to another field`, e2e
   `a save is refused when the edited field changed elsewhere`, e2e `after a
   save the form shows the saved application and saves again`, e2e `uploading
   and editing an attachment never refuses a save`, which passes before this
   step too; the `changesOf` and `afterSave` cases in
   `applicationEdits.test.ts`, with one for text typed while the save runs; in
   `ApplicationEditForm.test.tsx`, `a second submit while saving is ignored`
   and `shows the saved application`
5. Show the newer value after a refusal: `afterRefusal`, `ApiError`, and the
   newer value below the field. `saveHandler` notes in its `catch` that the
   error is an `ApiError` and rethrows it, so that `run` shows the toast. Then
   a second `run` calls `listApplications()` and returns the row with that id
   as `latest`, without putting the list into state (see Assumptions). With no
   `latest`, the form stays as it is. — test: e2e `the newer value shows below
   the field and the next save goes through`, e2e `the rules across fields hold
   for the merged result`; the `afterRefusal` cases in
   `applicationEdits.test.ts`; in `ApplicationEditForm.test.tsx`, `shows the
   newer value read-only, labelled by its field`; in
   `ApplicationsView.test.tsx`, `a refused save keeps the typed text and shows
   the newer value` and `a refused save whose refetch fails keeps the typed
   text`

### The newer value's look

It follows `CLAUDE.md`'s `UI:` line and reuses the open questions block: accent
tint and the 4px accent spine, since this is something that needs the user.
`.newer-value` shares `.open-questions`' spine rules by adding its selector to
them, with `--r-sm`, `--fs-sm` and tighter padding.

- It sits directly below its field and outside the `label`, as a
  `role="group"` named, for example, `Newer value of Notes`.
- First line, muted: "Changed elsewhere. Save again to replace it with yours."
- Then the value in `--ink`, with `white-space: pre-wrap` and
  `overflow-wrap: anywhere`. Status through `STATUS_LABELS`, dates through
  `formatDate`, and an empty value as "Empty" in muted text.

### The e2e spec

Each test creates its application with `page.request.post`, which shares the
page's session, with a unique company name and the deadline 2099-01-01, and
keeps its id. `test.afterEach` deletes it with `page.request.delete`, so a
failed test leaves no row behind: with three to a page, leftovers would push
the next test's row to page 2. After login it sets "Sort by" to Deadline:
latest first is the default direction, so the row stays on page 1 whatever
other specs add.
"Elsewhere" is a `page.request.put` with all seven fields, which is what
`update_application` sends.

A helper in the spec does every save and waits for that one save, in this order:

- Dismiss the toasts on screen, by clicking every `Dismiss: …` button in one
  `evaluateAll`, so that none expires between finding and clicking it. Wait
  until none is left. An earlier toast can then not pass for this save's.
- Start `page.waitForResponse` for a `PUT` or `PATCH` whose path is
  `/api/applications/` and the id, then click Save and await the response.
  Both methods, so that it works on the old code too.
- Wait for a `Dismiss: …` button: this save's toast, of either kind.
- Wait for what the form shows once the save has settled, given by the test
  as an `expect` with a 2 second timeout whose failure is caught. A refusal's
  toast comes before the refetch, so the toast alone is too early. On the old
  code the state never comes, and the shot is taken after the 2 seconds.

| Shot | Settled when |
|---|---|
| `saved-other-field`, `first-save` | Notes has the value from elsewhere |
| `refused-save`, `newer-value` | the group `Newer value of Notes` is visible |
| `saved-again` | that group is gone |
| `merged-rule` | Status is `applied` |
| `second-save`, `saved-after-attachments` | the toast is enough: it comes after the list has reloaded |

Then attach the screenshot, and only then assert, with ordinary uncaught
`expect`s. Every shot is taken with `fullPage: true`, so the whole open row is
in it. No wait uses `networkidle`: once it has fired for a page, it returns at
once.

The newer-value test attaches `newer-value` after the refusal and `saved-again`
after the next save. The test that saves twice attaches `first-save` and then
`second-save`. The other tests attach one shot each.

The merged-rule test starts from a draft that has a date. Elsewhere its status
becomes applied; the form then clears the date and saves. The server answers
400 `dateApplied is required unless status is draft`. The form then shows
Applied, and the date is still cleared.

## Assumptions

- A new `PATCH` route rather than an extended `PUT` — the brief accepts either.
  The `PUT` means "all seven fields", and two body shapes on one route would
  put the code `mcp/` relies on at risk.
- The 409 carries only `error` and `requestId`; the client reads the newer
  values from `GET /applications` — `CLAUDE.md`'s error contract fixes the
  body's shape, and changing it needs its own brief. A change between the two
  requests is harmless: the value shown is the one the next save is made
  against.
- The toast uses the API's field names, such as `dateApplied`, as the existing
  400s do. The block below the field sits under the visible label.
- A refused save's refetch isn't put into the list state — a changed deadline
  or status, a new row or an archiving elsewhere could move the open row off
  the page, which unmounts the form and loses the typed text. The row's header
  shows its old values until the next reload.
- Refetching follows any refusal the server answers with, not only a 409 — a
  400 for the merged result is about a value the form doesn't show yet, so the
  user couldn't tell what to fix.
- After a refusal, fields the user hasn't edited take the newer values — the
  base moves to the latest application, so leaving old text in them would count
  as an edit.
- The form still ignores ordinary reloads, such as after an upload — following
  them would move the base without telling the user, and a conflict would go
  unseen.
- A field changed elsewhere to the same value the user typed is still a
  refusal — the brief says a field that changed elsewhere is refused. The next
  save then has nothing to send for it.
- Entering a date on a draft also sets its status, so both count as edited —
  the form shows both, and the user saves what it shows.
- Save with no edits sends `{}` and shows "Application saved" as today — the
  form then picks up the current application.
- A newer date that isn't `YYYY-MM-DD` is shown as it is — the API accepts any
  text, and `formatDate` throws on it, which would take the screen and the
  typed text down. Checking dates where they enter the API is a change of its
  own.
- `PATCH` carries the old and new notes, so notes over about 50 kB reach the
  100 kB JSON limit, where the `PUT` allowed twice that. The result is the 413
  message with the text kept. Accepted: such notes are unlikely, and
  `063-json-body-limit` raises the limit.

## Parallel streams

- `061-run-ownership` and `063-json-body-limit` — neither has a committed plan
  to compare with. As the brief says, they share no production code with this
  one, and the later one to merge keeps both sides in `docs/`. This plan
  leaves `applications.test.ts` alone, so that overlap with 063 is gone.
- `065-forms-keep-text` — changes `ApplicationForm.tsx` and
  `ApplicationsView.tsx`; sequence: it waits for this one. It finds the add
  form alone in `ApplicationForm.tsx`.

## Tests

- New: `server/routes/applications.changes.test.ts` (steps 1 and 2),
  `src/lib/applicationEdits.test.ts` and
  `src/components/ApplicationEditForm.test.tsx` (steps 4 and 5),
  `e2e/saveConflicts.spec.ts` (steps 4 and 5).
- Updated: `ApplicationForm.test.tsx` loses the three `initial` tests to the
  edit form's test (step 3). `ApplicationsView.test.tsx` gains the refused-save
  tests (step 5).
- Unchanged and still passing: `mcp/tools/applications.test.ts`, and the `PUT`
  tests in `applications.test.ts` and `applications.timestamps.test.ts`.
- Failure cases of `PATCH /applications/:id`:
  - body not a JSON object: 400 `request body must be a JSON object`
  - a key that isn't one of the seven fields: 400 `unknown field: archived`
  - a field without string `from` and `to`: 400 `notes must have a string from
    and to`
  - a merged result that breaks a rule: 400 with `validateInput`'s message
  - a field changed elsewhere: 409 that names it
  - unknown id, or another user's application: 404 `not found`
  - no session: 401
- Failure cases in the client: a refusal keeps the typed text; a refusal whose
  refetch also fails, or no answer at all, keeps the form exactly as it was; a
  401 logs out as before.
- Verification command: `npm test -- --maxWorkers=2`, `npm run lint`,
  `npm run build`, and `npx playwright test` with ports 5173 and 3001 free.

## Docs

- Update: `docs/subsystems/applications/README.md` — the `sources` line gains
  `src/lib/applicationEdits.ts`. The route table gains `PATCH` and says who
  uses the `PUT`. "Rules for the fields" gains the compare and the merge. "The
  screen" gains the edit form, its base, and why a refusal doesn't reload the
  list. The gotcha "An open row can overwrite newer changes" goes; the short
  window left in `update_application` replaces it. The Tests section names the
  new files.
- Update: `docs/subsystems/web-core/README.md` — `checkOk` throws `ApiError`,
  and saving an application is one more caller that needs to know the outcome.
- Update: `docs/data-model.md` — the client-only types and "Adding a field":
  `ApplicationChanges` exists on both sides, and a new field goes into the
  field list in `applicationEdits.ts` and into `toInput` on both sides.
- Update: `docs/baseline-bugs.md` — the state of stream 062, and bug 6's
  gotcha.

## Proof

1. e2e `saving keeps a change made elsewhere to another field` — the saved
   role beside the notes that were changed elsewhere
2. e2e `a save is refused when the edited field changed elsewhere` — the
   message that names notes, with the typed text still in the form
3. e2e `the newer value shows below the field and the next save goes through`
   — the newer notes below the field, then the saved form without them
4. e2e `after a save the form shows the saved application and saves again` —
   the form after the first save and after the second
5. e2e `uploading and editing an attachment never refuses a save` — the
   uploaded file, its edited copy and "Application saved"
6. e2e `the rules across fields hold for the merged result` — the message that
   a date is required, with the status now Applied
7. `npx vitest run mcp/tools/applications.test.ts -t update_application --reporter=verbose`
   — the `update_application` tests, unchanged, pass against the real API

---

**Next stage:** run `/sdlc`.
