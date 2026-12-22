---
slug: 062-save-conflicts
date: 2026-12-22
---

# Saving an application keeps newer changes

## Problem

The form copies the application when its row opens and doesn't follow later
reloads. Save sends all seven fields. If Claude Desktop answers a question
while the row is open, Save puts the old notes back and the answer is lost
from them.

## What done looks like

1. Save changes only the fields the user edited. A change made elsewhere to
   another field survives.
2. If a field the user edited has also changed elsewhere, nothing is saved. A
   message names the field, and the typed text stays in the form.
3. After a refusal the newer value is shown read-only below each such field.
   The next save counts as made against the value shown, so it goes through
   unless the field has changed yet again.
4. After a successful save the form shows the saved application, and a second
   save works from it.
5. Uploading a file or editing an attachment in the open row never causes a
   refusal.
6. The rules across fields still hold for the merged result, such as a date
   being required unless the status is draft.
7. Claude Desktop's `update_application` works as before.

## Approach

The client sends each edited field with the value it was edited from. The
server compares those with the current row in one transaction, then saves or
answers 409.

Compare values, not `updated_at`: it has one-second resolution, and attachment
changes move it too.

Rejected: merging without the check, because one side would silently lose; and
refusing every stale save, because it interrupts for unrelated changes.

## Out of scope

- A side-by-side merge view.
- Conflicts in the attachment text editor.
- `update_application`, which reads and then at once writes all fields. That
  leaves a very short window for the same bug, which is accepted: `mcp/` and
  the `PUT` it uses don't change.

## Related streams

- `065-forms-keep-text` changes the same form and waits for this one.
- `061-run-ownership` is in flight and changes how agent runs are cleaned up.
  It shares no code with this one. If both touch the same page in `docs/`,
  they change different sections, and the later one to merge keeps both.
- `063-json-body-limit` may be in flight. It shares no production code with
  this one. Both may change `server/routes/applications.test.ts`, there only
  the 413 test, and the gotchas in `docs/subsystems/applications/README.md`,
  there only the one on the 100 kB limit. The later one to merge keeps both
  changes.

## Open questions

- A new `PATCH` route, or an extension of the `PUT` that `mcp/` also uses?
  Either is fine if `mcp/` needs no change.

---

**Next stage:** run `/sdlc`.
