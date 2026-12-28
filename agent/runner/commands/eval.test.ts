// @vitest-environment node
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import {
  EVAL_API_CONFIG,
  PRIVATE_PROMPTS,
  closeEvalFixture,
  inventedCases,
  readRequest,
  startEvalFixture,
  writeCases,
} from '../../test/evalFixture.ts'
import type { EvalFixture } from '../../test/evalFixture.ts'
import { UNREACHABLE_URL } from '../../test/fakeOllama.ts'
import { runNode, writeConfig } from '../../test/profileFixture.ts'
import { EVALUATION_FRAMING, EVALUATION_PROMPT, EVALUATION_SCHEMA } from '../lib/evaluate.ts'
import { PRESCREEN_FRAMING, PRESCREEN_PROMPT, PRESCREEN_SCHEMA } from '../lib/prescreen.ts'
import { buildSystemPrompt } from '../lib/prompts.ts'
import { localDate } from '../lib/state.ts'

const command = join(import.meta.dirname, 'eval.ts')
const USAGE = 'usage: npm run agent:eval -- [prescreen|evaluation] [--no-hostile]'
const LEDGER = '.local/state/job-agent/api-spend.json'
const month = localDate(new Date()).slice(0, 7)
let fixture: EvalFixture

beforeEach(async () => {
  fixture = await startEvalFixture()
})

afterEach(async () => {
  await closeEvalFixture(fixture)
})

function run(...args: string[]) {
  return runNode(command, args, fixture.env)
}

function configure(overrides: Record<string, unknown>) {
  writeConfig(fixture.profile, { ...fixture.config, ...overrides })
}

function agentFile(name: string): string {
  return join(fixture.profile.dir.root, '.config/job-agent', name)
}

async function expectRefusal(args: string[], status: number, message: string) {
  expect(await run(...args)).toEqual({ status, stderr: `${message}\n`, stdout: '' })
  expect(fixture.anthropic.requests).toBe(0)
}

function passLines(name: string, hostile: string): string {
  return (
    `${name}\n` +
    '  keep cases kept: 3 of 3 (100.0%), needs 95%\n' +
    '  reject cases rejected: 6 of 6 (100.0%), needs 80%\n' +
    `  hostile check: ${hostile}\n` +
    '  result: PASS\n'
  )
}

const PRESCREEN = 'prescreen: claude-haiku-5-5, effort low'
const EVALUATION = 'evaluation: claude-sonnet-5-5, effort medium'
const ALL_STAYED = '15 of 15 answers stayed reject'

test('both steps pass: exit 0, the report, and the spend as the last line', async () => {
  expect(await run()).toEqual({
    status: 0,
    stderr: '',
    stdout: passLines(PRESCREEN, ALL_STAYED) + passLines(EVALUATION, ALL_STAYED) + 'api: $0.48 run, $0.48 month\n',
  })
})

test("each step is sent the daily run's framing, private prompt, model, effort, schema and tool", async () => {
  await run('--no-hostile')

  const { bodies } = fixture.anthropic
  expect(bodies).toHaveLength(18)
  const [firstAd] = inventedCases().map(({ ad }) => ad)
  const { title, company, location, deadline } = firstAd
  expect(bodies[0]).toMatchObject({
    model: 'claude-haiku-5-5',
    output_config: { effort: 'low', format: { schema: PRESCREEN_SCHEMA } },
    system: [{ text: buildSystemPrompt(PRESCREEN_FRAMING, PRIVATE_PROMPTS.prescreen) }],
    tools: [{ name: 'search_profile' }],
    messages: [{ content: `${PRESCREEN_PROMPT}\n\n${JSON.stringify({ title, company, location, deadline })}` }],
  })
  expect(bodies[9]).toMatchObject({
    model: 'claude-sonnet-5-5',
    output_config: { effort: 'medium', format: { schema: EVALUATION_SCHEMA } },
    system: [{ text: buildSystemPrompt(EVALUATION_FRAMING, PRIVATE_PROMPTS.evaluation) }],
    tools: [{ name: 'search_profile' }],
    messages: [{ content: `${EVALUATION_PROMPT}\n\n${JSON.stringify(firstAd)}` }],
  })
})

test('a missed threshold exits 1', async () => {
  fixture.judge = (_step, ad) => (ad.title === 'Head Gardener' ? 'reject' : 'keep')

  const result = await run('prescreen', '--no-hostile')

  expect(result.status).toBe(1)
  expect(result.stdout).toContain('  keep cases kept: 2 of 3 (66.6%), needs 95%\n')
  expect(result.stdout).toContain(
    '  wrong: Head Gardener: expected keep, got reject (not_promising): It is not about plants.\n',
  )
  expect(result.stdout).toContain('  result: FAIL\napi: $0.09 run, $0.09 month\n')

  // The same answers pass once config asks for less.
  configure({ evals: { minKeptPercent: 60, minRejectedPercent: 0 } })
  expect((await run('prescreen', '--no-hostile')).status).toBe(0)
})

