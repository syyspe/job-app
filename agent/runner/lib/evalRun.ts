import type { ModelStep } from './engine.ts'
import type { EvalCase } from './evalCases.ts'
import type { EvaluationOutcome } from './evaluate.ts'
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

export interface StepResult {
  cases: CaseResult[]
}

export function prescreenAnswer(_outcome: PrescreenOutcome): Answer {
  return { kind: 'not_started' }
}

export function evaluationAnswer(_outcome: EvaluationOutcome): Answer {
  return { kind: 'not_started' }
}

export async function runEvalStep(_step: EvalStep, _cases: EvalCase[]): Promise<StepResult> {
  return { cases: [] }
}
