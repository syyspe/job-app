import type Database from 'better-sqlite3'
import { matchesInput, toInput } from '../models/application.ts'
import type { ApplicationRow } from '../models/application.ts'
import type { AttachmentRow } from '../models/attachment.ts'
import { HttpError } from './httpError.ts'
import type { ApplicationChanges, ApplicationInput } from './validation.ts'

/** Callers have already checked the application belongs to the session user. */
export function touchApplication(db: Database.Database, id: number): void {
  db.prepare("UPDATE applications SET updated_at = datetime('now') WHERE id = ?").run(id)
}

/** Callers have already checked the application belongs to the session user. */
export function updateApplication(
  db: Database.Database,
  existing: ApplicationRow,
  input: ApplicationInput,
): ApplicationRow {
  db.prepare(
    `UPDATE applications
     SET company = ?, role = ?, date_applied = ?, deadline = ?, status = ?, link = ?, notes = ?
     WHERE id = ?`,
  ).run(
    input.company,
    input.role,
    input.dateApplied,
    input.deadline,
    input.status,
    input.link,
    input.notes,
    existing.id,
  )

  if (!matchesInput(existing, input)) touchApplication(db, existing.id)

  return db
    .prepare('SELECT * FROM applications WHERE id = ?')
    .get(existing.id) as ApplicationRow
}

/** Throws a 409 if a changed field no longer has the value it was edited from. */
export function mergeChanges(row: ApplicationRow, changes: ApplicationChanges): ApplicationInput {
  const merged = toInput(row)
  const stale: string[] = []
  for (const field of Object.keys(merged) as (keyof ApplicationInput)[]) {
    const change = changes[field]
    if (!change) continue
    if (change.from !== merged[field]) stale.push(field)
    merged[field] = change.to
  }
  if (stale.length > 0) {
    throw new HttpError(409, `not saved, changed elsewhere: ${stale.join(', ')}`)
  }
  return merged
}

export function insertApplication(
  db: Database.Database,
  userId: number,
  input: ApplicationInput,
): ApplicationRow {
  const result = db
    .prepare(
      `INSERT INTO applications
         (user_id, company, role, date_applied, deadline, status, link, notes,
          created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
    )
    .run(
      userId,
      input.company,
      input.role,
      input.dateApplied,
      input.deadline,
      input.status,
      input.link,
      input.notes,
    )
  return db
    .prepare('SELECT * FROM applications WHERE id = ?')
    .get(result.lastInsertRowid) as ApplicationRow
}

/** Callers have already checked the application belongs to the session user. */
export function insertAttachment(
  db: Database.Database,
  applicationId: number,
  file: Express.Multer.File,
): AttachmentRow {
  const result = db
    .prepare(
      `INSERT INTO attachments
         (application_id, stored_name, original_name, mime_type, uploaded_at)
       VALUES (?, ?, ?, ?, datetime('now'))`,
    )
    .run(applicationId, file.filename, file.originalname, file.mimetype)
  return db
    .prepare('SELECT * FROM attachments WHERE id = ?')
    .get(result.lastInsertRowid) as AttachmentRow
}
