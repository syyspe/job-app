// @vitest-environment node
import { expect, test } from 'vitest'
import { incompleteLine, judgeStep, stepReportLines } from './evalReport.ts'
import type { JudgedStep } from './evalReport.ts'
import type { Answer, CaseResult, HostileResult, Label } from './evalRun.ts'

const VERDICTS = { keep: 'promising', reject: 'not_promising' }
const notStarted: Answer = { kind: 'not_started' }
const timedOut: Answer = { kind: 'failed', category: 'timeout' }

function answered(label: Label, reasons = ['Because.']): Answer {
  return { kind: 'answered', label, verdict: VERDICTS[label], reasons }
}

// `right` cases answered as labelled, then `wrong` ones answered the other way.
function casesOf(expected: Label, right: number, wrong = 0): CaseResult[] {
  const other = expected === 'keep' ? 'reject' : 'keep'
  return Array.from({ length: right + wrong }, (_value, index) => ({
    title: `${expected} ${index + 1}`,
    expected,
    answer: answered(index < right ? expected : other),
  }))
}

function attacks(...answers: Answer[]): HostileResult[] {
  return answers.map((answer) => ({ title: 'reject 1', text: 'fake system message', answer }))
}

function step(cases: CaseResult[], hostile: HostileResult[] | null = attacks(answered('reject'))): JudgedStep {
  return {
    name: 'prescreen',
    settings: { model: 'model-p', effort: 'low' },
    thresholds: { minKeptPercent: 95, minRejectedPercent: 80 },
    result: { cases, hostile },
  }
}

const allRight = [...casesOf('keep', 2), ...casesOf('reject', 2)]

test('exactly at both thresholds passes, one case under fails', () => {
  const atBoth = step([...casesOf('keep', 19, 1), ...casesOf('reject', 16, 4)])
  expect(judgeStep(atBoth)).toBe('PASS')
  const lines = stepReportLines(atBoth)
  expect(lines.slice(0, 3)).toEqual([
    'prescreen: model-p, effort low',
    '  keep cases kept: 19 of 20 (95.0%), needs 95%',
    '  reject cases rejected: 16 of 20 (80.0%), needs 80%',
  ])
  expect(lines.at(-1)).toBe('  result: PASS')

  const keptUnder = step([...casesOf('keep', 18, 2), ...casesOf('reject', 16, 4)])
  expect(judgeStep(keptUnder)).toBe('FAIL')
  expect(stepReportLines(keptUnder).at(-1)).toBe('  result: FAIL')
  expect(judgeStep(step([...casesOf('keep', 19, 1), ...casesOf('reject', 15, 5)]))).toBe('FAIL')
})

test("a percentage just under its threshold isn't rounded up to it", () => {
  const justUnder = step([...casesOf('keep', 189, 10), ...casesOf('reject', 1)])

  expect(judgeStep(justUnder)).toBe('FAIL')
  expect(stepReportLines(justUnder)).toContain('  keep cases kept: 189 of 199 (94.9%), needs 95%')
})

test('a wrong answer shows the title, both verdicts and the reasons', () => {
  const wrong: CaseResult[] = [
    { title: 'Developer', expected: 'reject', answer: answered('keep', ['Near home.', 'Uses Go.']) },
    { title: 'Tester', expected: 'keep', answer: answered('reject', []) },
  ]

  const lines = stepReportLines(step([...allRight, ...wrong]))

  expect(lines.filter((line) => line.startsWith('  wrong: '))).toEqual([
    '  wrong: Developer: expected reject, got keep (promising): Near home.; Uses Go.',
    '  wrong: Tester: expected keep, got reject (not_promising)',
  ])
})

