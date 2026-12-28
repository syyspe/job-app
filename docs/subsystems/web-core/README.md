# Web core

<!-- sources: src/main.tsx src/App.tsx src/App.css src/index.css src/components/NavBar.tsx src/components/ToastHost.tsx src/components/ToastProvider.tsx src/components/Pagination.tsx src/lib/api.ts src/lib/apiAction.ts src/lib/toast.ts src/lib/useAddForm.ts src/lib/dates.ts src/lib/paging.ts -->

Up: [architecture](../../architecture.md) · Index: [content plan](../../content-plan.md)

## Purpose

What every screen shares: the app shell, the calls to the API, toasts, dates,
paging and the visual language. The screens themselves are in
[applications](../applications/README.md), [ad-inbox](../ad-inbox/README.md)
and [accounts](../accounts/README.md).

## Where to look

| Task or question | Go to |
|---|---|
| Call an API route from the UI | Add a function to `@file src/lib/api.ts`; run it through `useApiAction` |
| Add a screen | `View` and `NAV_ITEMS` in `@file src/components/NavBar.tsx`, then `@file src/App.tsx` |
| Keep an add form's text when the add fails | `@file src/lib/useAddForm.ts` |
| Show a message | `useToast` from `@file src/lib/toast.ts` |
| Format a date or time | `@file src/lib/dates.ts`; see [Dates and times](#dates-and-times) |
| Find the file a style belongs in | [Styling](#styling) |
| Page a list | `paginate` in `@file src/lib/paging.ts` with `Pagination` |

## The shell

`main.tsx` wraps `App` in `ToastProvider`. `App` holds the logged-in user and
the current view. There is no router: the view is React state, so a reload goes
back to the first screen.

1. On load, `getCurrentUser` calls `/api/me`. A 401 means nobody is logged in,
   and the login form shows.
2. The first view is the applications list. A `#ad-<id>` hash, the link in a
   summary email, opens the ad inbox instead. The hash is read once, when the
   app loads, so it still works after logging in.
3. `NavBar` offers the views other than the current one. Admin shows only to
   admins, but the check that counts is the server's.
4. A view that gets a 401 calls `onUnauthorized`. If the session it was made
   for is still the live one, `App` says that the session expired, clears the
   user and brings the login form back. A late 401 from before a logout is
   ignored, also after a new login: `useSession` in `@file src/App.tsx` compares
   user objects, and each login has its own.

## Calling the API

Components never call `fetch`. A view's data hook goes through two layers:

- **`@file src/lib/api.ts`** has one function per call. It turns a 401 into
  `UnauthorizedError` and any other failure status into an `ApiError` with the
  server's message. Any third type means there was no usable answer.
- **`useApiAction(onUnauthorized)`** in `@file src/lib/apiAction.ts` returns
  `run(task, successMessage?)`. It shows the success toast, or the error's
  message as an error toast. On `UnauthorizedError` it only calls
  `onUnauthorized`; the message is `App`'s.

`run` catches everything and resolves either way. A caller that needs to know
whether the task worked records it inside the task, as `onSaveAttachmentText`
and `saveHandler` in `ApplicationsView.tsx` do, and `change` in both
`ApplicationsView.tsx` and `AdminView.tsx`. `change` and `onSaveAttachmentText`
record it before the list reloads, so a failed reload still counts as done.
`saveHandler` also notes whether the error was an `ApiError`, and then rethrows
it so that `run` shows the toast.

**`useAddForm(emptyInput, onSubmit)`** in `@file src/lib/useAddForm.ts` holds the
input of the two add forms, `ApplicationForm` and `UserForm`. `onSubmit` resolves
to whether the add went through, and the form clears only then. `adding` is true
while it runs, and the forms disable their submit button with it. The hook
catches nothing, so `onSubmit` must not reject: `change` never does, because it
ends in `run`.

The usual pattern for a change is: call the API, then reload the whole list,
both inside one `run`. `useUsers`, `useApplications` and `useAds` each do this
and update nothing in place. `useAgentRuns` differs: starting a run shows the run
from the response, and polling takes over from there.

## Toasts

`ToastProvider` keeps at most three, the newest last. Success stays for 4
seconds and errors for 8. Errors are announced at once (`role="alert"`),
successes politely.

## Dates and times

`dates.ts` shows everything in the browser's time zone, in `en-GB` format:

- `formatTimestamp` (date and time) and `formatDay` (date only) take a time from
  the API. One without a zone marker is a database time and is read as UTC.
  Agent run times carry a `Z`.
- `formatDate` takes a plain date such as a deadline. It has no zone, and the
  day never shifts. It throws on text that isn't a date.
- `formatDateOrText` is `formatDate` for a value the API may not have checked:
  text that isn't a valid `YYYY-MM-DD` date comes back as it is.

## Styling

A CSS value belongs to exactly one file. `main.tsx` imports `index.css` and
`App.tsx` imports the other four:

| File | Owns |
|---|---|
| `src/index.css` | Design tokens, light and dark; element resets; `.button`; focus outlines; `.visually-hidden` |
| `src/App.css` | The frame: nav, `main`, the two-column layout, panels, forms, the sort bar, toasts |
| `src/applications.css` | Application rows, detail, attachments, `.empty-state`, `.pager` |
| `src/ads.css` | The ad inbox and its run panel |
| `src/admin.css` | User rows and their controls |

- **Read tokens, don't invent values.** Spacing is `--s-1` to `--s-7`, type
  `--fs-*`. Each status has three colours: `--st-<status>`, `-bg` and `-fg`.
- **Dark mode is only the token block** under `prefers-color-scheme: dark`.
  Give a new colour token a value in both places.
- **`form` styles are global.** Every `<form>` is a column with full-width
  inputs until its own surface says otherwise.
- **A list row is a surface with a 4px spine** (`::before`) coloured by what
  needs the user. Closed rows get a thinner neutral spine and muted text, never
  opacity.

Statuses, roles and ad states keep their lowercase values everywhere. Only the
label is capitalised, through maps such as `STATUS_LABELS` and `ROLE_LABELS`.

## Gotchas

- **Any login failure reads "Invalid username or password"**, including a
  server that is down.
- **`logout` ignores an error status from the server.** The UI shows the login
  form even if the session wasn't deleted. With no answer at all, the user stays
  logged in and gets an error toast.
- **The logged-in user is loaded once.** An admin who changes their own agent
  access sees the effect on the inbox only after a reload.
- **The page size is unknown at first.** `paginate` puts everything on one page
  while it is null, until `/api/config` answers.

## Tests

`src/App.test.tsx` covers the shell over a stubbed `fetch`. `NavBar`,
`Pagination`, `ToastHost`, `ToastProvider`, `dates` and `paging` have tests
beside them. `api.ts`, `apiAction.ts`, `toast.ts` and `useAddForm.ts` have none
of their own; the view and form tests exercise them.

## Related

- [api-core](../api-core/README.md) — the error format `checkOk` reads
- [testing](../../testing.md#client-tests) — how client tests stub the API
