# Markdown edits and answers

<!-- sources: server/lib/markdownEdits.ts server/lib/askMarkers.ts server/routes/questions.ts server/routes/attachments.ts src/components/AttachmentEditor.tsx src/components/AttachmentList.tsx -->

Up: [applications](../README.md) · Index: [content plan](../../../content-plan.md)

## Purpose

Changes the text of a `.md` attachment without losing the original, by hand or
by filling in `[[ASK:qN]]` markers.

## Key files

| File | What it does |
|---|---|
| `@file server/lib/markdownEdits.ts` | Saves a text, and says which documents are current |
| `@file server/lib/askMarkers.ts` | Finds and fills markers, reads and annotates the notes. Text only |
| `@file server/routes/questions.ts` | Lists open questions, applies answers |
| `@file server/routes/attachments.ts` | `saveTextHandler`, a save by hand |

## Originals and copies

- **The first save of an original creates a copy.** `cv.md` gets a
  `cv (edited).md`, whose `edited_from` is the original's id. The original's row
  and file stay as they were, except that its profile mark moves to the copy.
- **Saving a copy overwrites it**: same row, new file.
- **An original has at most one copy.** Saving it again is a 409, and the UI
  offers no Edit on it.
- **Only `.md` names can be edited**, in any case; others are a 400.
- **A document is current** if its name ends in `.md` and no copy points at it.
  Only current documents count for questions.

| Then | The result |
|---|---|
| The copy is deleted | The original is current and editable again, without the profile mark it handed over |
| The original is deleted | The copy becomes an original. Its next save creates `cv (edited) (edited).md` |
| The original's file is replaced | Its copy stays current, and the new file isn't used |

## Order of a save

`saveMarkdownText` writes the new file under a new UUID name, then changes the
rows. It returns the name of the file it replaced, and the caller deletes that
one after its transaction commits. A failure therefore leaves at worst an unused
new file, never a row without its file.

The function opens no transaction and doesn't touch `updated_at`: both are the
caller's job.

## Markers and notes

| Piece | Form | Rule |
|---|---|---|
| Marker | `[[ASK:q1]]` | `q` and one or two digits. Anything else is ordinary text |
| Question | `q1: <text>` | A line in the notes. The first line for an id wins |
| Answer | `→ <answer>` | Inserted under the question's line, or `q1 → <answer>` at the end if that line is gone |

**The markers decide what is open**, not the notes. A question is open while its
marker is in a current document.

`applyAnswers` runs in one transaction:

1. Reads every current document. One whose file is missing is skipped.
2. Refuses the whole request with a 409 if an answered id isn't open.
3. Fills each answered marker everywhere it occurs, and saves only the documents
   that changed.
4. Writes the answers into the notes and moves `updated_at`.

Answers are trimmed, and a blank one is dropped, so its question stays open.

## Gotchas

- **Answering by hand leaves no trace in the notes.** Only `/answers` writes the
  `→` line.
- **Nothing detects a stale editor.** The browser's editor keeps the text it
  loaded. If Claude Desktop answers a question meanwhile, saving a copy puts the
  old text back. Saving an original that got a copy meanwhile is a 409.
- **The saved ad is a `.md` file too.** A marker in an ad's own text would be
  listed, and filled, like the letter's.
- **A draft's questions about a missing company or role never show as open.**
  They are `company:` and `role:` lines in the notes, with no marker.
- **The runner has its own marker pattern**, in
  `@file agent/runner/lib/draftOutput.ts`. It accepts any id so that a malformed
  one is caught. Change the marker's form in both, and in
  `agent/runner/prompts/draft.framing.md`.

What happens after a copy or its original is deleted was confirmed by running it
on 2026-12-22.

## Tests

`server/routes/attachments.text.test.ts` for saves, `questions.test.ts` beside it
for answers, including a rollback, and `server/lib/askMarkers.test.ts` for the
text functions.

## Related

- [model-steps](../../model-steps/README.md#a-draft-end-to-end) — where markers
  and questions come from
- [mcp](../../mcp/README.md) — `list_open_questions` and `answer_questions`
- [runner](../../runner/README.md) — copies marked files into the profile
