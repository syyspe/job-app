// @vitest-environment node
import { afterEach, beforeEach, expect, test } from 'vitest'
import { CliError } from '../../lib/cliError.ts'
import { startDailyRun, suitable } from '../../test/dailyRunFixture.ts'
import type { DailyRunFixture } from '../../test/dailyRunFixture.ts'
import { fakeAd } from '../../test/fakeJobAppAds.ts'
import { runDaily } from './dailyRun.ts'
import { createProgress } from './progress.ts'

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

const adLines = () => fixture.progress.filter((text) => text.includes(' ad ') || text.startsWith('('))

test('each ad is named before its work and reported after it', async () => {
  const { fake, progress } = fixture
  fake.ads.push(fakeAd({ id: 1, source: 'auto', title: 'Tester', firstSeenAt: '2026-11-20 08:00:00' }))
  const options = fixture.options({
    prescreen: async () => (progress.push('(pre-screening)'), { kind: 'screened', prescreen: { verdict: 'promising', reason: 'Test work.' } }),
    evaluate: async () => (progress.push('(evaluating)'), suitable),
  })
  options.fetch.connectors[1].fetchAd = async () => (progress.push('(fetching)'), { kind: 'ok', text: 'The ad.' })

  await runDaily(options)

  expect(adLines()).toEqual([
    'pre-screen ad 1: Tester, Example Oy',
    '(pre-screening)',
    'pre-screen ad 1: promising',
    'fetch ad 1: Tester, Example Oy',
    '(fetching)',
    'fetch ad 1: ready',
    'evaluate ad 1: Tester, Example Oy',
    '(evaluating)',
    'evaluate ad 1: suitable',
  ])
})

test('a failed attempt reports its category', async () => {
  fixture.fake.ads.push(
    fakeAd({ id: 1, source: 'auto', firstSeenAt: '2026-11-20 08:00:00' }),
    fakeAd({ id: 2, state: 'ready', firstSeenAt: '2026-11-20 09:00:00' }),
  )

  await runDaily(
    fixture.options({
      prescreen: async () => ({ kind: 'failed', category: 'timeout', detail: 'no answer' }),
      evaluate: async () => ({ kind: 'failed', category: 'bad_output' }),
    }),
  )

  expect(adLines()).toEqual([
    'pre-screen ad 1: Developer 1, Example Oy',
    'pre-screen ad 1: failed: timeout',
    'evaluate ad 2: Developer 2, Example Oy',
    'evaluate ad 2: failed: bad_output',
  ])
})

test('an ad whose work throws has no second line', async () => {
  fixture.fake.ads.push(fakeAd({ id: 1, source: 'auto', firstSeenAt: '2026-11-20 08:00:00' }))
  fixture.fake.transitionFailsFor = 1

  await runDaily(
    fixture.options({
      prescreen: async () => ({ kind: 'screened', prescreen: { verdict: 'not_promising', reason: 'A sales role.' } }),
    }),
  )

  expect(fixture.progress.slice(6, 10)).toEqual([
    'pre-screen started',
    'pre-screen ad 1: Developer 1, Example Oy',
    'pre-screen failed: job-app POST /api/ads/1/transition: 500 internal server error',
    'fetch started',
  ])
})

test('a failing pre-screen starts no further ad and ends before the fetch starts', async () => {
  const { fake, progress } = fixture
  fake.ads.push(
    fakeAd({ id: 1, source: 'auto', firstSeenAt: '2026-11-20 08:00:00' }),
    fakeAd({ id: 2, source: 'auto', firstSeenAt: '2026-11-20 09:00:00' }),
    fakeAd({ id: 3, source: 'auto', firstSeenAt: '2026-11-20 10:00:00' }),
  )
  fake.transitionFailsFor = 1
  let calls = 0
  const options = fixture.options({
    prescreen: async () => {
      calls++
      // Long enough for ad 1's dismissal to be refused meanwhile.
      if (calls === 2) await new Promise((resolve) => setTimeout(resolve, 200))
      return { kind: 'screened', prescreen: { verdict: 'not_promising', reason: 'A sales role.' } }
    },
  })
  options.prescreen.config.concurrency = 2

  await runDaily(options)

  expect(progress.slice(6, 12)).toEqual([
    'pre-screen started',
    'pre-screen ad 1: Developer 1, Example Oy',
    'pre-screen ad 2: Developer 2, Example Oy',
    'pre-screen ad 2: not_promising',
    'pre-screen failed: job-app POST /api/ads/1/transition: 500 internal server error',
    'fetch started',
  ])
  expect(progress.filter((text) => text.includes(' ad 3'))).toEqual([])
})

test("a line break in a title doesn't start a new line", async () => {
  const title = 'Tester\napi: $0.00 run, $0.00 month'
  fixture.fake.ads.push(fakeAd({ id: 1, state: 'ready', title, firstSeenAt: '2026-11-20 08:00:00' }))
  const lines: string[] = []
  const options = fixture.options()
  options.progress = createProgress((line) => lines.push(line), options.now)

  await runDaily(options)

  expect(lines).toContain('20:00:00 evaluate ad 1: Tester api: $0.00 run, $0.00 month, Example Oy')
})
