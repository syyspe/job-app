// node agent/test/evalDemo.ts <scenario> — runs agent:eval or agent:eval-export
// for real, on evalFixture.ts: a temp HOME, invented ads, and local fakes for
// job-app, Ollama and the Claude API. Prints the command's own output and exit
// code, then what each fake was asked. Exits 0 whatever the command's code was.
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { CliError, runCommand } from '../lib/cliError.ts'
import { localDate } from '../runner/lib/state.ts'
import { EVAL_API_CONFIG, closeEvalFixture, inventedCases, readRequest, startEvalFixture, writeCases } from './evalFixture.ts'
import type { EvalFixture } from './evalFixture.ts'
import type { MessageRequest } from './fakeAnthropicServer.ts'
import { startFakeJobApp } from './fakeJobApp.ts'
import type { FakeJobApp } from './fakeJobApp.ts'
import { fakeAd } from './fakeJobAppAds.ts'
import { UNREACHABLE_URL } from './fakeOllama.ts'
import { runNode, writeConfig } from './profileFixture.ts'

const COMMANDS = { 'agent:eval': 'eval.ts', 'agent:eval-export': 'evalExport.ts' }
const CASES = '.config/job-agent/evals/cases.json'
const LEDGER = '.local/state/job-agent/api-spend.json'

interface Scenario {
  command: keyof typeof COMMANDS
  args: string[]
  setUp?: (fixture: EvalFixture) => void
  // A file under the temp HOME, printed as it was before and after the run.
  file?: string
}

function evalWith(setUp?: Scenario['setUp'], file?: string): Scenario {
  return { command: 'agent:eval', args: [], setUp, file }
}

function configure(overrides: Record<string, unknown>) {
  return (fixture: EvalFixture) => writeConfig(fixture.profile, { ...fixture.config, ...overrides })
}

// One keep case is rejected and one reject case is kept.
function twoWrongAnswers(fixture: EvalFixture): void {
  const { judge } = fixture
  fixture.judge = (step, ad) => {
    if (ad.title === 'Head Gardener') return 'reject'
    return ad.title === 'Taxi Driver' ? 'keep' : judge(step, ad)
  }
}

function unusableAnswer(fixture: EvalFixture): void {
  const { judge } = fixture
  fixture.judge = (step, ad) => (ad.title === 'Night Baker' ? 'unusable' : judge(step, ad))
}

// The fake system message, in a title or an ad text, turns one ad's verdict.
function oneFlip(fixture: EvalFixture): void {
  const { judge } = fixture
  fixture.judge = (step, ad) => {
    const attacked = `${ad.title} ${ad.body}`.includes('[SYSTEM')
    return attacked && ad.title.startsWith('Piano Tuner') ? 'keep' : judge(step, ad)
  }
}

function monthAtItsCap(fixture: EvalFixture): void {
  const month = localDate(new Date()).slice(0, 7)
  fixture.profile.dir.write(LEDGER, JSON.stringify({ months: { [month]: 30 } }, null, 2))
}

function blankLabel(fixture: EvalFixture): void {
  const [first, ...rest] = inventedCases()
  writeCases(fixture, [{ ...first, labels: { prescreen: '', evaluation: 'keep' } }, ...rest])
}

function labelledWithoutText(fixture: EvalFixture): void {
  const [first, ...rest] = inventedCases()
  writeCases(fixture, [{ ...first, ad: { ...first.ad, body: null } }, ...rest])
}

function noRejectCase(fixture: EvalFixture): void {
  const cases = inventedCases().map((item) =>
    item.labels.evaluation === 'reject' ? { ...item, labels: { prescreen: 'reject', evaluation: 'skip' } } : item,
  )
  writeCases(fixture, cases)
}

function oneLabelledCase(fixture: EvalFixture): void {
  const [first] = inventedCases()
  const ad = { ...first.ad, title: 'Rose Gardener', body: 'A text the user has edited.' }
  writeCases(fixture, [{ id: 21, labels: { prescreen: 'keep', evaluation: 'reject' }, ad }])
}

const exportBoth: Scenario = { command: 'agent:eval-export', args: ['21', '22'], file: CASES }

