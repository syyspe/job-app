---
brief: brief/070-logout-expired-toast.md
branch: 070-logout-expired-toast
date: 2026-12-28
---

# No "session expired" message after logging out — Plan

## Context

A request still running at logout gets a 401. `useApiAction` reads every 401 as
an expired session, so the user sees "Your session expired" beside "Logged out".

The brief's open questions:

- **Can the second case happen?** Yes, from the code. The running task outlives
  its unmounted view, and its `onUnauthorized` is `() => setUser(null)`, which
  clears whoever is logged in by then. Step 2's red e2e test reproduces it. If
  that test can't be made to fail, stop and tell the user: item 2 is dropped.
- **Ignore or abort?** Ignore. Aborting means passing a signal through every
  function in `src/lib/api.ts`, and leaves it unknown whether an aborted write
  went through.

**How a late answer is recognised.** `App` keeps a ref, `liveUser`, to the user
whose session is believed live, and gives the views an `onUnauthorized` made for
one `user`. A running task keeps the callback it started with. When called, the
callback does nothing unless `liveUser.current` is still its own `user`. Every
login returns a new object, so this works for the same person logging in twice.

`liveUser` is cleared when logout **starts**, not when it finishes: the server
deletes the session before its answer arrives, so a 401 can come in between, also
for a request sent in between (the ad inbox polls every 3 s).

## Affected files

- `src/App.tsx` — `useCurrentUser` becomes `useSession`: user, `liveUser`,
  the expired-session handler, login and logout
- `src/lib/apiAction.ts` — on a 401 only calls `onUnauthorized`; the message
  moves to `App`, which knows whether the session had really expired
- `src/App.test.tsx` — new tests, below
- `src/components/ApplicationsView.test.tsx`, `src/components/AdminView.test.tsx`
  — their 401 tests stop expecting the toast, and still expect `onUnauthorized`
- `e2e/login.ts` — the form-filling part of `logInAs` becomes an exported
  `submitLogin(page, username, password)`, without the `goto`
- `e2e/auth.spec.ts` — new tests, below

## Work order

1. `Move the expired message to App`: test: none: no behaviour change
   - `App` gets one `handleUnauthorized` in `useCallback`, which clears the user
     and shows "Your session expired — please log in again". All three views get
     it in place of their inline arrows.
   - `useApiAction` calls `onUnauthorized()` on `UnauthorizedError` and returns.
   - Add to `App.test.tsx` `an expired session shows the message and the login
     form`, which passes before and after the move. Remove the toast assertion
     from ApplicationsView's test. AdminView's is deleted: without its toast
     assertion it repeats `an expired session calls onUnauthorized` there.
   - Extract `submitLogin` in `e2e/login.ts`.

2. `Ignore a 401 from an ended session`: add `liveUser` — test: e2e `a request
   still running at logout shows no expired message`, e2e `a 401 from before a
   logout keeps the next login`, e2e `an expired session shows the message and
   the login form`

   Shape of the code:

   ```tsx
   const startSession = useCallback((next: User | null) => {
     liveUser.current = next
     setUser(next)
   }, [])

   // Each login has its own user object, and a running request keeps the callback
   // it started with: a 401 from an ended session finds another user, or none.
   const handleUnauthorized = useCallback(() => {
     if (liveUser.current !== user) return
     startSession(null)
     showError('Your session expired — please log in again')
   }, [user, startSession, showError])
   ```

   The first load is a hook of its own, `useFirstLoad(startSession)`: with it,
   `useSession` would be over the 40-line limit.

   The first load and `handleLogin` call `startSession`. `handleLogout` sets
   `liveUser.current = null` before `await logout()`, and the rest is unchanged.

   The e2e tests, in `e2e/auth.spec.ts`:
   - A helper holds each `GET **/api/applications` by keeping its `Route`, until
     told to stop; later ones go on with `route.fallback()`. Held ones are
     answered with `route.fulfill` and a 401, not `continue`: after a new login
     the browser could send the new cookie and get a 200.
   - **Running at logout:** hold, `logIn`, and route `/api/logout` to answer the
     held requests with 401 before it continues. Click Log out, wait for "Logged
     out", attach `after-logout`, then expect no expired message.
   - **Next login:** hold, `logIn`, log out, stop holding, `submitLogin`, wait for
     Log out. Answer the held requests and wait for that 401 response. Attach
     `after-late-401`, open Ad inbox, and expect its heading and no expired
     message.
   - **Really expired:** `logIn`, `page.context().clearCookies()`, open Ad inbox,
     wait for the message, attach `expired-session`, expect the login form. It
     passes already, and guards brief item 3.

   Also in `App.test.tsx`, with a hand-resolved `fetch`: a 401 after "Logged
   out", and one after a second login, each leave no message, and the second
   leaves the user logged in.

3. `Report a failed logout`: when `logout()` rejects (no connection), set
   `liveUser.current` back to `user`, show "Could not log out — please try again"
   and stay logged in — test: e2e `a logout that can't reach the server says so`
   (`/api/logout` routed to `route.abort()`), and in `App.test.tsx` `a session
   that expires after a failed logout still shows the message`

## Assumptions

- **Step 3 is included, though the brief doesn't name it** — today a failed
  logout is an unhandled rejection with no message. With step 2 alone it would
  also leave `liveUser` empty, so a later real expiry would go unnoticed. The
  session has to be restored there, and swallowing the error silently is worse
  than one toast.
- **Several 401s from one expired session give one message** — it follows from
  the same check.
- **Only 401s are ignored** — a late success or network-error toast after a
  logout is a different matter, and the brief doesn't ask for it.

## Tests

- New: the four e2e tests and the `App.test.tsx` tests named above
- Updated: the 401 tests in `ApplicationsView.test.tsx` and `AdminView.test.tsx`
- Failure cases: logout can't reach the server → error toast, still logged in. An
  error status from logout is still ignored, as today
- Verification command: `npm test -- --maxWorkers=2`, then `npx playwright test`
  (check that 5173 and 3001 are free first), with `npm run build` and
  `npm run lint`

## Docs

- Update: `docs/subsystems/web-core/README.md` — "The shell" item 4 (only a live
  session's 401 clears the user; `App` shows the message), "Calling the API"
  (`useApiAction` no longer shows it), and the gotcha that `logout` ignores the
  server's answer (no connection now gives an error)

## Proof

1. e2e `a request still running at logout shows no expired message` — the login
   form with "Logged out" alone; before, the expired message beside it
2. e2e `a 401 from before a logout keeps the next login` — still logged in after
   the late 401; before, the login form and the expired message
3. e2e `an expired session shows the message and the login form` — both, the same
   as before

---

**Next stage:** run `/sdlc`.
