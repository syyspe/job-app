// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { startFakeJobApp } from '../../test/fakeJobApp.ts'
import type { FakeJobApp } from '../../test/fakeJobApp.ts'
import { fakeAd } from '../../test/fakeJobAppAds.ts'
import { UNREACHABLE_URL } from '../../test/fakeOllama.ts'
import { runNode } from '../../test/profileFixture.ts'
import { makeTempDir } from '../../test/tempDir.ts'
import type { TempDir } from '../../test/tempDir.ts'

const command = join(import.meta.dirname, 'evalExport.ts')
const USAGE = 'usage: npm run agent:eval-export -- <ad id>...'
let dir: TempDir
let jobApp: FakeJobApp
let env: Record<string, string>
let casesPath: string

// Only the env file is written: the command needs no config.json.
beforeEach(async () => {
  dir = makeTempDir()
  jobApp = await startFakeJobApp()
  env = { PATH: process.env.PATH ?? '', HOME: dir.root }
  casesPath = join(dir.root, '.config/job-agent/evals/cases.json')
  dir.write('.config/job-agent/env', jobAppEnv())
})

afterEach(async () => {
  await jobApp.close()
  dir.remove()
})

function jobAppEnv(overrides: { url?: string; password?: string } = {}): string {
  const { url = jobApp.url, password = jobApp.password } = overrides
  return `JOBAPP_API_URL=${url}\nJOBAPP_USERNAME=${jobApp.username}\nJOBAPP_PASSWORD=${password}\n`
}

function run(...args: string[]) {
  return runNode(command, args, env)
}

function readIds(path: string): number[] {
  return JSON.parse(readFileSync(path, 'utf8')).cases.map((evalCase: { id: number }) => evalCase.id)
}

test('adds the named ads and only reads from job-app', async () => {
  jobApp.ads.push(
    fakeAd({ id: 1, title: 'Developer\nin two lines', state: 'ready', body: 'Ad text' }),
    fakeAd({ id: 2, state: 'dismissed' }),
    fakeAd({ id: 3 }),
  )

  expect(await run('1', '2')).toEqual({
    status: 0,
    stderr: '',
    stdout:
      'added: 1 Developer in two lines\n' +
      'added: 2 Developer 2 (no text: evaluation is skip)\n' +
      `label the new cases in ${casesPath}: keep, reject or skip\n`,
  })
  expect(readIds(casesPath)).toEqual([1, 2])
  expect(jobApp.requests).toEqual(['POST /api/login', 'GET /api/ads/1', 'GET /api/ads/2'])
})

test('a second export says the case is left as it is', async () => {
  jobApp.ads.push(fakeAd({ id: 1, body: 'Ad text' }))
  await run('1')

  expect(await run('1')).toEqual({
    status: 0,
    stderr: '',
    stdout: 'already in the file, left as it is: 1 Developer 1\n',
  })
  expect(readIds(casesPath)).toEqual([1])
})

test('the file goes under XDG_CONFIG_HOME when that is set', async () => {
  env.XDG_CONFIG_HOME = join(dir.root, 'xdg')
  dir.write('xdg/job-agent/env', jobAppEnv())
  jobApp.ads.push(fakeAd({ id: 1, body: 'Ad text' }))

  const xdgCasesPath = join(dir.root, 'xdg/job-agent/evals/cases.json')
  expect((await run('1')).stdout).toContain(`label the new cases in ${xdgCasesPath}: `)
  expect(readIds(xdgCasesPath)).toEqual([1])
  expect(existsSync(casesPath)).toBe(false)
})

test.each([
  ['no id', []],
  ['a word', ['1', 'two']],
  ['zero', ['0']],
])("no id, or one that isn't a number, exits 2 with the usage: %s", async (_name, args) => {
  expect(await run(...args)).toEqual({ status: 2, stderr: `${USAGE}\n`, stdout: '' })
  expect(jobApp.requests).toEqual([])
})

test('an unknown ad exits 1 and writes nothing', async () => {
  jobApp.ads.push(fakeAd({ id: 1, body: 'Ad text' }))

  expect(await run('1', '99')).toEqual({
    status: 1,
    stderr: 'job-app GET /api/ads/99: 404 ad not found\n',
    stdout: '',
  })
  expect(existsSync(casesPath)).toBe(false)
})

test('a missing env file exits 2 naming it', async () => {
  env.HOME = join(dir.root, 'empty')

  expect(await run('1')).toEqual({
    status: 2,
    stderr: `${join(env.HOME, '.config/job-agent/env')}: file not found\n`,
    stdout: '',
  })
})

test('job-app out of reach or refusing the login exits 1 and writes nothing', async () => {
  const envFile = dir.write('.config/job-agent/env', jobAppEnv({ url: UNREACHABLE_URL }))
  expect(await run('1')).toEqual({ status: 1, stderr: `cannot reach job-app at ${UNREACHABLE_URL}\n`, stdout: '' })

  dir.write('.config/job-agent/env', jobAppEnv({ password: 'wrong' }))
  expect(await run('1')).toEqual({
    status: 1,
    stderr: `job-app login failed: check JOBAPP_USERNAME and JOBAPP_PASSWORD in ${envFile}\n`,
    stdout: '',
  })
  expect(existsSync(casesPath)).toBe(false)
})
