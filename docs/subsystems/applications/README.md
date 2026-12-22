# Applications

<!-- sources: server/routes/applications.ts server/routes/attachments.ts server/routes/questions.ts server/lib/applications.ts server/lib/askMarkers.ts server/lib/files.ts server/lib/markdownEdits.ts server/lib/uploads.ts server/lib/validation.ts src/applications.css src/components/Application*.tsx src/components/ArchivedToggle.tsx src/components/Attachment*.tsx src/components/OpenQuestions.tsx src/lib/sorting.ts src/lib/status.ts -->

Up: [architecture](../../architecture.md) · Index: [content plan](../../content-plan.md)

## Purpose

The tracker itself: job applications, their attached files, and the open
questions a drafted letter or CV leaves for the user. Client and server
together.

## Where to look

| Task or question | Go to |
|---|---|
| Change what an application holds | [Adding a field](../../data-model.md#adding-a-field), then `ApplicationForm.tsx` |
| Input rules for an application | `validateInput` in `@file server/lib/validation.ts` |
| Upload, download, replace, delete a file | `@file server/routes/attachments.ts` |
| Edit a `.md` attachment | `saveMarkdownText` in `@file server/lib/markdownEdits.ts`, [markdown-edits](modules/markdown-edits.md) |
| Open questions and their answers | `@file server/routes/questions.ts`, `@file server/lib/askMarkers.ts` |
| Sorting, paging, the archived filter | `useListView` in `@file src/components/ApplicationsView.tsx` |
| What an open row shows | `@file src/components/ApplicationDetail.tsx` |

## Routes

All need a session and touch only the caller's own rows; anything else is 404.

| Route | Does |
|---|---|
| `GET /applications` | Every application with its attachments, archived ones too |
| `POST /applications`, `PUT /applications/:id` | Create, or write all seven fields |
| `PUT /applications/:id/archived` | Archive or unarchive |
| `DELETE /applications/:id` | Deletes the row, its attachments and their files |
| `POST /applications/:id/attachments` | Upload one file, field `file` |
| `GET /attachments/:id` | Download under the original name |
| `PUT /attachments/:id` | Replace the file, keeping the id. Only `mcp/` uses it |
| `PUT /attachments/:id/text` | Save edited text of a `.md` file |
| `PUT /attachments/:id/profile-sync` | Set or clear the "Add to profile" mark |
| `GET /attachments/pending-sync` | The marked attachments, for the runner |
| `DELETE /attachments/:id` | Deletes the row and its file |
| `GET /applications/:id/questions` | The questions still open |
| `POST /applications/:id/answers` | Fill in answers; returns what is still open |

There is no `GET /applications/:id`: clients read the list and pick.

**Rules for the fields.** `company`, `role` and a known `status` are required.
`dateApplied` is required unless the status is `draft`. Dates aren't checked
for format. A `PUT` replaces every field, and one left out becomes empty.

## Files

`createUpload` stores a file as a UUID with the original extension, up to 10 MB.
The ad draft route uses it too. A route checks ownership before multer runs, so
a request for someone else's application writes nothing to disk.

The row and the file aren't one transaction. A missing file is skipped when
deleting and when looking for questions, but a download of one is a 500.

**The profile mark.** The UI sets it and the runner clears it after copying the
file. The runner sends the `storedName` it copied; if the file was replaced
meanwhile, the server answers 409 and keeps the mark. Editing a marked original
moves the mark to the new copy. See [runner](../runner/README.md).

## A draft's questions, end to end

1. A drafted letter or CV contains markers such as `[[ASK:q1]]`. The question
   itself is a `q1: …` line in the application's notes.
2. Opening the row makes `useOpenQuestions` call `/questions`. The server
   collects the markers from the current `.md` attachments and pairs each with
   its line in the notes, or with null if there is none.
3. **By hand:** the user clicks Edit on the file and replaces the marker. Saving
   writes an "(edited)" copy and leaves the original alone. The list reloads,
   so the questions are read again.
4. **By Claude Desktop:** `answer_questions` posts to `/answers`. In one
   transaction the server fills the markers in every current `.md` file and
   writes `→ <answer>` under each question in the notes. An id that isn't open
   is a 409 and nothing is saved. A blank answer leaves its question open.

"Current" means a `.md` attachment that no edited copy points at. The UI only
lists questions; it has no form for answering them.

## The screen

`ApplicationsView` holds all state, in two hooks: `useApplications` for data
and `useListView` for what is shown. Everything below it takes props.

- **Sorting, filtering and paging happen in the browser**, in that hook: hide
  archived, sort, then cut a page. The default is newest created first.
  Applications without a deadline sort last in both directions.
- **One row is open at a time.** The detail is an `ApplicationForm` with the
  timestamps, questions and attachments between the fields and the buttons.
- **Entering a date on a draft sets its status to `applied`.**
- The add panel is hidden rather than removed when closed, so a half-filled
  form survives.

## Gotchas

- **An open row can overwrite newer changes.** The form copies the application
  when the row opens and doesn't follow later reloads. Save sends all seven
  fields. If Claude Desktop answers a question meanwhile, saving puts the old
  notes back. Close and reopen the row, or reload, first.
- **The add form clears even if the request fails.**
- **Deleting an application or a file asks for no confirmation.**
- **Edited text over about 100 kB is refused** with a 413: see
  [api-core](../api-core/README.md#gotchas).
- **`editedName` exists twice**, in `askMarkers.ts` and `AttachmentEditor.tsx`,
  because the client imports nothing from the server.
- `updated_at` moves on a real change of a field, an answer, or any change to an
  attachment except its profile mark. Archiving leaves it alone.

## Tests

Server: `server/routes/applications*.test.ts`, `attachments*.test.ts` and
`questions.test.ts`; `server/lib/askMarkers.test.ts` and `validation.test.ts`.
`markdownEdits.ts` is tested through the routes. Client: a test beside each
component, and `src/lib/sorting.test.ts`. End to end: `applications`, `archive`
and `pagination` in `e2e/`.

## Modules

- [markdown-edits](modules/markdown-edits.md) — edited copies and answers

## Related

- [ad-inbox](../ad-inbox/README.md) — creates draft applications through
  `insertApplication` and `insertAttachment`
- [mcp](../mcp/README.md) — the same routes as tools
- [web-core](../web-core/README.md) — the data hooks' pattern and styling
