# Migrations

<!-- sources: server/lib/migrations.ts server/db/index.ts server/lib/seed.ts server/seed.ts -->

Up: [api-core](../README.md) · Index: [content plan](../../../content-plan.md)

## Purpose

Brings a database written by an older version up to the current schema. There
is no version number: each migration looks for the column it adds and returns
if it is there.

## Key files

| File | What it does |
|---|---|
| `@file server/db/index.ts` | `SCHEMA`, the current shape, and `openDatabase` |
| `@file server/lib/migrations.ts` | One function per change, and `migrate`, which calls them in order |
| `@file server/lib/seed.ts` | `migrateApplicationsToUser`, the one migration that isn't in `migrate` |

## Data flow

`openDatabase` does this for the server and for the seed alike:

1. Turns `foreign_keys` on.
2. Runs `SCHEMA`. Every statement is `CREATE TABLE IF NOT EXISTS`, so this
   creates missing tables and never alters an existing one.
3. Runs `migrate`, which alters the tables that were already there.

`npm run seed` then creates the user and runs `migrateApplicationsToUser`. That
one can't run on startup because it needs a user to give the rows to.

## The migrations, in order

| Function | Changes | Existing rows get |
|---|---|---|
| `migrateApplicationDates` | `applications`: `deadline`, `created_at`, `updated_at` | No deadline; both times set to now |
| `migrateApplicationArchived` | `applications.archived` | 0 |
| `migrateUserRole` | `users.role` | `basic` |
| `migrateUserAgentAccess` | `users.agent_access` | 1 for admins, 0 for the rest |
| `migrateAttachmentUploadedAt` | `attachments.uploaded_at` | `''` |
| `migrateAttachmentProfileSync` | `attachments.profile_sync` | 0 |
| `migrateAttachmentEditedFrom` | `attachments.edited_from` | Null: an original |
| `migrateAdFetch` | `ads`: `prescreen`, and `fetch_requested_at`, unused since 067 | Null |
| `migrateAgentRunsDraft` | Rebuilds `agent_runs`: `ad_id`, and `draft` as a kind | Null `ad_id` |
| `migrateAgentRunsOwner` | `agent_runs.owner` | Null: closed at the next start if still open |
| `migrateApplicationsToUser`, seed only | Rebuilds `applications` with `user_id` | The seeded user |

Three orderings matter: the role comes before agent access, which reads it; the
run owner comes after the `agent_runs` rebuild, whose new table has no `owner`;
and the date columns come before the seed's rebuild, which copies them.

## Rules

- **Check, then change.** A second run must do nothing, because every start
  runs them all.
- **Several statements go in one transaction**, so the column that marks a
  migration as done never exists without its backfill.
- **Return early if the table itself is missing**, as those for `ads` and
  `agent_runs` do. `SCHEMA` has created it by then in normal use, but tests call
  `migrate` on its own.
- **An added `NOT NULL` column needs a constant default**; a nullable one needs
  none. SQLite refuses `datetime('now')` in `ADD COLUMN`. So a migrated
  `created_at` defaults to `''` where a new database's defaults to the current
  time, and every `INSERT` into `applications` and `attachments` sets its times
  itself. Those into `users`, `sessions` and `ads` rely on the defaults.

## Rebuilding a table

SQLite can't alter a `CHECK` or add a `NOT NULL` column without a default. The
table is then created again as `<name>_new`, filled, and renamed over the old
one.

- **If no other table refers to it**, as with `agent_runs`, one transaction is
  enough.
- **If another table does**, as `attachments` refers to `applications`, turn
  `foreign_keys` off first. Otherwise `DROP TABLE` deletes the rows and cascades
  to the attachments. The pragma has no effect inside a transaction, so
  `migrateApplicationsToUser` sets it outside, runs `foreign_key_check`
  afterwards and turns it on again in `finally`.
- **Name the columns in the copy**, and include every column the table has by
  then. One left out loses its values.

## Gotchas

- **The seed's copy of `applications` has no `archived` column.** It drops the
  one `migrate` has just added, and the next `openDatabase` adds it again as 0.
  Confirmed by running it on 2026-12-22. No value is lost in practice: the server
  can't start on such a database, so nothing was archived yet.
- **The seed's foreign key check runs after the commit.** If it fails, the
  command throws but the rebuilt table stays, and a second run does nothing.
- **There is no way back.** Nothing makes a backup or undoes a migration.

## Tests

`server/lib/migrations.test.ts` runs each function on an old-shape database, and
again to show that it does nothing. `server/lib/seed.test.ts` covers the seed's,
and `server/db/index.test.ts` opens an old file through `openDatabase`.

## Related

- [data-model](../../../data-model.md#adding-a-field) — all the steps for a new
  column
- [accounts](../../accounts/README.md#the-first-user) — what else the seed does
