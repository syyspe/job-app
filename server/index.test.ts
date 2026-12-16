// @vitest-environment node
import { afterEach, beforeEach, expect, test } from 'vitest'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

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
