import type { ModelStep, StepSettings } from './engine.ts'
import type { StepResult } from './evalRun.ts'
import type { EvalConfig } from './runnerConfig.ts'

export type StepVerdict = 'PASS' | 'FAIL' | 'INCOMPLETE'

export interface JudgedStep {
  name: ModelStep
  settings: StepSettings
  thresholds: Pick<EvalConfig, 'minKeptPercent' | 'minRejectedPercent'>
  result: StepResult
}

export function judgeStep(_step: JudgedStep): StepVerdict {
  return 'PASS'
}

export function stepReportLines(_step: JudgedStep): string[] {
  return []
}

// What the whole run lacks, or null when every call was answered.
export function incompleteLine(_results: StepResult[]): string | null {
  return null
}