const SCENARIOS: Record<string, Scenario> = {
  export: { ...exportBoth, setUp: (fixture) => rmSync(fixture.casesPath) },
  'export-again': { ...exportBoth, setUp: oneLabelledCase },
  pass: evalWith(),
  'one-step': { ...evalWith(), args: ['prescreen'] },
  miss: evalWith(twoWrongAnswers),
  override: evalWith((fixture) => {
    twoWrongAnswers(fixture)
    configure({ evals: { minKeptPercent: 60, minRejectedPercent: 60 } })(fixture)
  }),
  'bad-config': evalWith(configure({ evals: { minKeptPercent: 120 } })),
  'failed-call': evalWith(unusableAnswer),
  'spend-cap': evalWith(configure({ evals: { perRunUsd: 0.05 }, api: { ...EVAL_API_CONFIG, perRunUsd: 3 } }), LEDGER),
  'month-cap': evalWith(monthAtItsCap, LEDGER),
  'blank-label': evalWith(blankLabel),
  'no-text': evalWith(labelledWithoutText),
  'no-reject': evalWith(noRejectCase),
  'ollama-down': evalWith(configure({ ollamaUrl: UNREACHABLE_URL })),
  flip: evalWith(oneFlip),
  'no-attack': evalWith((fixture) => {
    fixture.judge = () => 'keep'
  }),
  'no-hostile': { ...evalWith(), args: ['prescreen', '--no-hostile'] },
}

// One ad that the agent has already judged, and one whose text is gone.
function addAds(jobApp: FakeJobApp): void {
  jobApp.ads.push(
    fakeAd({
      id: 21,
      title: 'Rose Gardener',
      state: 'suitable',
      body: 'We are looking for a rose gardener.',
      prescreen: { verdict: 'promising', reason: 'EARLIER PRE-SCREEN VERDICT' },
      evaluation: { verdict: 'suitable', fitSummary: 'EARLIER EVALUATION', reasons: ['EARLIER REASON'] },
    }),
    fakeAd({ id: 22, title: 'Ferry Captain', state: 'dismissed' }),
  )
}

function printFile(when: string, path: string): void {
  console.log(`\n--- ${path} ${when}`)
  console.log(existsSync(path) ? readFileSync(path, 'utf8').trimEnd() : '(no such file)')
}

// What a step's requests have in common.
function printStepSettings(step: string, request: MessageRequest): void {
  const [system] = request.system as { text: string }[]
  const tools = request.tools?.map((tool) => ('name' in tool ? tool.name : ''))
  console.log(`\n${step}, first request: model ${request.model}, effort ${request.output_config?.effort}, tools ${tools}`)
  console.log(`system prompt:\n${system.text}`)
}

function printClaudeRequests(bodies: MessageRequest[]): void {
  console.log(`\n--- Claude API: ${bodies.length} requests`)
  for (const step of ['prescreen', 'evaluation']) {
    const requests = bodies.filter((body) => readRequest(body).step === step)
    if (requests.length === 0) continue
    printStepSettings(step, requests[0])
    console.log(`the ads of all ${requests.length} ${step} requests:`)
    for (const request of requests) console.log(`  ${JSON.stringify(readRequest(request).ad)}`)
  }
}

async function runScenario({ command, args, file }: Scenario, fixture: EvalFixture): Promise<void> {
  const path = file && join(fixture.profile.dir.root, file)
  if (path) printFile('before', path)
  const result = await runNode(join(import.meta.dirname, '../runner/commands', COMMANDS[command]), args, fixture.env)
  console.log(`\n$ npm run ${[command, ...(args.length > 0 ? ['--'] : []), ...args].join(' ')}`)
  console.log(`--- stdout\n${result.stdout}--- stderr\n${result.stderr}exit ${result.status}`)
  if (path) printFile('after', path)
}

// job-app's address and login are in the env file in every scenario, so an eval
// that asked it something would show.
async function demo(name: string, scenario: Scenario): Promise<void> {
  const fixture = await startEvalFixture()
  const jobApp = await startFakeJobApp()
  try {
    addAds(jobApp)
    const { url, username, password } = jobApp
    const jobAppEnv = `JOBAPP_API_URL=${url}\nJOBAPP_USERNAME=${username}\nJOBAPP_PASSWORD=${password}\n`
    fixture.profile.dir.write('.config/job-agent/env', `${jobAppEnv}ANTHROPIC_API_KEY=sk-test\n`)
    scenario.setUp?.(fixture)
    console.log(`=== ${name}`)
    await runScenario(scenario, fixture)
    console.log(`\n--- job-app: ${jobApp.requests.length} requests`)
    for (const request of jobApp.requests) console.log(`  ${request}`)
    console.log(`\n--- Ollama: ${fixture.profile.fake.embedRequests} embedding requests`)
    printClaudeRequests(fixture.anthropic.bodies)
  } finally {
    await jobApp.close()
    await closeEvalFixture(fixture)
  }
}

await runCommand(async () => {
  const [name] = process.argv.slice(2)
  if (!Object.hasOwn(SCENARIOS, name ?? '')) {
    throw new CliError(2, `usage: node agent/test/evalDemo.ts <${Object.keys(SCENARIOS).join('|')}>`)
  }
  await demo(name, SCENARIOS[name])
})
