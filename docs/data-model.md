# Data model

<!-- sources: server/db/ server/models/ server/types.ts src/types.ts server/lib/migrations.ts server/lib/validation.ts server/routes/users.ts -->

Up: [architecture](architecture.md) · Index: [content plan](content-plan.md)

What job-app stores, and the types that carry it. One SQLite database at
`DB_PATH`, plus the attachment files in `UPLOADS_DIR`. Only the API opens
either. The profile index is a separate database, described in
[profile-corpus](subsystems/profile-corpus/README.md).

## Where to look

| Question | Go to |
|---|---|
| What columns does a table have? | `SCHEMA` in `@file server/db/index.ts` |
| How does a row become JSON? | The mapper in `server/models/` |
| What values may a status, role, ad state or run kind take? | The `const` arrays in `@file server/types.ts` |
| How do I add a column? | [Adding a field](#adding-a-field) |
| How are old databases brought up to date? | `@file server/lib/migrations.ts`, [migrations](subsystems/api-core/modules/migrations.md) |
| When does an ad change state, or lose its text? | [ad-states](subsystems/ad-inbox/modules/ad-states.md) |
| How do edited copies of attachments work? | [markdown-edits](subsystems/applications/modules/markdown-edits.md) |

## Tables

| Table | Holds | Belongs to |
|---|---|---|
| `users` | Login, `role`, `agent_access` | — |
| `sessions` | One row per login; the token is the cookie's value | `user_id` |
| `applications` | One job application | `user_id` |
| `attachments` | A file's names and marks; the bytes are in `UPLOADS_DIR` | `application_id` |
| `ads` | One ad in the inbox, from first sight to draft or dismissal | `user_id` |
| `agent_runs` | A run started from the UI: kind, output, exit code | `started_by`, but see below |

**Scoping.** Applications, attachments and ads are private to their user:
every query filters on `user_id`, attachments through their application.
Someone else's row answers 404, not 403. `agent_runs` is the exception:
everyone with agent access sees the same list.

### What a delete does

`openDatabase` turns `foreign_keys` on, so these hold on every connection it
returns:

| Deleting | Does this |
|---|---|
| a user | Cascades to `sessions` and `ads`. `applications` has no cascade, so the users route deletes those first |
| an application | Cascades to `attachments`; sets `ads.application_id` to null |
| an attachment | Sets `edited_from` to null on its edited copy |
| an ad | Sets `ads.duplicate_of` and `agent_runs.ad_id` to null |

No foreign key removes a file. The routes unlink the stored files themselves.

### Columns that aren't obvious

**`applications`**

- `status` is checked by `validateInput`, not by the database.
- `date_applied` is `''` only while the status is `draft`.
- `updated_at` moves when a field really changes or an attachment does.
  Archiving and the profile mark leave it alone.
- `notes` also carries a draft's questions, as `qN:` lines.

**`attachments`**

- `stored_name` is the file's name on disk, a UUID plus an extension.
  `original_name` is what the user sees.
- `profile_sync` (0/1) is the "Add to profile" mark. The runner clears it.
- `edited_from` is set on an "(edited)" copy and points at its original.
- `uploaded_at` is `''` on rows from before that column existed.

**`ads`**

- `(user_id, source, external_id)` is unique, which makes ingest repeatable.
- `canonical_url` is `url` without tracking parameters or trailing slashes.
  It is used to find duplicates and is never sent to a client.
- `evaluation` and `prescreen` hold JSON, parsed in `toAdSummary`.
- `fetch_requested_at` is unused since 067: nothing reads or writes it, and
  `AdRow` leaves it out, though `SELECT *` returns it.
- `body` is untrusted text from the internet. It is cleared when the ad
  reaches a state that no longer needs it.
- When the server marks an ad `duplicate` and leaves `duplicate_of` null, the
  match was an application, not another ad.
- `attempts` and `last_error` count failed steps. `last_error` is a short
  category, never ad text.
- `reported_at` is when a summary email covered the ad. Every change of state
  clears it.

**`agent_runs`**

- `finished_at` null means the run is current. The API allows one at a time.
- `finished_at` set with a null `exit_code` means the run was interrupted,
  ended by a signal or could not start.
- `kind` is the only value the database itself restricts, with a `CHECK`.
  Adding a kind therefore means rebuilding the table.
- `owner` names the server process that started the run, as
  `<boot id>:<pid>:<start time>`. Startup closes an open run only if that
  process is gone or `owner` is null, as in runs from before the column.

### Times

- `datetime('now')` columns are UTC, written `YYYY-MM-DD HH:MM:SS` with no
  zone marker. That is every timestamp except the next ones.
- `agent_runs.started_at` and `finished_at` are ISO 8601 with a `Z`.
- `date_applied` and `deadline` are text as entered or parsed, `''` when
  absent.

## Types

Each resource goes through the same three shapes:

```text
SQLite row (snake_case, 0/1)  →  mapper in server/models/  →  domain type (camelCase, booleans)
   ApplicationRow                  toApplication                 Application
```

- `toAdSummary` leaves the ad text out and `toAd` adds it. Lists use the
  first, single ads the second.
- `toUser` drops `password_hash`, and `toAgentRun` drops `started_by` and
  `owner`.
- `ApplicationRow` has no `user_id` field, though `SELECT *` returns one.

### The hand-kept copies

`server/types.ts` and `src/types.ts` are separate files kept in step by hand:
nothing checks one against the other. They differ on purpose in two ways:

- Only the client's has `ApplicationInput`, `ApplicationChanges` (with its
  `FieldChange`) and `UserInput`. The server's copies are in `@file server/lib/validation.ts`, next to the checks. There
  `ApplicationInput.status` is a plain `string`.
