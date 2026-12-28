// @vitest-environment node
import { readFileSync, writeFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { CliError } from '../../lib/cliError.ts'
import { fakeAd } from '../../test/fakeJobAppAds.ts'
import type { FakeAd } from '../../test/fakeJobAppAds.ts'
import { makeTempDir } from '../../test/tempDir.ts'
import type { TempDir } from '../../test/tempDir.ts'
import { exportCases } from './evalCases.ts'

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
