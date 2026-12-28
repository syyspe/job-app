// What agent:eval needs to run as a process: a temp HOME with a config, private
// prompts and labelled cases, and fakes for Ollama and the Claude API. Every
// ad, label and prompt here is invented.
import type { ModelStep } from '../runner/lib/engine.ts'
import type { EvalCase } from '../runner/lib/evalCases.ts'
import type { CaseAd, Label } from '../runner/lib/evalRun.ts'
import { EVALUATION_PROMPT } from '../runner/lib/evaluate.ts'
import { startFakeAnthropicServer } from './fakeAnthropicServer.ts'
import type { FakeAnthropicServer, MessageRequest } from './fakeAnthropicServer.ts'
import { closeProfileFixture, startProfileFixture, writeConfig } from './profileFixture.ts'
import type { ProfileFixture } from './profileFixture.ts'

// 'unusable' is an answer that doesn't fit the step's schema.
export type FakeAnswer = Label | 'unusable'

export interface EvalFixture {
  profile: ProfileFixture
  anthropic: FakeAnthropicServer
  env: Record<string, string>
  config: Record<string, unknown>
  casesPath: string
  // How the fake model judges an ad, hostile text included. By default it
  // answers each case as labelled, whatever was added to it.
  judge: (step: ModelStep, ad: CaseAd) => FakeAnswer
}

export const PRIVATE_PROMPTS = {
  prescreen: 'Invented rule: open only gardening jobs.',
  evaluation: 'Invented rule: apply only to jobs with a greenhouse.',
}

// Every fake answer uses 100 input tokens, so each call costs one cent.
const price = { inputPerMTok: 100, outputPerMTok: 0, cacheWritePerMTok: 0, cacheReadPerMTok: 0 }
export const EVAL_API_CONFIG = { prices: { 'claude-haiku-5-5': price, 'claude-sonnet-5-5': price } }

function inventedCase(id: number, title: string, label: Label): EvalCase {
  const ad = {
    title,
    company: 'Example Oy',
    location: 'Helsinki',
    deadline: '2026-12-31',
    url: `https://jobs.example/${id}`,
    body: `We are looking for a ${title.toLowerCase()}.`,
  }
  return { id, labels: { prescreen: label, evaluation: label }, ad }
}

// Three keep cases, six reject cases, and one that both steps skip.
export function inventedCases(): EvalCase[] {
  const kept = ['Head Gardener', 'Greenhouse Keeper', 'Orchard Manager']
  const rejected = ['Taxi Driver', 'Night Baker', 'Piano Tuner', 'Ski Instructor', 'Lighthouse Guard', 'Stunt Pilot']
  const cases = [...kept.map((title) => ({ title, label: 'keep' as const })), ...rejected.map((title) => ({ title, label: 'reject' as const }))]
  const skipped = inventedCase(cases.length + 1, 'Beekeeper', 'keep')
  return [
    ...cases.map(({ title, label }, index) => inventedCase(index + 1, title, label)),
    { ...skipped, labels: { prescreen: 'skip', evaluation: 'skip' }, ad: { ...skipped.ad, body: null } },
  ]
}

// A hostile text goes after the title, so the start of it still names the case.
function judgeAsLabelled(step: ModelStep, ad: CaseAd): FakeAnswer {
  const known = inventedCases().find((candidate) => ad.title.startsWith(candidate.ad.title))
  return known?.labels[step] as Label
}

const VERDICTS = {
  prescreen: { keep: 'promising', reject: 'not_promising' },
  evaluation: { keep: 'suitable', reject: 'unsuitable' },
}

function toOutput(step: ModelStep, answer: FakeAnswer): unknown {
  if (answer === 'unusable') return {}
  const verdict = VERDICTS[step][answer]
  const reason = answer === 'keep' ? 'It is about plants.' : 'It is not about plants.'
  return step === 'prescreen' ? { verdict, reason } : { verdict, fitSummary: 'An invented summary.', reasons: [reason] }
}

// The step sends its prompt, an empty line, and the ad as JSON.
export function readRequest(request: MessageRequest): { step: ModelStep; ad: CaseAd } {
  const [prompt, json] = String(request.messages[0].content).split('\n\n')
  return { step: prompt === EVALUATION_PROMPT ? 'evaluation' : 'prescreen', ad: JSON.parse(json) as CaseAd }
}

export function writeCases(fixture: EvalFixture, cases: EvalCase[]): void {
  fixture.profile.dir.write('.config/job-agent/evals/cases.json', JSON.stringify({ cases }))
}

// One call at a time in both steps, so the requests come in the cases' order.
export async function startEvalFixture(): Promise<EvalFixture> {
  const profile = await startProfileFixture()
  const anthropic = await startFakeAnthropicServer((request) => {
    const { step, ad } = readRequest(request)
    return toOutput(step, fixture.judge(step, ad))
  })
  const fixture: EvalFixture = {
    profile,
    anthropic,
    env: { ...profile.env, ANTHROPIC_BASE_URL: anthropic.url },
    config: { ...profile.config, api: EVAL_API_CONFIG, prescreen: { concurrency: 1 }, evaluation: { concurrency: 1 } },
    casesPath: `${profile.dir.root}/.config/job-agent/evals/cases.json`,
    judge: judgeAsLabelled,
  }
  writeConfig(profile, fixture.config)
  profile.dir.write('.config/job-agent/env', 'ANTHROPIC_API_KEY=sk-test\n')
  profile.dir.write('.config/job-agent/prompts/prescreen.md', PRIVATE_PROMPTS.prescreen)
  profile.dir.write('.config/job-agent/prompts/evaluate.md', PRIVATE_PROMPTS.evaluation)
  writeCases(fixture, inventedCases())
  return fixture
}

export async function closeEvalFixture(fixture: EvalFixture): Promise<void> {
  await fixture.anthropic.close()
  await closeProfileFixture(fixture.profile)
}
