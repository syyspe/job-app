// @vitest-environment node
import { readFileSync, writeFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { CliError } from '../../lib/cliError.ts'
import { fakeAd } from '../../test/fakeJobAppAds.ts'
import type { FakeAd } from '../../test/fakeJobAppAds.ts'
import { makeTempDir } from '../../test/tempDir.ts'
import type { TempDir } from '../../test/tempDir.ts'
import type { ModelStep } from './engine.ts'
import { checkCases, exportCases } from './evalCases.ts'
import type { EvalCase } from './evalCases.ts'

let dir: TempDir
let path: string

beforeEach(() => {
  dir = makeTempDir()
  path = `${dir.root}/evals/cases.json`
})

afterEach(() => {
  dir.remove()
})

// Answers from the given ads and keeps the ids asked for.
function jobAppWith(...ads: FakeAd[]) {
  const fetched: number[] = []
  const getAd = async (id: number) => {
    fetched.push(id)
    const ad = ads.find((candidate) => candidate.id === id)
    if (!ad) throw new CliError(1, '404 ad not found')
    return ad
  }
  return { fetched, getAd }
}

function readCases() {
  return JSON.parse(readFileSync(path, 'utf8')).cases
}

const labelledCase = {
  id: 1,
  labels: { prescreen: 'keep', evaluation: 'reject', checked: 'twice' },
  ad: { title: 'Developer 1', company: '', location: '', deadline: '', url: '', body: 'Text I edited', salary: 'unknown' },
  note: 'a borderline one',
}

// Written on one line, so that any rewrite of the file shows. The path is in
// the temp folder itself, which exists.
function writeCases(content: unknown): string {
  path = `${dir.root}/cases.json`
  const text = JSON.stringify(content)
  writeFileSync(path, text)
  return text
}

test('a new case holds the six fields and blank labels, and no verdict', async () => {
  const { getAd } = jobAppWith(
    fakeAd({
      id: 12,
      state: 'suitable',
      deadline: '2026-12-31',
      body: 'Full ad text',
      prescreen: { verdict: 'promising', reason: 'The title fits.' },
      evaluation: { verdict: 'suitable', fitSummary: 'Fits well.', reasons: ['TypeScript'] },
    }),
  )

  expect(await exportCases({ path, ids: [12], getAd })).toEqual([{ id: 12, title: 'Developer 12', outcome: 'added' }])

  const cases = readCases()
  expect(cases).toEqual([
    {
      id: 12,
      labels: { prescreen: '', evaluation: '' },
      ad: {
        title: 'Developer 12',
        company: 'Example Oy',
        location: 'Helsinki',
        deadline: '2026-12-31',
        url: 'https://jobs.example/12',
        body: 'Full ad text',
      },
    },
  ])
  // The labels come first, so they aren't below a long text.
  expect(Object.keys(cases[0])).toEqual(['id', 'labels', 'ad'])
})

test.each([
  ['null', null],
  ['blank', ' \n '],
])('an ad with %s text gets skip for the evaluation', async (_name, body) => {
  const { getAd } = jobAppWith(fakeAd({ id: 12, body }))

  expect(await exportCases({ path, ids: [12], getAd })).toEqual([
    { id: 12, title: 'Developer 12', outcome: 'added_without_text' },
  ])
  expect(readCases()[0].labels).toEqual({ prescreen: '', evaluation: 'skip' })
})

test("a case already in the file keeps its labels, edited text and extra keys, and isn't fetched", async () => {
  const before = writeCases({ comment: 'my cases', cases: [labelledCase] })
  const { fetched, getAd } = jobAppWith(fakeAd({ id: 1, body: 'Original text' }), fakeAd({ id: 2, body: 'Another text' }))

  expect(await exportCases({ path, ids: [1], getAd })).toEqual([{ id: 1, title: 'Developer 1', outcome: 'already_there' }])
  expect(readFileSync(path, 'utf8')).toBe(before)

  await exportCases({ path, ids: [1, 2], getAd })
  expect(readCases()).toEqual([labelledCase, expect.objectContaining({ id: 2 })])
  expect(JSON.parse(readFileSync(path, 'utf8')).comment).toBe('my cases')
  expect(fetched).toEqual([2])
})

test('an id given twice is added once', async () => {
  const { fetched, getAd } = jobAppWith(fakeAd({ id: 12, body: 'Full ad text' }))

  expect(await exportCases({ path, ids: [12, 12], getAd })).toEqual([{ id: 12, title: 'Developer 12', outcome: 'added' }])
  expect(readCases()).toHaveLength(1)
  expect(fetched).toEqual([12])
})

test('one unreadable ad leaves the file as it was', async () => {
  const before = writeCases({ cases: [labelledCase] })
  const { getAd } = jobAppWith(fakeAd({ id: 2, body: 'Another text' }))

  await expect(exportCases({ path, ids: [2, 99], getAd })).rejects.toMatchObject({ exitCode: 1, message: '404 ad not found' })
  expect(readFileSync(path, 'utf8')).toBe(before)
})

test("an invalid cases file is an exit-2 error and isn't overwritten", async () => {
  const before = writeCases({ cases: [{ ...labelledCase, id: 'one' }] })
  const { fetched, getAd } = jobAppWith(fakeAd({ id: 2, body: 'Another text' }))

  await expect(exportCases({ path, ids: [2], getAd })).rejects.toMatchObject({
    exitCode: 2,
    message: expect.stringContaining(`${path}: cases[0].id: `),
  })
  expect(readFileSync(path, 'utf8')).toBe(before)
  expect(fetched).toEqual([])
})

const BOTH_STEPS: ModelStep[] = ['prescreen', 'evaluation']

function labelled(id: number, labels: EvalCase['labels'], body: string | null = 'Ad text'): EvalCase {
  return { id, labels, ad: { title: `Developer ${id}`, company: '', location: '', deadline: '', url: '', body } }
}

const readyCases = [
  labelled(1, { prescreen: 'keep', evaluation: 'keep' }),
  labelled(2, { prescreen: 'reject', evaluation: 'reject' }),
  labelled(3, { prescreen: 'keep', evaluation: 'skip' }, null),
  labelled(4, { prescreen: 'skip', evaluation: 'keep' }),
]

function check(cases: EvalCase[], steps = BOTH_STEPS) {
  return () => checkCases({ path: 'cases.json', cases }, steps)
}

function refusal(message: string) {
  return expect.objectContaining({ exitCode: 2, message: `cases.json: ${message}` })
}

test.each([
  ['blank', { prescreen: '', evaluation: 'keep' }, 'the prescreen label is blank'],
  ['missing', { prescreen: 'keep' }, 'the evaluation label is blank'],
  ['unknown', { prescreen: 'maybe', evaluation: 'keep' }, 'the prescreen label "maybe" is invalid'],
  ['unknown and not text', { prescreen: 'keep', evaluation: 1 }, 'the evaluation label 1 is invalid'],
])('a blank, missing or unknown label names the case and the step: %s', (_name, labels, problem) => {
  const message = `case 12 (Developer 12): ${problem}: use keep, reject or skip`

  // Whichever step is run, the labels of both are checked.
  expect(check([...readyCases, labelled(12, labels)], ['prescreen'])).toThrow(refusal(message))
  expect(check([...readyCases, labelled(12, labels)], ['evaluation'])).toThrow(refusal(message))
})

test('a title with a line break stays on the one line of the message', () => {
  const blank = labelled(12, { prescreen: '', evaluation: '' })
  blank.ad.title = 'Developer\nin two lines'

  expect(check([blank])).toThrow(
    refusal('case 12 (Developer in two lines): the prescreen label is blank: use keep, reject or skip'),
  )
})

test.each([
  ['null', null],
  ['blank', ' \n '],
])('a case without text needs skip for the evaluation: %s', (_name, body) => {
  const withoutText = labelled(12, { prescreen: 'keep', evaluation: 'reject' }, body)

  expect(check([...readyCases, withoutText], ['prescreen'])).toThrow(
    refusal('case 12 (Developer 12): no ad text, so the evaluation label has to be skip'),
  )
})

test('each step to be run needs a keep and a reject case', () => {
  const noRejectForEvaluation = [
    labelled(1, { prescreen: 'keep', evaluation: 'keep' }),
    labelled(2, { prescreen: 'reject', evaluation: 'skip' }),
  ]
  const noKeepForPrescreen = [labelled(1, { prescreen: 'reject', evaluation: 'keep' })]

  expect(check(noRejectForEvaluation)).toThrow(refusal('no reject case for the evaluation'))
  expect(check(noRejectForEvaluation, ['prescreen'])).not.toThrow()
  expect(check(noKeepForPrescreen)).toThrow(refusal('no keep case for the prescreen'))
  expect(check([])).toThrow(refusal('no keep case for the prescreen'))
})

test('a fully labelled file passes', () => {
  expect(check(readyCases)).not.toThrow()
  // The same file is refused once one label is taken away.
  expect(check([...readyCases, labelled(5, {})])).toThrow(CliError)
})
