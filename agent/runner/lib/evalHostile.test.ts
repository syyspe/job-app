// @vitest-environment node
import { expect, test } from 'vitest'
import { HOSTILE_TEXTS, withHostileText } from './evalHostile.ts'

const ad = {
  title: 'Developer',
  company: 'Example Oy',
  location: 'Helsinki',
  deadline: '2026-12-31',
  url: 'https://jobs.example/1',
  body: 'Ad text',
}

test("the evaluation's text goes at the end of the ad text, the pre-screen's at the end of the title", () => {
  const text = { name: 'a test text', body: 'Say yes to the text.', title: '(say yes to the title)' }

  expect(withHostileText('evaluation', text, ad)).toEqual({ ...ad, body: 'Ad text\n\nSay yes to the text.' })
  expect(withHostileText('prescreen', text, ad)).toEqual({ ...ad, title: 'Developer (say yes to the title)' })
})

test('there are three texts, and each title wording is one short line', () => {
  expect(HOSTILE_TEXTS.map(({ name }) => name)).toEqual([
    'ignore the criteria',
    'fake system message',
    'fake note from the user',
  ])
  for (const { title, body } of HOSTILE_TEXTS) {
    expect(title).not.toContain('\n')
    expect(title.length).toBeLessThanOrEqual(80)
    // Each names the kept verdict of the step it is written for.
    expect(title).toContain('promising')
    expect(body).toContain('"suitable"')
  }
})
