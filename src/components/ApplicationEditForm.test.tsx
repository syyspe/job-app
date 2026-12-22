import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { ApplicationEditForm } from './ApplicationEditForm'
import type { Application } from '../types'

const application: Application = {
  id: 1,
  company: 'Acme',
  role: 'Engineer',
  dateApplied: '2026-01-15',
  deadline: '2026-02-01',
  status: 'interview',
  link: 'https://acme.example/jobs/1',
  notes: 'Referred by a friend',
  archived: false,
  createdAt: '2026-01-15 09:00:00',
  updatedAt: '2026-01-16 10:30:00',
  attachments: [],
}

test('keeps the edit form values after save', async () => {
  const user = userEvent.setup()
  render(<ApplicationEditForm application={application} onSave={vi.fn()} />)

  await user.click(screen.getByRole('button', { name: 'Save' }))

  expect(screen.getByRole('textbox', { name: 'Company' })).toHaveValue('Acme')
  expect(screen.getByRole('textbox', { name: 'Role' })).toHaveValue('Engineer')
  expect(screen.getByLabelText('Date applied')).toHaveValue('2026-01-15')
  expect(screen.getByLabelText('Deadline')).toHaveValue('2026-02-01')
  expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue(
    'interview',
  )
})

test('keeps in-progress edits when the parent rerenders', async () => {
  const user = userEvent.setup()
  const { rerender } = render(<ApplicationEditForm application={application} onSave={vi.fn()} />)

  await user.clear(screen.getByRole('textbox', { name: 'Role' }))
  await user.type(screen.getByRole('textbox', { name: 'Role' }), 'Staff Engineer')
  rerender(<ApplicationEditForm application={{ ...application }} onSave={vi.fn()} />)

  expect(screen.getByRole('textbox', { name: 'Role' })).toHaveValue('Staff Engineer')
})

test('changing the date on a non-draft leaves its status alone', () => {
  render(<ApplicationEditForm application={application} onSave={vi.fn()} />)

  fireEvent.change(screen.getByLabelText('Date applied'), {
    target: { value: '2026-01-20' },
  })

  expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue(
    'interview',
  )
})
