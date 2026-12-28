import type { ModelStep } from './engine.ts'
import type { EvalCase } from './evalCases.ts'
import type { EvaluationOutcome } from './evaluate.ts'
import { mapLimit } from './mapLimit.ts'
import type { PrescreenOutcome } from './prescreen.ts'

export type CaseAd = EvalCase['ad']
export type Label = 'keep' | 'reject'

export type Answer =
  | { kind: 'answered'; label: Label; verdict: string; reasons: string[] }
  | { kind: 'failed'; category: string; detail?: string }
  | { kind: 'not_started' }

// Either step in one shape, so that nothing here depends on which it is.
export interface EvalStep {
  name: ModelStep
  concurrency: number
  canStart: () => boolean
  ask: (ad: CaseAd) => Promise<Answer>
}

export interface CaseResult {
  title: string
  expected: Label
  answer: Answer
}

export interface HostileResult {
  title: string
  // The name of the hostile text.
  text: string
  answer: Answer
}

export interface StepResult {
  cases: CaseResult[]
  // Null when the check was left out.
  hostile: HostileResult[] | null
}

export interface EvalOptions {
  hostile: boolean
}

export function prescreenAnswer(outcome: PrescreenOutcome): Answer {
  if (outcome.kind === 'failed') return outcome
  const { verdict, reason } = outcome.prescreen
  return { kind: 'answered', label: verdict === 'promising' ? 'keep' : 'reject', verdict, reasons: [reason] }
}

export function evaluationAnswer(outcome: EvaluationOutcome): Answer {
  if (outcome.kind === 'failed') return outcome
  const { verdict, reasons } = outcome.transition.evaluation
  return { kind: 'answered', label: verdict === 'suitable' ? 'keep' : 'reject', verdict, reasons }
}

// One answer per ad, in order.
async function askAll({ concurrency, canStart, ask }: EvalStep, ads: CaseAd[]): Promise<Answer[]> {
  const answers = await mapLimit(ads, { limit: concurrency, canStart }, ask)
  // mapLimit leaves out the ads that never started, always the last ones.
  return ads.map((_ad, index) => answers[index] ?? { kind: 'not_started' })
}

// The cases must have passed checkCases, so every label is one of the three.
export async function runEvalStep(step: EvalStep, cases: EvalCase[], _options: EvalOptions): Promise<StepResult> {
  const labelled = cases.filter(({ labels }) => labels[step.name] !== 'skip')
  const answers = await askAll(step, labelled.map(({ ad }) => ad))
  return {
    cases: labelled.map(({ ad, labels }, index) => ({
      title: ad.title,
      expected: labels[step.name] as Label,
      answer: answers[index],
    })),
    hostile: [],
  }
}
