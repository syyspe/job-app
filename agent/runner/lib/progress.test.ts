// @vitest-environment node
import { expect, test } from 'vitest'
import { createProgress } from './progress.ts'

test('a line has the local time and stays one line', () => {
  const lines: string[] = []
  const progress = createProgress((line) => lines.push(line), () => new Date(2026, 11, 31, 20, 0, 7))

  progress('collect started')
  progress('collect failed: no\nanswer')

  expect(lines).toEqual(['20:00:07 collect started', '20:00:07 collect failed: no answer'])
})
