// @vitest-environment node
import { afterEach, beforeEach, expect, test } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Server } from 'node:http'
import type Database from 'better-sqlite3'
import { openDatabase } from './db/index.ts'
import { createApp } from './app.ts'
import { createUser } from './lib/seed.ts'
import { loginAs } from './test/auth.ts'

let root: string
let staticDir: string
let uploadsDir: string
let db: Database.Database
let server: Server
let baseUrl: string

async function listen(options: { staticDir?: string }) {
  server = createApp(db, uploadsDir, options).listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  baseUrl = `http://localhost:${port}`
}

async function expectJsonNotFound(res: Response) {
  expect(res.status).toBe(404)
  expect(res.headers.get('Content-Type')).toContain('application/json')
  const requestId = res.headers.get('X-Request-Id')
  expect(await res.json()).toEqual({ error: 'not found', requestId })
}

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'job-app-static-test-'))
  staticDir = join(root, 'static')
  const dbPath = join(root, 'app.db')
  uploadsDir = join(root, 'uploads')

  mkdirSync(staticDir)
  writeFileSync(join(staticDir, 'index.html'), '<html>index</html>')
  writeFileSync(join(staticDir, 'asset.css'), 'body { color: red }')

  db = openDatabase(dbPath)
  createUser(db, 'testuser', 'test-password')
  await listen({ staticDir })
})

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  rmSync(root, { recursive: true, force: true })
})

test('serves a static asset from staticDir', async () => {
  const res = await fetch(`${baseUrl}/asset.css`)
  expect(res.status).toBe(200)
  expect(await res.text()).toBe('body { color: red }')
})

test('falls back to index.html for an unknown non-api route', async () => {
  const res = await fetch(`${baseUrl}/some/deep/route`)
  expect(res.status).toBe(200)
  expect(await res.text()).toBe('<html>index</html>')
})

test('a client route that only begins with /api serves the app', async () => {
  const res = await fetch(`${baseUrl}/apiary`)
  expect(res.status).toBe(200)
  expect(await res.text()).toBe('<html>index</html>')
})

test.each(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])(
  '%s on an unknown /api path is a JSON 404',
  async (method) => {
    const cookie = await loginAs(baseUrl, 'testuser', 'test-password')
    const res = await fetch(`${baseUrl}/api/does-not-exist`, { method, headers: { Cookie: cookie } })
    await expectJsonNotFound(res)
  },
)

test('an unknown /api path is a JSON 404 without a built client too', async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await listen({})
  const cookie = await loginAs(baseUrl, 'testuser', 'test-password')
  const res = await fetch(`${baseUrl}/api/does-not-exist`, { headers: { Cookie: cookie } })
  await expectJsonNotFound(res)
})

test('an unknown /api path without a session is a JSON 401', async () => {
  const res = await fetch(`${baseUrl}/api/does-not-exist`)
  expect(res.status).toBe(401)
  const requestId = res.headers.get('X-Request-Id')
  expect(await res.json()).toEqual({ error: 'unauthorized', requestId })
})
