import { Router } from 'express'
import type { Request, Response } from 'express'
import type Database from 'better-sqlite3'
import { join } from 'node:path'
import { toApplication } from '../models/application.ts'
import type { ApplicationRow } from '../models/application.ts'
import type { AttachmentRow } from '../models/attachment.ts'
import { validateChanges, validateInput } from '../lib/validation.ts'
import { HttpError } from '../lib/httpError.ts'
import { unlinkIfExists } from '../lib/files.ts'
import { insertApplication, mergeChanges, updateApplication } from '../lib/applications.ts'

type AttachmentsForApplication = Database.Statement<[number, number], AttachmentRow>

function listHandler(db: Database.Database, attachments: AttachmentsForApplication) {
  return (req: Request, res: Response) => {
    const rows = db
      .prepare('SELECT * FROM applications WHERE user_id = ?')
      .all(req.userId) as ApplicationRow[]
    const applications = rows.map((row) =>
      toApplication(row, attachments.all(row.id, req.userId)),
    )
    res.json(applications)
  }
}

function createHandler(db: Database.Database) {
  return (req: Request, res: Response) => {
    const input = validateInput(req.body)

    const row = insertApplication(db, req.userId, input)
    res.status(201).json(toApplication(row, []))
  }
}

function findOwnedApplication(
  db: Database.Database,
  id: number,
  userId: number,
): ApplicationRow | undefined {
  return db
    .prepare('SELECT * FROM applications WHERE id = ? AND user_id = ?')
    .get(id, userId) as ApplicationRow | undefined
}

function updateHandler(db: Database.Database, attachments: AttachmentsForApplication) {
  return (req: Request, res: Response) => {
    const id = Number(req.params.id)
    const input = validateInput(req.body)

    const existing = findOwnedApplication(db, id, req.userId)
    if (!existing) throw new HttpError(404, 'not found')

    const row = updateApplication(db, existing, input)
    res.json(toApplication(row, attachments.all(id, req.userId)))
  }
}

function changesHandler(db: Database.Database, attachments: AttachmentsForApplication) {
  return (req: Request, res: Response) => {
    const id = Number(req.params.id)
    const changes = validateChanges(req.body)

    const save = db.transaction(() => {
      const existing = findOwnedApplication(db, id, req.userId)
      if (!existing) throw new HttpError(404, 'not found')
      return updateApplication(db, existing, validateInput(mergeChanges(existing, changes)))
    })
    // Immediate, so that another process can't write between the read and the write.
    const row = save.immediate()
    res.json(toApplication(row, attachments.all(id, req.userId)))
  }
}

function archiveHandler(db: Database.Database, attachments: AttachmentsForApplication) {
  return (req: Request, res: Response) => {
    const id = Number(req.params.id)
    const archived = (req.body as { archived?: unknown } | undefined)?.archived
    if (typeof archived !== 'boolean') {
      throw new HttpError(400, 'archived must be true or false')
    }

    if (!findOwnedApplication(db, id, req.userId)) throw new HttpError(404, 'not found')

    db.prepare('UPDATE applications SET archived = ? WHERE id = ? AND user_id = ?').run(
      archived ? 1 : 0,
      id,
      req.userId,
    )

    const row = db.prepare('SELECT * FROM applications WHERE id = ?').get(id) as ApplicationRow
    res.json(toApplication(row, attachments.all(id, req.userId)))
  }
}

function deleteHandler(
  db: Database.Database,
  uploadsDir: string,
  attachments: AttachmentsForApplication,
) {
  return (req: Request, res: Response) => {
    const id = Number(req.params.id)
    const attachmentRows = attachments.all(id, req.userId)

    const result = db
      .prepare('DELETE FROM applications WHERE id = ? AND user_id = ?')
      .run(id, req.userId)

    if (result.changes === 0) throw new HttpError(404, 'not found')

    for (const attachment of attachmentRows) {
      unlinkIfExists(join(uploadsDir, attachment.stored_name))
    }

    res.status(204).end()
  }
}

export function createApplicationsRouter(
  db: Database.Database,
  uploadsDir: string,
): Router {
  const router = Router()
  const attachments: AttachmentsForApplication = db.prepare(
    `SELECT a.* FROM attachments a
       JOIN applications app ON app.id = a.application_id
      WHERE a.application_id = ? AND app.user_id = ?`,
  )

  router.get('/applications', listHandler(db, attachments))
  router.post('/applications', createHandler(db))
  router.put('/applications/:id', updateHandler(db, attachments))
  router.patch('/applications/:id', changesHandler(db, attachments))
  router.put('/applications/:id/archived', archiveHandler(db, attachments))
  router.delete('/applications/:id', deleteHandler(db, uploadsDir, attachments))

  return router
}
