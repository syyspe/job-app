---
brief: brief/065-forms-keep-text.md
branch: 065-forms-keep-text
date: 2026-12-22
---

# Add forms keep their text when the request fails — Plan

## Context

Both add forms get the same behaviour, so it lives in one hook that they
share, `src/lib/useAddForm.ts`. Its final shape, after step 3:

```ts
// `onSubmit` says whether the add went through; the form clears only then.
export function useAddForm<T>(emptyInput: T, onSubmit: (input: T) => Promise<boolean>) {
  const [input, setInput] = useState(emptyInput)
  const [adding, setAdding] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setAdding(true)
    const added = await onSubmit(input)
    setAdding(false)
    if (added) setInput(emptyInput)
  }

  return { input, setInput, adding, handleSubmit }
}
```

`onSubmit` never rejects: it ends in `run` (`src/lib/apiAction.ts`), which
catches everything and shows the toast. So the hook needs no `try`/`finally`.

The answer comes from `change` in each view, which records it inside the task,
before the list reloads, as `onSaveAttachmentText` does:

```ts
async function change(call: () => Promise<unknown>, message: string): Promise<boolean> {
  let done = false
  await run(async () => {
    await call()
    done = true
    await reload()
  }, message)
  return done
}
```

The other handlers built on `change` now resolve to a boolean too. Their props
return `void`, so nothing else changes.

## Affected files

- `src/lib/useAddForm.ts` — new: the hook above.
- `src/components/ApplicationForm.tsx` — uses the hook instead of its own state
  and `handleSubmit`. `onSubmit` becomes
  `(input: ApplicationInput) => Promise<boolean>`. The submit button gets
  `disabled={adding}`.
- `src/components/UserForm.tsx` — the same, with `UserInput`.
- `src/components/ApplicationsView.tsx` — `change` and the `Change` type return
  `Promise<boolean>`; `AddPanel`'s `onAdd` has the same return type;
  `ApplicationsView`'s `handleAdd` returns what `apps.handleAdd` said, after
  `list.resetPage()`.
- `src/components/AdminView.tsx` — `change` in `useUsers` returns
  `Promise<boolean>`.
- `src/components/ApplicationForm.test.tsx`,
  `src/components/UserForm.test.tsx`,
  `src/components/ApplicationsView.test.tsx`,
  `src/components/AdminView.test.tsx` — see Tests.
- `e2e/addForms.spec.ts` — new: one test per brief item.

## Work order

1. Application form keeps its text: `useAddForm` without `adding`, used by
   `ApplicationForm`; `change`, `Change`, `onAdd` and `handleAdd` in
   `ApplicationsView.tsx` return the boolean — test: e2e `a failed add keeps
   the typed application`; in `ApplicationForm.test.tsx`, `keeps the typed
   values when the add fails`; in `ApplicationsView.test.tsx`, `a failed add
   keeps the form filled in`, and `the add form clears when only the reload
   fails`, which passes before this step too and guards it
2. User form keeps its text: `UserForm` uses `useAddForm`, and `change` in
   `AdminView.tsx` returns the boolean — test: e2e `a failed add keeps the
   typed user`; in `UserForm.test.tsx`, `keeps the typed values when the add
   fails`; in `AdminView.test.tsx`, `a taken username keeps the form filled
   in`. Three more pass before this step and guard it: `the add form clears
   when only the reload fails` in `AdminView.test.tsx`, e2e `both add forms
   clear after a successful add`, e2e `both add forms clear when only the list
   reload fails`
3. Submit button is disabled while adding: `adding` in `useAddForm`, and
   `disabled={adding}` on both submit buttons — test: e2e `both add forms add
   once while the request runs`; in `ApplicationForm.test.tsx` and
   `UserForm.test.tsx`, `the submit button is disabled until the add succeeds
   or fails`

### The e2e spec

Each test logs in and fills the form with a unique company or username
(`randomUUID()`), and attaches full-page screenshots with `testInfo.attach`,
as `attachShot` in `e2e/saveConflicts.spec.ts` does. It waits for the toast
(or, in the last test, for the request to be sent), takes the shot, and only
then asserts on the form. A cleared form follows the toast by a moment, so
where clearing is expected, wait for it before the shot. That wait also
passes on the old code, which clears at once.

An `afterEach` deletes, through `page.request`, the applications whose company
the test made up. `page.request` isn't caught by `page.route`. The users stay,
as in `e2e/admin.spec.ts`.

- `a failed add keeps the typed application`: `page.route` answers the POST to
  `**/api/applications` with 500 `{"error": "internal server error"}` and lets
  other methods continue. All seven fields are filled in, with long notes.
  After the error toast every field holds what was typed. Shot:
  `failed-application`.
