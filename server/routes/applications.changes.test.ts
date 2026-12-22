// @vitest-environment node
import { afterEach, beforeEach, expect, test } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Server } from 'node:http'
import type Database from 'better-sqlite3'
import { openDatabase } from '../db/index.ts'
import { createApp } from '../app.ts'
import { createUser } from '../lib/seed.ts'
import { loginAs } from '../test/auth.ts'
import type { Application, Attachment } from '../types.ts'

const LONG_AGO = '2020-01-01 00:00:00'

const FIELDS = {
  company: 'Acme',
  role: 'Engineer',
  dateApplied: '2026-01-01',
  deadline: '2026-02-01',
  status: 'draft',
  link: 'https://acme.example/jobs/1',
  notes: 'Referred by a friend',
}

let root: string
let db: Database.Database
let server: Server
let baseUrl: string
let cookie: string

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'job-app-changes-test-'))
  db = openDatabase(join(root, 'app.db'))
  createUser(db, 'testuser', 'test-password')
  server = createApp(db, join(root, 'uploads')).listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  baseUrl = `http://localhost:${port}`
  cookie = await loginAs(baseUrl, 'testuser', 'test-password')
})

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  db.close()
  rmSync(root, { recursive: true, force: true })
})

function sendJson(method: string, path: string, body: unknown): Promise<Response> {
  return fetch(`${baseUrl}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify(body),
  })
}

/** Its timestamps are long ago, so that a save which moves updatedAt shows. */
async function createApplication(): Promise<Application> {
  const res = await sendJson('POST', '/applications', FIELDS)
  const { id } = (await res.json()) as Application
  db.prepare('UPDATE applications SET created_at = ?, updated_at = ? WHERE id = ?').run(
    LONG_AGO,
    LONG_AGO,
    id,
  )
  return storedApplication(id)
}

async function storedApplication(id: number): Promise<Application> {
  const res = await fetch(`${baseUrl}/api/applications`, { headers: { Cookie: cookie } })
  const applications = (await res.json()) as Application[]
  return applications.find((application) => application.id === id)!
}

function patch(id: number, changes: unknown): Promise<Response> {
  return sendJson('PATCH', `/applications/${id}`, changes)
}

async function uploadMarkdown(applicationId: number): Promise<Attachment> {
  const form = new FormData()
  form.append('file', new Blob(['Hei'], { type: 'text/markdown' }), 'letter.md')
  const res = await fetch(`${baseUrl}/api/applications/${applicationId}/attachments`, {
    method: 'POST',
    headers: { Cookie: cookie },
    body: form,
  })
  return (await res.json()) as Attachment
}

test('saves the given fields and keeps the others', async () => {
  const application = await createApplication()
  await sendJson('PUT', `/applications/${application.id}`, { ...FIELDS, notes: 'Changed elsewhere' })

  const res = await patch(application.id, {
    role: { from: 'Engineer', to: 'Senior Engineer' },
    link: { from: FIELDS.link, to: '' },
  })

  expect(res.status).toBe(200)
  const saved = (await res.json()) as Application
  expect(saved).toMatchObject({
    ...FIELDS,
    role: 'Senior Engineer',
    link: '',
    notes: 'Changed elsewhere',
  })
  expect(await storedApplication(application.id)).toEqual(saved)
})

test('a changed field moves updatedAt and leaves createdAt', async () => {
  const application = await createApplication()

  const res = await patch(application.id, { notes: { from: FIELDS.notes, to: 'Called back' } })

  expect(res.status).toBe(200)
  const saved = (await res.json()) as Application
  expect(saved.createdAt).toBe(LONG_AGO)
  expect(saved.updatedAt).not.toBe(LONG_AGO)
})

test('checks the rules across fields on the merged result', async () => {
  const application = await createApplication()
  await sendJson('PUT', `/applications/${application.id}`, { ...FIELDS, status: 'applied' })
  const before = await storedApplication(application.id)

  const res = await patch(application.id, { dateApplied: { from: FIELDS.dateApplied, to: '' } })

  expect(res.status).toBe(400)
  expect(await res.json()).toMatchObject({
    error: 'dateApplied is required unless status is draft',
  })
  expect(await storedApplication(application.id)).toEqual(before)
})

test('an empty object changes nothing, updated_at included', async () => {
  const application = await createApplication()

  const res = await patch(application.id, {})

  expect(res.status).toBe(200)
  expect(await res.json()).toEqual(application)
  expect(await storedApplication(application.id)).toEqual(application)
})

test.each([
  ['a body that is not an object', [], 'request body must be a JSON object'],
  ['an unknown field', { archived: { from: '', to: 'x' } }, 'unknown field: archived'],
  ['a bare value', { notes: 'new' }, 'notes must have a string from and to'],
  ['null', { notes: null }, 'notes must have a string from and to'],
  ['no from', { notes: { to: 'new' } }, 'notes must have a string from and to'],
  [
    'a to that is not a string',
    { notes: { from: FIELDS.notes, to: 5 } },
    'notes must have a string from and to',
  ],
])('rejects a malformed change with 400: %s', async (_case, changes, error) => {
  const application = await createApplication()

  const res = await patch(application.id, changes)

  expect(res.status).toBe(400)
  expect(await res.json()).toMatchObject({ error })
  expect(await storedApplication(application.id)).toEqual(application)
})

test("404s for an unknown id and for another user's application", async () => {
  const application = await createApplication()
  const ownerCookie = cookie
  const changes = { notes: { from: FIELDS.notes, to: 'Not yours' } }

  const unknown = await patch(application.id + 1, changes)
  expect(unknown.status).toBe(404)
  expect(await unknown.json()).toMatchObject({ error: 'not found' })

  createUser(db, 'otheruser', 'other-password')
  cookie = await loginAs(baseUrl, 'otheruser', 'other-password')
  const notOwned = await patch(application.id, changes)
  expect(notOwned.status).toBe(404)
  expect(await notOwned.json()).toMatchObject({ error: 'not found' })

  cookie = ownerCookie
  expect(await storedApplication(application.id)).toEqual(application)
})

test('401s with no cookie', async () => {
  const application = await createApplication()

  const res = await fetch(`${baseUrl}/api/applications/${application.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ notes: { from: FIELDS.notes, to: 'No session' } }),
  })

  expect(res.status).toBe(401)
  expect(await storedApplication(application.id)).toEqual(application)
})

