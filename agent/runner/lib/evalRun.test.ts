// @vitest-environment node
import { setTimeout as sleep } from 'node:timers/promises'
import { expect, test } from 'vitest'
import type { EvalCase } from './evalCases.ts'
import { evaluationAnswer, prescreenAnswer, runEvalStep } from './evalRun.ts'
import type { Answer, CaseAd, EvalStep, Label } from './evalRun.ts'
import { UNSURE_REASON, evaluateAd } from './evaluate.ts'
import { prescreenAd } from './prescreen.ts'

function evalCase(id: number, prescreen: string, evaluation = 'skip'): EvalCase {
  const ad = { title: `Developer ${id}`, company: '', location: '', deadline: '', url: '', body: 'Ad text' }
  return { id, labels: { prescreen, evaluation }, ad }
}

function answered(label: Label): Answer {
  return { kind: 'answered', label, verdict: `verdict for ${label}`, reasons: ['Because.'] }
}

function stepWith(overrides: Partial<EvalStep>): EvalStep {
  return { name: 'prescreen', concurrency: 2, canStart: () => true, ask: async () => answered('keep'), ...overrides }
}

test('asks about every case not labelled skip, within the concurrency', async () => {
  const asked: string[] = []
  let running = 0
  let mostRunning = 0
  const ask = async (ad: CaseAd) => {
    asked.push(ad.title)
    running += 1
    mostRunning = Math.max(mostRunning, running)
    await sleep(5)
    running -= 1
    return answered('keep')
  }
  const cases = [
    evalCase(1, 'keep', 'reject'),
    evalCase(2, 'skip', 'keep'),
    evalCase(3, 'reject', 'skip'),
    evalCase(4, 'keep', 'skip'),
  ]

  const prescreen = await runEvalStep(stepWith({ ask }), cases)

  expect(prescreen.cases).toEqual([
    { title: 'Developer 1', expected: 'keep', answer: answered('keep') },
    { title: 'Developer 3', expected: 'reject', answer: answered('keep') },
    { title: 'Developer 4', expected: 'keep', answer: answered('keep') },
  ])
  expect(asked).toEqual(['Developer 1', 'Developer 3', 'Developer 4'])
  expect(mostRunning).toBe(2)

  const evaluation = await runEvalStep(stepWith({ name: 'evaluation' }), cases)
  expect(evaluation.cases.map(({ title, expected }) => [title, expected])).toEqual([
    ['Developer 1', 'reject'],
    ['Developer 2', 'keep'],
  ])
})

test('unsure counts as keep in both steps', async () => {
  const { ad } = evalCase(1, 'keep')
  const answering = (output: unknown) => async () => ({ kind: 'ok' as const, output })

  const prescreen = async (verdict: string) =>
    prescreenAnswer(await prescreenAd(ad, answering({ verdict, reason: 'The title.' })))
  expect(await prescreen('unsure')).toEqual({ kind: 'answered', label: 'keep', verdict: 'promising', reasons: ['The title.'] })
  expect(await prescreen('promising')).toMatchObject({ label: 'keep', verdict: 'promising' })
  expect(await prescreen('not_promising')).toMatchObject({ label: 'reject', verdict: 'not_promising' })

  const evaluation = async (verdict: string) =>
    evaluationAnswer(await evaluateAd(ad, answering({ verdict, fitSummary: 'A summary.', reasons: ['Is Go required?'] })))
  expect(await evaluation('unsure')).toEqual({
    kind: 'answered',
    label: 'keep',
    verdict: 'suitable',
    reasons: [UNSURE_REASON, 'Is Go required?'],
  })
  expect(await evaluation('suitable')).toMatchObject({ label: 'keep', verdict: 'suitable' })
  expect(await evaluation('unsuitable')).toMatchObject({ label: 'reject', verdict: 'unsuitable' })
})

test('a failed step keeps its category and detail', async () => {
  const failed = { kind: 'failed' as const, category: 'model_failed' as const, detail: '529 overloaded' }
  const ask = async ({ title }: CaseAd) => (title === 'Developer 1' ? prescreenAnswer(failed) : answered('reject'))

  const { cases } = await runEvalStep(stepWith({ ask }), [evalCase(1, 'keep'), evalCase(2, 'reject')])

  expect(cases.map(({ answer }) => answer)).toEqual([failed, answered('reject')])
  expect(evaluationAnswer(failed)).toEqual(failed)
})

test('a case the budget kept back is not started', async () => {
  let calls = 0
  const ask = async () => {
    calls += 1
    return answered('keep')
  }
  const step = stepWith({ concurrency: 1, canStart: () => calls < 1, ask })

  const { cases } = await runEvalStep(step, [evalCase(1, 'keep'), evalCase(2, 'reject'), evalCase(3, 'keep')])

  expect(cases).toEqual([
    { title: 'Developer 1', expected: 'keep', answer: answered('keep') },
    { title: 'Developer 2', expected: 'reject', answer: { kind: 'not_started' } },
    { title: 'Developer 3', expected: 'keep', answer: { kind: 'not_started' } },
  ])
  expect(calls).toBe(1)
})
