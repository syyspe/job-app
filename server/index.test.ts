// @vitest-environment node
import { afterEach, beforeEach, expect, test } from 'vitest'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from './db/index.ts'
import { processIdentity } from './lib/processIdentity.ts'
import { seedUser } from './lib/seed.ts'

const entry = join(import.meta.dirname, 'index.ts')
let root: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'job-app-index-'))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

// A server that starts when it shouldn't would otherwise run forever.
const SPAWN_TIMEOUT_MS = 5000
const TEST_TIMEOUT_MS = 15000

function run(env: Record<string, string>) {
  return spawnSync(process.execPath, [entry], {
    env: { PATH: process.env.PATH ?? '', ...env },
    encoding: 'utf8',
    timeout: SPAWN_TIMEOUT_MS,
  })
}

function serverEnv(listenHosts: string) {
  return {
    DB_PATH: join(root, 'app.db'),
    UPLOADS_DIR: join(root, 'uploads'),
    PORT: '0',
    LISTEN_HOSTS: listenHosts,
  }
}

// Collects the `api listening` lines until `count` arrive or the timeout passes.
function listeningLines(env: Record<string, string>, count: number): Promise<Record<string, unknown>[]> {
  const child = spawn(process.execPath, [entry], { env: { PATH: process.env.PATH ?? '', ...env } })
  const lines: Record<string, unknown>[] = []
  let buffered = ''
  return new Promise((resolve) => {
    const finish = () => {
      child.kill()
      resolve(lines)
    }
    const timer = setTimeout(finish, SPAWN_TIMEOUT_MS)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      buffered += chunk
      const complete = buffered.split('\n')
      buffered = complete.pop() ?? ''
      for (const line of complete) {
        const entry = JSON.parse(line) as Record<string, unknown>
        if (entry.msg === 'api listening') lines.push(entry)
      }
      if (lines.length < count) return
      clearTimeout(timer)
      finish()
    })
  })
}

test('missing DB_PATH and UPLOADS_DIR exit 2 with one line and no stack', () => {
  const result = run({})

  expect(result.status).toBe(2)
  expect(result.stderr).toContain('DB_PATH and UPLOADS_DIR must both be set')
  expect(result.stderr).not.toContain('    at ')
})

test('an invalid PAGE_SIZE exits 2 with its message and no stack', () => {
  const result = run({
    DB_PATH: join(root, 'app.db'),
    UPLOADS_DIR: join(root, 'uploads'),
    PAGE_SIZE: '0',
  })

  expect(result.status).toBe(2)
  expect(result.stderr).toContain('PAGE_SIZE must be a whole number of at least 1')
  expect(result.stderr).not.toContain('    at ')
})

test('an invalid PORT exits 2 with one line, before the database is opened', () => {
  const result = run({ ...serverEnv('127.0.0.1'), PORT: 'abc' })

  expect(result.status).toBe(2)
  expect(result.stderr).toBe('PORT must be a whole number from 0 to 65535 (got "abc")\n')
  expect(existsSync(join(root, 'app.db'))).toBe(false)
}, TEST_TIMEOUT_MS)

test('an invalid LOG_LEVEL exits 2 with its message and no stack', () => {
  const result = run({
    DB_PATH: join(root, 'app.db'),
    UPLOADS_DIR: join(root, 'uploads'),
    LOG_LEVEL: 'loud',
  })

  expect(result.status).toBe(2)
  expect(result.stderr).toContain('LOG_LEVEL must be one of debug, info, warn, error, silent')
  expect(result.stderr).not.toContain('    at ')
})

test('LISTEN_HOSTS starts one server per address and logs each', async () => {
  const lines = await listeningLines(serverEnv('127.0.0.1,127.0.0.2'), 2)

  expect(lines.map((line) => line.host).sort()).toEqual(['127.0.0.1', '127.0.0.2'])
}, TEST_TIMEOUT_MS)

test('an address that cannot be bound exits 2 with one line and no stack', () => {
  const result = run(serverEnv('192.0.2.1'))

  expect(result.status).toBe(2)
  expect(result.stderr).toContain('could not listen on 192.0.2.1')
  expect(result.stderr).not.toContain('    at ')
}, TEST_TIMEOUT_MS)

test('a bind failure exits 2 even after another address has bound', () => {
  const result = run(serverEnv('127.0.0.1,192.0.2.1'))

  expect(result.status).toBe(2)
  expect(result.stderr).toContain('could not listen on 192.0.2.1')
  expect(result.stderr).not.toContain('    at ')
}, TEST_TIMEOUT_MS)

test('an invalid LISTEN_HOSTS exits 2 with its message and no stack', () => {
  const result = run(serverEnv('a,,b'))

  expect(result.status).toBe(2)
  expect(result.stderr).toContain('LISTEN_HOSTS must be a comma-separated list of addresses (got "a,,b")')
  expect(result.stderr).not.toContain('    at ')
}, TEST_TIMEOUT_MS)

// The test process stands in for the first server, which owns the run.
function insertLiveRun(): void {
  const db = openDatabase(join(root, 'app.db'))
  const userId = seedUser(db, 'admin-user', 'admin-password')
  db.prepare('INSERT INTO agent_runs (kind, started_by, started_at, owner) VALUES (?, ?, ?, ?)')
    .run('collect', userId, new Date().toISOString(), processIdentity(process.pid))
  db.close()
}

function storedRuns(): unknown[] {
  const db = openDatabase(join(root, 'app.db'))
  const runs = db.prepare('SELECT finished_at, output FROM agent_runs').all()
  db.close()
  return runs
}

test('a second server leaves a live run open when its port is taken', async () => {
  insertLiveRun()
  const holder = createServer().listen(0, '127.0.0.1')
  await once(holder, 'listening')
  const { port } = holder.address() as AddressInfo

  const result = run({ ...serverEnv('127.0.0.1'), PORT: String(port) })
  holder.close()

  expect(result.status).toBe(2)
  expect(result.stderr).toContain('EADDRINUSE')
  expect(storedRuns()).toEqual([{ finished_at: null, output: '' }])
}, TEST_TIMEOUT_MS)

test('a second server on another port leaves a live run open', async () => {
  insertLiveRun()

  const lines = await listeningLines(serverEnv('127.0.0.1'), 1)

  expect(lines).toHaveLength(1)
  expect(storedRuns()).toEqual([{ finished_at: null, output: '' }])
}, TEST_TIMEOUT_MS)
