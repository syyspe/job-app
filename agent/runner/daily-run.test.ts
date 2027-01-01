// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { chmodSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { makeTempDir } from '../test/tempDir.ts'
import type { TempDir } from '../test/tempDir.ts'

const script = join(import.meta.dirname, 'daily-run.sh')
let dir: TempDir

beforeEach(() => {
  dir = makeTempDir()
  // Without JOBAPP_API_URL the script starts no server.
  dir.write('.config/job-agent/env', 'JOBAPP_USERNAME=u\n')
})

afterEach(() => {
  dir.remove()
})

// Runs the script with a stub npm in place of the real one, and reads the log.
function runWith(npm: string) {
  chmodSync(dir.write('bin/npm', `#!/usr/bin/env bash\n${npm}\n`), 0o755)
  const env = { PATH: `${join(dir.root, 'bin')}:${process.env.PATH}`, HOME: dir.root }
  const { status } = spawnSync('bash', [script], { env })
  const logs = join(dir.root, '.local/state/job-agent/logs')
  const [log] = readdirSync(logs)
  return { status, lines: readFileSync(join(logs, log), 'utf8').trimEnd().split('\n') }
}

test('the log ends with the exit status, which is passed on', () => {
  const { status, lines } = runWith('echo "stub $*"\nexit 3')

  expect(lines).toEqual([
    expect.stringMatching(/^== \S+ daily run$/),
    'stub run --silent agent:run',
    expect.stringMatching(/^== \d{4}-\d{2}-\d{2}T\S+ agent:run exited 3$/),
  ])
  expect(status).toBe(3)
})

test('a killed agent:run is logged as 137', () => {
  const { status, lines } = runWith('kill -KILL $$')

  expect(lines.at(-1)).toMatch(/^== \S+ agent:run exited 137$/)
  expect(status).toBe(137)
})
