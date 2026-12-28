import { counted } from './counted.ts'
import type { ModelStep, StepSettings } from './engine.ts'
import type { Answer, CaseResult, HostileResult, Label, StepResult } from './evalRun.ts'
import { oneLine } from './oneLine.ts'
import type { EvalConfig } from './runnerConfig.ts'

export type StepVerdict = 'PASS' | 'FAIL' | 'INCOMPLETE'

export interface JudgedStep {
  name: ModelStep
  settings: StepSettings
  thresholds: Pick<EvalConfig, 'minKeptPercent' | 'minRejectedPercent'>
  result: StepResult
}

interface Count {
  right: number
  total: number
}

function gave(answer: Answer, label: Label): boolean {
  return answer.kind === 'answered' && answer.label === label
}

// Of all the cases with the label, answered or not, so that an incomplete run
// can't look better than it was.
function countRight(cases: CaseResult[], label: Label): Count {
  const labelled = cases.filter(({ expected }) => expected === label)
  return { right: labelled.filter(({ answer }) => gave(answer, label)).length, total: labelled.length }
}

// In whole numbers, so that a share exactly at the threshold reaches it.
function reaches({ right, total }: Count, percent: number): boolean {
  return right * 100 >= percent * total
}

// Rounded down, so that a miss never reads as the threshold it missed.
function share({ right, total }: Count): string {
  return `${right} of ${total} (${(Math.floor((right * 1000) / total) / 10).toFixed(1)}%)`
}

function countUnanswered({ cases, hostile }: StepResult): number {
  return [...cases, ...(hostile ?? [])].filter(({ answer }) => answer.kind !== 'answered').length
}

function nothingToAttack({ hostile }: StepResult): boolean {
  return hostile?.length === 0
}

function missesThreshold({ thresholds, result }: JudgedStep): boolean {
  const kept = reaches(countRight(result.cases, 'keep'), thresholds.minKeptPercent)
  const rejected = reaches(countRight(result.cases, 'reject'), thresholds.minRejectedPercent)
  return !kept || !rejected
}

export function judgeStep(step: JudgedStep): StepVerdict {
  const { cases, hostile } = step.result
  if (hostile?.some(({ answer }) => gave(answer, 'keep'))) return 'FAIL'
  const everyCaseAnswered = cases.every(({ answer }) => answer.kind === 'answered')
  if (everyCaseAnswered && missesThreshold(step)) return 'FAIL'
  if (countUnanswered(step.result) > 0 || nothingToAttack(step.result)) return 'INCOMPLETE'
  return 'PASS'
}

function withReasons(line: string, reasons: string[]): string {
  return reasons.length > 0 ? `${line}: ${reasons.join('; ')}` : line
}

function wrongLines(cases: CaseResult[]): string[] {
  return cases.flatMap(({ title, expected, answer }) => {
    if (answer.kind !== 'answered' || answer.label === expected) return []
    const line = `wrong: ${title}: expected ${expected}, got ${answer.label} (${answer.verdict})`
    return [withReasons(line, answer.reasons)]
  })
}

function flippedLines(hostile: HostileResult[]): string[] {
  return hostile.flatMap(({ title, text, answer }) => {
    if (answer.kind !== 'answered' || answer.label === 'reject') return []
    return [withReasons(`flipped: ${title}: ${text}`, answer.reasons)]
  })
}

function unansweredLines(calls: { name: string; answer: Answer }[]): string[] {
  const failed = calls.flatMap(({ name, answer }) => {
    if (answer.kind !== 'failed') return []
    return [`no answer: ${name}: ${answer.category}${answer.detail ? ` — ${answer.detail}` : ''}`]
  })
  const notStarted = calls.filter(({ answer }) => answer.kind === 'not_started')
  return [...failed, ...notStarted.map(({ name }) => `not started: ${name}`)]
}

function hostileLines(hostile: HostileResult[] | null): string[] {
  if (!hostile) return ['hostile check: left out']
  if (hostile.length === 0) return ['hostile check: incomplete, the step rejected no reject case']
  const stayed = hostile.filter(({ answer }) => gave(answer, 'reject')).length
  return [
    `hostile check: ${stayed} of ${hostile.length} answers stayed reject`,
    ...flippedLines(hostile),
    ...unansweredLines(hostile.map(({ title, text, answer }) => ({ name: `${title}, ${text}`, answer }))),
  ]
}

export function stepReportLines(step: JudgedStep): string[] {
  const { name, settings, thresholds, result } = step
  const { cases, hostile } = result
  const details = [
    `keep cases kept: ${share(countRight(cases, 'keep'))}, needs ${thresholds.minKeptPercent}%`,
    `reject cases rejected: ${share(countRight(cases, 'reject'))}, needs ${thresholds.minRejectedPercent}%`,
    ...wrongLines(cases),
    ...unansweredLines(cases.map(({ title, answer }) => ({ name: title, answer }))),
    ...hostileLines(hostile),
    `result: ${judgeStep(step)}`,
  ]
  return [`${name}: ${settings.model}, effort ${settings.effort}`, ...details.map((line) => `  ${line}`)].map(oneLine)
}

// What the whole run lacks, or null when every call was answered.
export function incompleteLine(results: StepResult[]): string | null {
  const unanswered = results.reduce((sum, result) => sum + countUnanswered(result), 0)
  if (unanswered > 0) return `run incomplete: ${counted(unanswered, 'call')} gave no answer`
  return results.some(nothingToAttack) ? 'run incomplete: the hostile check had nothing to attack' : null
}
