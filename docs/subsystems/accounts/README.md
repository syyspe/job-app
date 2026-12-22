# Accounts

<!-- sources: server/seed.ts server/lib/seed.ts server/lib/users.ts server/lib/passwords.ts server/lib/cookies.ts server/middleware/auth.ts server/routes/auth.ts server/routes/users.ts src/admin.css src/components/LoginForm.tsx src/components/AdminView.tsx src/components/UserForm.tsx src/components/UserList.tsx src/components/UserRow.tsx src/lib/roles.ts -->

Up: [architecture](../../architecture.md) · Index: [content plan](../../content-plan.md)

## Purpose

Who may log in and what they may reach: sessions, the two roles, the
agent-access flag, the Admin page and the seed that creates the first user.
There is no sign-up and no way for a user to change their own password.

## Where to look

| Task or question | Go to |
|---|---|
| Log in, log out, "who am I" | `@file server/routes/auth.ts` |
| Protect a route | `@file server/middleware/auth.ts`, mounted in `server/app.ts` |
| Create, change or delete a user | `@file server/routes/users.ts` |
| Create the first user | `@file server/seed.ts`, `@file server/lib/seed.ts` |
| Hash a password or make a session token | `@file server/lib/passwords.ts` |
| The Admin page | `@file src/components/AdminView.tsx` |

## Three levels of access

| Check | Reads | Guards |
|---|---|---|
| `requireSession` | The `session` cookie's row in `sessions` | Everything but the auth routes |
| `requireAdmin` | `users.role` | `/api/users` |
| `requireAgentAccess` | `users.agent_access` | `/api/agent`: starting and listing runs |

- **Role and agent access are independent.** An admin without the flag can't
  start a run; a basic user with it can. Runs spend money and use the agent's
  credentials, so the flag is granted by name.
- **Neither lets anyone see another user's data.** An admin manages accounts,
  not other people's applications.
- The last two read the database on every request, so a change takes effect at
  once.

## A login, end to end

1. `LoginForm` hands the fields to `App`, which posts them to `/api/login`.
2. The route looks the user up and checks the password with `verifyPassword`:
   scrypt, with a random salt stored in front of the key as `salt:key`. An
   unknown user and a wrong password give the same 401.
3. It stores a random 32-byte token in `sessions` and sets it as the `session`
   cookie: `HttpOnly`, `SameSite=Lax`, and `Secure` when the server runs with
   TLS.
4. Later requests carry the cookie. `readSessionCookie` parses the header by
   hand, because Express 5 doesn't, and `requireSession` sets `req.userId`.

`mcp/` and the runner log in the same way and keep the cookie themselves.
Sessions have no expiry: logout deletes one, a password reset deletes all of
that user's.

## Managing users

All under `/api/users`, admins only:

| Route | Refuses |
|---|---|
| `GET /users` | — |
| `POST /users` | A taken username (409) |
| `PUT /users/:id/role` | Demoting the last admin (409) or yourself (400) |
| `PUT /users/:id/agent-access` | — ; you may remove your own |
| `PUT /users/:id/password` | — ; logs that user out everywhere |
| `DELETE /users/:id` | Deleting yourself (400) |

A new user never starts with agent access: it is granted afterwards. A delete
removes the user's applications first, then the user, then the stored files.

On the page, `AdminView` holds the data and `UserList` and `UserRow` only
display it. The role select and the agent-access checkbox act on the first
click. Reset and delete open a second step inside the row. The "Add a user" form
clears only when the user was added, so a taken username leaves the typed text
in place. It shares `useAddForm` with the application form, see
[web-core](../web-core/README.md#calling-the-api).

## The first user

`npm run seed` reads `DB_PATH`, `SEED_USERNAME` and `SEED_PASSWORD`, and exits 2
if any is missing. It can be run again safely:

- It creates the user if the name is new. An existing user **keeps their
  password**.
- It always makes that user an admin with agent access. That also restores an
  admin who lost either.
- On a database from before user accounts it rebuilds `applications` with a
  `user_id` and gives every row to this user. The server can't start on such a
  database until then. See
  [migrations](../api-core/modules/migrations.md).

## Gotchas

- **Deleting a user who has started a run answers 500.** `agent_runs.started_by`
  blocks it, and nothing is deleted. See
  [data-model](../../data-model.md#gotchas).
- **An admin who resets their own password is logged out** at the next request.
- **Nothing limits login attempts.**

## Tests

`server/routes/auth.test.ts` and `users.test.ts`, `server/lib/passwords.test.ts`
and `seed.test.ts`, and a component test beside `LoginForm`, `AdminView`,
`UserForm`, `UserList` and `UserRow`. `loginAs` in `server/test/auth.ts` gives
a server test its cookie. End to end: `auth`, `admin` and `addForms` in `e2e/`.

## Related

- [api-core](../api-core/README.md#a-request-in-mount-order) — where the checks
  sit in the mount order
- [ad-inbox](../ad-inbox/README.md) — what agent access opens
- [web-core](../web-core/README.md) — the shell around the login form
