// Stub agent:run for e2e: the server spawns it when AGENT_RUNNER_ROOT points here.
// It runs long enough for the panel, which polls every 3 s, to show it going.
import { setTimeout as sleep } from 'node:timers/promises'
import { createProgress } from '../../../../../../agent/runner/lib/progress.ts'

const progress = createProgress(console.log, () => new Date())

progress('collect started')
progress('collect finished')
progress('pre-screen started')
progress('pre-screen ad 412: Tester, Example Oy')
await sleep(5000)
progress('pre-screen ad 412: promising')
progress('pre-screen finished')
console.log('Read 1 new email.')
console.log('summary: nothing to report')
console.log('api: $0.32 run, $4.62 month')
