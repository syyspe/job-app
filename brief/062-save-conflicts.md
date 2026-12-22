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
3. After a successful save the form shows the saved application, and a second
   save works from it.
4. Uploading a file or editing an attachment in the open row never causes a
   refusal.
5. The rules across fields still hold for the merged result, such as a date
   being required unless the status is draft.
6. Claude Desktop's `update_application` works as before.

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

## Related streams

- `065-forms-keep-text` changes the same form and waits for this one.

## Open questions

- A new `PATCH` route, or an extension of the `PUT` that `mcp/` also uses?
- `update_application` reads and then writes all fields, so it has a very
  short window for the same bug. Should it use the new check too?
- After a refusal, how does the user see the newer value without losing their
  own text?

---

**Next stage:** run `/sdlc`.
