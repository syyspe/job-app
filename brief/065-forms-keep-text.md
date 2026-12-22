---
slug: 065-forms-keep-text
date: 2026-12-22
---

# Add forms keep their text when the request fails

## Problem

`ApplicationForm` (when adding) and `UserForm` clear as soon as they are
submitted, without waiting for the answer. If the request fails, the typed
text is lost: a long set of notes, or a username that was already taken.

## What done looks like

1. If adding an application fails, everything typed stays in the form.
2. The same holds for adding a user.
3. Both forms still clear after a successful add.
4. If the add succeeds but reloading the list fails, the form clears, so a
   retry can't add the same thing twice.
5. In both forms the submit button is disabled while the request runs, so a
   double click or Enter can't add twice. It is enabled again when the request
   succeeds or fails. Its label doesn't change.

## Approach

The submit handler reports whether the add went through, and the form clears
only then. `onSaveAttachmentText` in `ApplicationsView.tsx` already works this
way for the attachment editor.

## Out of scope

- Keeping text through a page reload or a session that expires.

## Related streams

- `062-save-conflicts`, which changed the same form's save path, is merged.
- No stream in flight changes the same files.

## Open questions

None.

---

**Next stage:** run `/sdlc`.