test("an upload or an edited attachment since doesn't refuse the save", async () => {
  const application = await createApplication()
  const attachment = await uploadMarkdown(application.id)
  const edit = await sendJson('PUT', `/attachments/${attachment.id}/text`, { text: 'Hei taas' })
  expect(edit.ok).toBe(true)

  const res = await patch(application.id, { notes: { from: FIELDS.notes, to: 'Letter sent' } })

  expect(res.status).toBe(200)
  const saved = (await res.json()) as Application
  expect(saved.notes).toBe('Letter sent')
  expect(saved.attachments).toHaveLength(2)
})

test('a stale from value is a 409 that names every such field, and saves nothing', async () => {
  const application = await createApplication()
  await sendJson('PUT', `/applications/${application.id}`, {
    ...FIELDS,
    dateApplied: '2026-01-15',
    notes: 'Changed elsewhere',
  })
  const before = await storedApplication(application.id)

  const res = await patch(application.id, {
    notes: { from: FIELDS.notes, to: 'Typed here' },
    role: { from: FIELDS.role, to: 'Senior Engineer' },
    dateApplied: { from: FIELDS.dateApplied, to: '2026-01-20' },
  })

  expect(res.status).toBe(409)
  expect(await res.json()).toMatchObject({
    error: 'not saved, changed elsewhere: dateApplied, notes',
  })
  expect(await storedApplication(application.id)).toEqual(before)
})

test('a stale from value is a 409 even when the merged result breaks a rule', async () => {
  const application = await createApplication()
  await sendJson('PUT', `/applications/${application.id}`, {
    ...FIELDS,
    dateApplied: '2026-01-15',
    status: 'applied',
  })

  const res = await patch(application.id, { dateApplied: { from: FIELDS.dateApplied, to: '' } })

  expect(res.status).toBe(409)
  expect(await res.json()).toMatchObject({ error: 'not saved, changed elsewhere: dateApplied' })
})
