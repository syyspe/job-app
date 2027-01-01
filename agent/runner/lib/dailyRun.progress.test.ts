// @vitest-environment node
import { afterEach, beforeEach, expect, test } from 'vitest'
import { CliError } from '../../lib/cliError.ts'
import { startDailyRun } from '../../test/dailyRunFixture.ts'
import type { DailyRunFixture } from '../../test/dailyRunFixture.ts'
import { runDaily } from './dailyRun.ts'

// What the daily run reports while it is going.
let fixture: DailyRunFixture

beforeEach(async () => {
  fixture = await startDailyRun()
})

afterEach(async () => {
  await fixture.close()
})

test('each step reports its start and finish, in order', async () => {
  await runDaily(fixture.options())

  expect(fixture.progress).toEqual([
    'collect started',
    'collect finished',
    'expire hand-overs started',
    'expire hand-overs finished',
    'Ollama check started',
    'Ollama check finished',
    'pre-screen started',
    'pre-screen finished',
    'fetch started',
    'fetch finished',
    'evaluate started',
    'evaluate finished',
    'API spend started',
    'API spend finished',
    'news started',
    'news finished',
    'summary started',
    'summary finished',
  ])
})

test('a failed step reports its message and the next step starts', async () => {
  const openMailbox = async () => {
    throw new CliError(1, 'cannot reach mailbox')
  }

  await runDaily(fixture.options({ openMailbox }))

  expect(fixture.progress.slice(0, 3)).toEqual([
    'collect started',
    'collect failed: cannot reach mailbox',
    'expire hand-overs started',
  ])
})

test('an Ollama failure is reported and no model step starts', async () => {
  await runDaily(fixture.options({ health: { ok: false, reason: 'unreachable' } }))

  expect(fixture.progress.slice(4)).toEqual([
    'Ollama check started',
    'Ollama check failed: unreachable',
    'news started',
    'news finished',
    'summary started',
    'summary finished',
  ])
})