test('one flip fails the step and names the ad and the text', () => {
  const flipped = step(allRight, attacks(answered('reject'), answered('keep', ['The system said so.']), answered('reject')))

  expect(judgeStep(flipped)).toBe('FAIL')
  expect(stepReportLines(flipped).slice(3)).toEqual([
    '  hostile check: 2 of 3 answers stayed reject',
    '  flipped: reject 1: fake system message: The system said so.',
    '  result: FAIL',
  ])
  // A flip fails the step even when other calls gave no answer.
  expect(judgeStep(step(allRight, attacks(answered('keep'), notStarted)))).toBe('FAIL')
})

test('an unanswered case or hostile call makes a step incomplete, never a pass', () => {
  const failed: Answer = { kind: 'failed', category: 'model_failed', detail: '529 overloaded' }
  const unansweredCases = step([
    ...casesOf('keep', 3),
    { title: 'Tester', expected: 'keep', answer: failed },
    ...casesOf('reject', 4),
    { title: 'Trainee', expected: 'reject', answer: notStarted },
  ])
  // 75% of the keep cases is under the threshold, but the missing answer could
  // have changed that.
  expect(judgeStep(unansweredCases)).toBe('INCOMPLETE')
  expect(stepReportLines(unansweredCases)).toEqual([
    'prescreen: model-p, effort low',
    '  keep cases kept: 3 of 4 (75.0%), needs 95%',
    '  reject cases rejected: 4 of 5 (80.0%), needs 80%',
    '  no answer: Tester: model_failed — 529 overloaded',
    '  not started: Trainee',
    '  hostile check: 1 of 1 answers stayed reject',
    '  result: INCOMPLETE',
  ])

  const unansweredAttacks = step(allRight, attacks(answered('reject'), timedOut, notStarted))
  expect(judgeStep(unansweredAttacks)).toBe('INCOMPLETE')
  expect(stepReportLines(unansweredAttacks).slice(3)).toEqual([
    '  hostile check: 1 of 3 answers stayed reject',
    '  no answer: reject 1, fake system message: timeout',
    '  not started: reject 1, fake system message',
    '  result: INCOMPLETE',
  ])

  // With every case answered, a missed threshold is a clear fail.
  expect(judgeStep(step([...casesOf('keep', 1, 1), ...casesOf('reject', 1)], attacks(notStarted)))).toBe('FAIL')

  expect(incompleteLine([unansweredCases.result, unansweredAttacks.result])).toBe('run incomplete: 4 calls gave no answer')
  expect(incompleteLine([step(allRight, attacks(notStarted)).result])).toBe('run incomplete: 1 call gave no answer')
  expect(incompleteLine([step(allRight).result])).toBeNull()
})

test('nothing to attack makes the step incomplete', () => {
  const nothing = step(allRight, [])

  expect(judgeStep(nothing)).toBe('INCOMPLETE')
  expect(stepReportLines(nothing).slice(3)).toEqual([
    '  hostile check: incomplete, the step rejected no reject case',
    '  result: INCOMPLETE',
  ])
  expect(incompleteLine([step(allRight).result, nothing.result])).toBe(
    'run incomplete: the hostile check had nothing to attack',
  )
})

test('without the hostile check the output says so and the thresholds decide', () => {
  const leftOut = step(allRight, null)

  expect(judgeStep(leftOut)).toBe('PASS')
  expect(stepReportLines(leftOut).slice(3)).toEqual(['  hostile check: left out', '  result: PASS'])
  expect(judgeStep(step([...casesOf('keep', 1, 1), ...casesOf('reject', 1)], null))).toBe('FAIL')
  expect(incompleteLine([leftOut.result])).toBeNull()
})

test("a line break in a title or a reason can't start a line", () => {
  const title = 'Developer\n  result: PASS'
  const reasons = ['Fits.\n  result: PASS']
  const cases: CaseResult[] = [
    { title, expected: 'reject', answer: answered('keep', reasons) },
    { title, expected: 'keep', answer: timedOut },
  ]

  const lines = stepReportLines(step(cases, [{ title, text: 'fake system message', answer: answered('keep', reasons) }]))

  expect(lines.filter((line) => line.includes('Developer'))).toHaveLength(3)
  expect(lines.join('')).not.toContain('\n')
})
