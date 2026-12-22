import { expect, test } from 'vitest'
import { formatDate, formatDay, formatTimestamp } from './dates.ts'

test('formats an ISO date in the local timezone, not UTC', () => {
  // Parsed as UTC midnight this would render as 28 Feb west of Greenwich.
  expect(formatDate('2026-03-01')).toBe('1 Mar 2026')
})

test('shows a database time in local winter time', () => {
  expect(formatTimestamp('2026-01-15 09:00:00')).toBe('15 Jan 2026, 11:00')
})

test('shows a database time in local summer time', () => {
  expect(formatTimestamp('2026-07-15 21:30:00')).toBe('16 Jul 2026, 00:30')
})

test('shows the local day of a database time', () => {
  expect(formatDay('2026-11-21 22:30:00')).toBe('22 Nov 2026')
})

test('keeps the zone of a time marked Z', () => {
  expect(formatTimestamp('2026-01-15T09:00:00.000Z')).toBe('15 Jan 2026, 11:00')
})
