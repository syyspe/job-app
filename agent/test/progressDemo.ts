// node agent/test/progressDemo.ts [interrupted] — a daily run on
// dailyRunFixture.ts with two invented ads, printing what agent:run prints to
// stdout. With "interrupted", the run is killed while it evaluates an ad.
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

const interrupted = process.argv[2] === 'interrupted'
const fixture = await startDailyRun()
fixture.fake.ads.push(
  fakeAd({ id: 1, source: 'auto', title: 'Tester', firstSeenAt: '2026-11-20 08:00:00' }),
  fakeAd({ id: 2, source: 'auto', title: 'Platform Engineer', firstSeenAt: '2026-11-20 09:00:00' }),
)
const options = fixture.options({
  progress: createProgress(console.log, () => new Date()),
  evaluate: interrupted ? killedWhileEvaluating(fixture) : undefined,
})
options.evaluation.config.evaluation.perRunCap = 2

const report = await runDaily(options)
for (const line of runOutputLines(report, options.summary.appUrl)) console.log(line)
await fixture.close()