- Only the server's has `Ad` (an ad with its text), which the UI never reads.

Two other programs read the same JSON. `mcp/` imports `server/types.ts`. The
runner describes only the fields it uses, as zod schemas in
`@file agent/runner/lib/jobApp.ts`.

## Adding a field

1. Add the column to `SCHEMA` in `@file server/db/index.ts`, for new
   databases.
2. Add a migration for existing ones, and call it from `migrate`
   (`@file server/lib/migrations.ts`). `openDatabase` runs `SCHEMA` first and
   the migrations second. `CREATE TABLE IF NOT EXISTS` never alters a table.
3. Add it to the row type and the mapper in `server/models/`.
4. Add it to both `types.ts` files.
5. If it can be written, add it to the validation and to the `INSERT` or
   `UPDATE`.
6. For a field the user edits on an application, also add it to:
   - `ApplicationInput` on both sides. `ApplicationChanges` follows from it.
   - `APPLICATION_FIELDS` in `@file server/lib/validation.ts`. A field missing
     there is refused as unknown.
   - `toInput` and `matchesInput` in `@file server/models/application.ts`.
   - `FIELDS` and `toInput` in `@file src/lib/applicationEdits.ts`. An edit to a
     field missing from `FIELDS` is never sent. The compiler doesn't notice a
     field missing from `FIELDS`, `APPLICATION_FIELDS` or `matchesInput`.
   - `ApplicationFields.tsx`, and `emptyInput` in `ApplicationForm.tsx`.
7. If the runner needs it, add it to the schemas in
   `@file agent/runner/lib/jobApp.ts`.

## Gotchas

- **A user who has started a run can't be deleted.** `agent_runs.started_by`
  has no `ON DELETE` rule and the users route doesn't clear those rows, so
  `DELETE /api/users/:id` answers 500 and deletes nothing. Confirmed by
  running it on 2026-12-22.
- **The database and the uploads folder can drift.** They aren't written in
  one transaction. Code that unlinks a file accepts that it may be gone
  (`unlinkIfExists`).
- **Sessions don't expire.** Rows go away on logout, on a password reset or
  with the user.

## Tests

`server/db/index.test.ts` opens an old-shape database.
`server/lib/migrations.test.ts` covers each migration. The mappers have no
tests of their own: the route tests exercise them.

## Related

- [architecture](architecture.md) — who may open the database
- [testing](testing.md) — how the tests get a database
