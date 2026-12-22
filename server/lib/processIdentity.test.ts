// @vitest-environment node
import { spawn, spawnSync } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { isAlive, processIdentity } from './processIdentity.ts'

// The real readFileSync, wrapped so that one test can make a read fail.
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>()
  return { ...fs, readFileSync: vi.fn(fs.readFileSync) }
})

let root: string
let child: ChildProcess | undefined

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'job-app-identity-'))
})

afterEach(() => {
  child?.kill()
  child = undefined
  rmSync(root, { recursive: true, force: true })
})

function identityOf(pid: number): string {
  const identity = processIdentity(pid)
  expect(identity).toEqual(expect.stringMatching(/^[0-9a-f-]{36}:\d+:\d+$/))
  return identity as string
}

async function startSleep(command: string): Promise<ChildProcess> {
  child = spawn(command, ['60'])
  await once(child, 'spawn')
  return child
}

test('a running process is alive under its own identity', () => {
  expect(isAlive(identityOf(process.pid))).toBe(true)
})

test('a process that has exited is not alive', async () => {
  const sleep = await startSleep('sleep')
  const identity = identityOf(sleep.pid as number)
  expect(isAlive(identity)).toBe(true)

  sleep.kill()
  await once(sleep, 'exit')

  expect(processIdentity(sleep.pid as number)).toBeUndefined()
  expect(isAlive(identity)).toBe(false)
})

test('a reused pid with another start time is not alive', () => {
  const [bootId, pid, startTime] = identityOf(process.pid).split(':')

  expect(isAlive(`${bootId}:${pid}:${Number(startTime) - 1}`)).toBe(false)
})

test('the same pid and start time from another boot is not alive', () => {
  const [, pid, startTime] = identityOf(process.pid).split(':')

  expect(isAlive(`00000000-0000-0000-0000-000000000000:${pid}:${startTime}`)).toBe(false)
})

test('a process name with a space does not shift the start time', async () => {
  const sleepPath = spawnSync('which', ['sleep'], { encoding: 'utf8' }).stdout.trim()
  symlinkSync(sleepPath, join(root, 'a b'))
  const sleep = await startSleep(join(root, 'a b'))

  const startTime = identityOf(sleep.pid as number).split(':')[2]

  expect(Number(startTime)).toBeGreaterThan(0)
})

test('a read error other than a missing process is thrown, not taken for a dead one', () => {
  const identity = identityOf(process.pid)
  vi.mocked(readFileSync).mockImplementationOnce(() => {
    throw Object.assign(new Error('permission denied'), { code: 'EACCES' })
  })

  expect(() => isAlive(identity)).toThrow('permission denied')
})
