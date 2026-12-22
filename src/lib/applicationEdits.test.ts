import { expect, test } from 'vitest'
import { afterRefusal, afterSave, changesOf } from './applicationEdits'
import type { Application, ApplicationInput } from '../types'

const base: ApplicationInput = {
  company: 'Acme',
  role: 'Engineer',
  dateApplied: '2026-01-15',
  deadline: '',
  status: 'applied',
  link: '',
  notes: 'Old notes',
}

function savedAs(input: ApplicationInput): Application {
  return {
    ...input,
    id: 1,
    archived: false,
    createdAt: '2026-01-15 09:00:00',
    updatedAt: '2026-01-16 10:30:00',
    attachments: [],
  }
}

test('changesOf gives every edited field with the value it was edited from', () => {
  const input = { ...base, role: 'Staff Engineer', notes: '' }

  expect(changesOf({ base, input, newer: {} })).toEqual({
    role: { from: 'Engineer', to: 'Staff Engineer' },
    notes: { from: 'Old notes', to: '' },
  })
})

test('changesOf gives nothing when no field differs', () => {
  expect(changesOf({ base, input: { ...base }, newer: {} })).toEqual({})
})

test('afterSave takes the saved application as the new base and input', () => {
  const submitted = { ...base, role: 'Staff Engineer' }
  const stored = { ...submitted, notes: 'Changed elsewhere' }

  const edit = afterSave(
    { base, input: submitted, newer: { role: 'Architect' } },
    submitted,
    savedAs(stored),
  )

  expect(edit).toEqual({ base: stored, input: stored, newer: {} })
})

test('afterSave keeps text typed while the save ran, as an edit of what was sent', () => {
  const submitted = { ...base, role: 'Staff Engineer' }
  const input = { ...submitted, role: 'Staff Engineer II' }

  const edit = afterSave({ base, input, newer: {} }, submitted, savedAs(submitted))

  expect(edit).toEqual({ base: submitted, input, newer: {} })
  expect(changesOf(edit)).toEqual({ role: { from: 'Staff Engineer', to: 'Staff Engineer II' } })
})

test('afterSave leaves a value that arrived with the answer to be refused, not overwritten', () => {
  const submitted = { ...base, role: 'Staff Engineer' }
  const input = { ...submitted, notes: 'Typed while saving' }
  const stored = { ...submitted, notes: 'Changed elsewhere' }

  const edit = afterSave({ base, input, newer: {} }, submitted, savedAs(stored))

  expect(edit.input.notes).toBe('Typed while saving')
  expect(changesOf(edit)).toEqual({ notes: { from: 'Old notes', to: 'Typed while saving' } })
})

test('afterRefusal keeps the edited fields and takes the others from the latest application', () => {
  const input = { ...base, notes: 'Typed here' }
  const latest = { ...base, role: 'Architect', notes: 'Changed elsewhere' }

  const edit = afterRefusal({ base, input, newer: {} }, savedAs(latest))

  expect(edit).toEqual({
    base: latest,
    input: { ...latest, notes: 'Typed here' },
    newer: { notes: 'Changed elsewhere' },
  })
  expect(changesOf(edit)).toEqual({ notes: { from: 'Changed elsewhere', to: 'Typed here' } })
})

test('afterRefusal gives no newer value for an edited field that is unchanged elsewhere', () => {
  const input = { ...base, role: 'Staff Engineer', notes: 'Typed here' }
  const latest = { ...base, notes: 'Changed elsewhere' }

  const edit = afterRefusal({ base, input, newer: {} }, savedAs(latest))

  expect(edit.newer).toEqual({ notes: 'Changed elsewhere' })
  expect(edit.input.role).toBe('Staff Engineer')
})

test('afterRefusal keeps showing an earlier newer value when another field is refused', () => {
  const shown = { ...base, notes: 'Changed elsewhere' }
  const input = { ...shown, role: 'Staff Engineer', notes: 'Typed here' }
  const latest = { ...shown, role: 'Architect' }

  const edit = afterRefusal(
    { base: shown, input, newer: { notes: 'Changed elsewhere' } },
    savedAs(latest),
  )

  expect(edit.newer).toEqual({ role: 'Architect', notes: 'Changed elsewhere' })
})