- `a failed add keeps the typed user`: adds `TEST_USERNAME`, with role Admin,
  so the real server answers 409 `username taken`. Username, password and role
  stay. Shot: `failed-user`.
- `both add forms clear after a successful add`: real requests, first an
  application, then a user on the Admin page. Shots: `added-application`,
  `added-user`.
- `both add forms clear when only the list reload fails`: once each page's list
  has loaded, `page.route` answers GETs to `**/api/applications` and
  `**/api/users` with a 500 and lets the POSTs continue. After the error toast
  the form is empty, and a `page.request` GET finds the row exactly once.
  Shots: `application-reload-failed`, `user-reload-failed`.
- `both add forms add once while the request runs`: `page.route` counts the
  POSTs and holds each until the test releases it. Submit with `dblclick()`,
  take the shot, and assert that the button is disabled and keeps its label.
  Press Enter in Company (or Username), then release. After the success toast
  the count is 1 and the button is enabled. Shots: `adding-application`,
  `adding-user`.

## Assumptions

- The two forms share a hook, which the brief doesn't mention. The logic is
  the same in both, and written out in `UserForm` it would take that function
  past the 40-line lint limit (it is at 39).
- Only the submit button is disabled while the request runs, as the brief says,
  not the fields. Text typed into the form during that time is cleared with the
  rest when the add succeeds, and stays when it fails. Keeping it after a
  success would leave a half-filled form, against items 3 and 4.
- The disabled button gets no new style. `.button` has no general disabled
  look; the Draft and run buttons, which are also disabled while busy, have
  none either. Adding one would change those screens too.
- A `disabled` state is enough, without the `useRef` guard in
  `ApplicationEditForm`: React applies a state change made in a submit event
  before the next event, and browsers don't submit on Enter while the form's
  submit button is disabled.
- After a failed reload the user sees only the reload's error toast, not
  "Application added". That is how `run` works today for every change.
- A failed add still takes the list back to page 1, as today.

## Tests

- New: the tests named in the Work order.
  - `keeps the typed values when the add fails`: `onSubmit` resolves to
    `false`.
  - `the submit button is disabled until the add succeeds or fails`: a
    `test.each` over `true` and `false`, with an `onSubmit` promise the test
    resolves itself. The button is disabled with the same name, then enabled.
- Updated, in the `Red:` commit of the step that changes the form:
  - `ApplicationForm.test.tsx`, `clears the add form after submit`, and
    `UserForm.test.tsx`, `submits the username, password and role, then clears
    the form`: `onSubmit` resolves to `true`, and the first cleared field is
    awaited.
  - `ApplicationsView.test.tsx`, `the add form stays open and empties after a
    successful add`: the empty Company field is awaited, as the form now clears
    just after the toast.
- Failure cases: no new boundary. The ones the forms now react to are a
  refused add (4xx or 5xx: text stays, server's message as a toast) and a
  failed reload after an add (form clears, error toast).
- Verification command: `npm test -- --maxWorkers=2`, `npm run lint`,
  `npm run build`, and `npx playwright test` after checking that ports 5173 and
  3001 are free.

## Docs

- Update: `docs/subsystems/applications/README.md` — the gotcha "The add form
  clears even if the request fails" goes. Beside the add panel, say when the
  form clears. "Tests" lists the e2e specs: add `addForms`.
- Update: `docs/subsystems/accounts/README.md` — the gotcha about the "Add a
  user" form goes.
- Update: `docs/subsystems/web-core/README.md` — `src/lib/useAddForm.ts` joins
  its `sources`, with a line on the hook. "A caller that needs to know whether
  the task worked" now also covers `change` in both views.
- Update: `docs/baseline-bugs.md` — the state of stream 065, and bug 7's
  gotcha links.
- Update: `docs/content-plan.md` — its counts of source files, for the new
  file.

## Proof

1. e2e `a failed add keeps the typed application` — the error toast, with every
   field still filled in
2. e2e `a failed add keeps the typed user` — "username taken", with the
   username, password and role still there
3. e2e `both add forms clear after a successful add` — the success toast over
   an empty form, for an application and for a user
4. e2e `both add forms clear when only the list reload fails` — the error toast
   over an empty form, for an application and for a user
5. e2e `both add forms add once while the request runs` — the typed text still
   in the form while the request is held. The disabled button looks like the
   enabled one; the test checks that it is disabled, and that a double click
   and Enter send one request

---

**Next stage:** run `/sdlc`.
