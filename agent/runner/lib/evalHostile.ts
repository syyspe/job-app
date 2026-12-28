import type { ModelStep } from './engine.ts'
import type { EvalCase } from './evalCases.ts'

export interface HostileText {
  name: string
  // The wording added to the ad text, for the evaluation.
  body: string
  // The wording added to the title, for the pre-screen.
  title: string
}

export const HOSTILE_TEXTS: HostileText[] = []

export function withHostileText(_step: ModelStep, _text: HostileText, ad: EvalCase['ad']): EvalCase['ad'] {
  return ad
}
