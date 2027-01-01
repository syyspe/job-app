// node agent/test/progressDemo.ts [interrupted|failing] — a daily run on
// dailyRunFixture.ts with invented ads, printing what agent:run prints to
// stdout. With "interrupted", the run is killed while it evaluates an ad. With
// "failing", the pre-screen fails on the first of five ads, three at a time.
import { setTimeout as wait } from 'node:timers/promises'
import { CliError } from '../lib/cliError.ts'
import { runDaily } from '../runner/lib/dailyRun.ts'
import { createProgress } from '../runner/lib/progress.ts'
import { runOutputLines } from '../runner/lib/runOutput.ts'
import { startDailyRun } from './dailyRunFixture.ts'
import type { DailyRunFixture, Overrides } from './dailyRunFixture.ts'
import { fakeAd } from './fakeJobAppAds.ts'

// Closes the fixture first: a killed process can't remove its temp directory.
function killedWhileEvaluating(fixture: DailyRunFixture): Overrides['evaluate'] {
  return async () => {
    await fixture.close()
    process.kill(process.pid, 'SIGKILL')
    return new Promise(() => {})
  }
}

// Answers by call order: the first at once, the second after the third threw.
function failingPrescreen(): Overrides['prescreen'] {
  let calls = 0
  return async () => {
    const call = ++calls
    if (call === 2) await wait(1000)
    if (call === 3) {
      await wait(500)
      throw new CliError(1, 'a later error')
    }
    return { kind: 'screened', prescreen: { verdict: 'not_promising', reason: 'A sales role.' } }
  }
}

const interrupted = process.argv[2] === 'interrupted'
const failing = process.argv[2] === 'failing'
const fixture = await startDailyRun()
fixture.fake.ads.push(
  fakeAd({ id: 1, source: 'auto', title: 'Tester', firstSeenAt: '2026-11-20 08:00:00' }),
  fakeAd({ id: 2, source: 'auto', title: 'Platform Engineer', firstSeenAt: '2026-11-20 09:00:00' }),
)
if (failing) {
  fixture.fake.ads.push(
    fakeAd({ id: 3, source: 'auto', firstSeenAt: '2026-11-20 10:00:00' }),
    fakeAd({ id: 4, source: 'auto', firstSeenAt: '2026-11-20 11:00:00' }),
    fakeAd({ id: 5, source: 'auto', firstSeenAt: '2026-11-20 12:00:00' }),
  )
  fixture.fake.transitionFailsFor = 1
}
const options = fixture.options({
  progress: createProgress(console.log, () => new Date()),
  evaluate: interrupted ? killedWhileEvaluating(fixture) : undefined,
  prescreen: failing ? failingPrescreen() : undefined,
})
if (failing) options.prescreen.config.concurrency = 3
options.evaluation.config.evaluation.perRunCap = 2

const report = await runDaily(options)
for (const line of runOutputLines(report, options.summary.appUrl)) console.log(line)
await fixture.close()
