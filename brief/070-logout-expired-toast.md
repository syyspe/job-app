---
slug: 070-logout-expired-toast
date: 2026-12-28
needs: []
---

# No "session expired" message after logging out

## Problem

Logging out while a request is still running, such as the list's first load on
a slow connection, shows "Your session expired — please log in again" beside
"Logged out". The request gets its 401 after the logout, and `useApiAction`
(`src/lib/apiAction.ts`) reads every 401 as an expired session.

The same branch calls `onUnauthorized`, which sets the user to null in
`App.tsx`. So a 401 that arrives after the user has logged in again may send
them back to the login form. That is from reading the code and hasn't been
reproduced.

Found in `068-agent-evals`, when it made `auth.spec.ts` fail once.

## What done looks like

1. Logging out with a request still running shows "Logged out", and no message
   about an expired session.
2. A 401 for a request sent before a logout doesn't end a later login.
3. A session that really expired still shows the message and the login form.

## Approach

Left to the plan: how a request's answer is known to be from before the
logout.

## Out of scope

- How the server ends or expires sessions.

## Open questions

- Can the second case be reproduced? If it can't happen, item 2 is dropped.
- Ignore the late answer, or abort the requests still running at logout?

---

**Next stage:** run `/sdlc`.