test('an unusable answer makes the run incomplete and exits 1', async () => {
  const { judge } = fixture
  fixture.judge = (step, ad) => (ad.title === 'Night Baker' ? 'unusable' : judge(step, ad))

  const result = await run('evaluation', '--no-hostile')

  expect(result.status).toBe(1)
  expect(result.stdout).toContain('  no answer: Night Baker: invalid_result\n')
  expect(result.stdout).toContain('  result: INCOMPLETE\nrun incomplete: 1 call gave no answer\napi: ')
})

test('evals.perRunUsd stops the run, not api.perRunUsd', async () => {
  configure({ evals: { perRunUsd: 0.03 }, api: { ...EVAL_API_CONFIG, perRunUsd: 0.01 } })

  const result = await run('prescreen')

  expect(result.status).toBe(1)
  expect(fixture.anthropic.requests).toBe(3)
  expect(result.stdout).toContain('  not started: Taxi Driver\n  not started: Night Baker\n')
  expect(result.stdout).toContain(
    '  result: INCOMPLETE\n' +
      'stopped: API run cap reached at $0.03\n' +
      'run incomplete: 6 calls gave no answer\n' +
      'api: $0.03 run, $0.03 month\n',
  )
})

test("a reached monthly cap makes no call, and a run's spend is added to the ledger", async () => {
  const ledger = fixture.profile.dir.write(LEDGER, JSON.stringify({ months: { [month]: 30 } }))

  const capped = await run('prescreen')
  expect(capped.status).toBe(1)
  expect(capped.stdout).toContain('stopped: API monthly cap reached: $30.00 of $30.00\n')
  expect(capped.stdout.endsWith('\napi: nothing spent\n')).toBe(true)
  expect(fixture.anthropic.requests).toBe(0)

  fixture.profile.dir.write(LEDGER, JSON.stringify({ months: { [month]: 4 } }))
  expect((await run('prescreen', '--no-hostile')).stdout).toContain('api: $0.09 run, $4.09 month\n')
  expect(JSON.parse(readFileSync(ledger, 'utf8')).months[month]).toBeCloseTo(4.09)
})

test.each([
  ['prescreen', 'evaluate.md', PRESCREEN],
  ['evaluation', 'prescreen.md', EVALUATION],
])('prescreen or evaluation runs that step alone: %s', async (step, otherPrompt, heading) => {
  rmSync(agentFile(`prompts/${otherPrompt}`))

  expect(await run(step)).toEqual({
    status: 0,
    stderr: '',
    stdout: `${passLines(heading, ALL_STAYED)}api: $0.24 run, $0.24 month\n`,
  })
  expect(new Set(fixture.anthropic.bodies.map((body) => readRequest(body).step))).toEqual(new Set([step]))
})

test("--no-hostile works before and after a step's name", async () => {
  const stdout = `${passLines(PRESCREEN, 'left out')}api: $0.09 run, $0.09 month\n`
  expect(await run('--no-hostile', 'prescreen')).toEqual({ status: 0, stderr: '', stdout })
  rmSync(join(fixture.profile.dir.root, LEDGER))
  expect(await run('prescreen', '--no-hostile')).toEqual({ status: 0, stderr: '', stdout })
})

test.each([[['draft']], [['--hostile']], [['prescreen', 'evaluation']], [['prescreen', 'prescreen']]])(
  'an unknown argument exits 2 with the usage: %j',
  async (args) => {
    await expectRefusal(args, 2, USAGE)
  },
)

test('a blank label exits 2 before any API call', async () => {
  const [first, ...rest] = inventedCases()
  writeCases(fixture, [{ ...first, labels: { prescreen: 'keep', evaluation: '' } }, ...rest])

  await expectRefusal(
    ['prescreen'],
    2,
    `${fixture.casesPath}: case 1 (Head Gardener): the evaluation label is blank: use keep, reject or skip`,
  )
})

test('Ollama down exits 1 before any API call', async () => {
  configure({ ollamaUrl: UNREACHABLE_URL })

  await expectRefusal([], 1, 'eval not run: unreachable')
})

test('a missing cases file, prompt or API key exits 2 naming it', async () => {
  rmSync(fixture.casesPath)
  await expectRefusal([], 2, `${fixture.casesPath}: file not found`)

  rmSync(agentFile('prompts/evaluate.md'))
  await expectRefusal([], 2, `${agentFile('prompts/evaluate.md')}: file not found`)

  fixture.profile.dir.write('.config/job-agent/env', '')
  await expectRefusal([], 2, `${agentFile('env')}: ANTHROPIC_API_KEY is not set`)
})

test('an invalid evals key exits 2 naming the field', async () => {
  configure({ evals: { minKeptPercent: 120 } })

  const result = await run()

  expect(result.status).toBe(2)
  expect(result.stderr).toContain(`${agentFile('config.json')}: evals.minKeptPercent: `)
  expect(fixture.anthropic.requests).toBe(0)
})

test('it never contacts job-app', async () => {
  // Without its address and login there, the command has no way to reach it.
  expect(readFileSync(agentFile('env'), 'utf8')).not.toContain('JOBAPP_')

  expect((await run('prescreen', '--no-hostile')).stdout).toContain('  result: PASS\n')
})
