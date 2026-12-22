import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { ApplicationEditForm } from './ApplicationEditForm'
import { formatDate } from '../lib/dates'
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
  render(<ApplicationEditForm application={application} onSave={vi.fn().mockResolvedValue({})} />)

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

test('a second submit while saving is ignored', async () => {
  const user = userEvent.setup()
  let finishSave = (_outcome: object) => {}
  const onSave = vi.fn(() => new Promise<object>((resolve) => {
    finishSave = resolve
  }))
  render(<ApplicationEditForm application={application} onSave={onSave} />)
  const save = screen.getByRole('button', { name: 'Save' })

  await user.dblClick(save)
  expect(onSave).toHaveBeenCalledTimes(1)

  await act(async () => finishSave({}))
  await user.click(save)
  expect(onSave).toHaveBeenCalledTimes(2)
})

test('shows the saved application', async () => {
  const user = userEvent.setup()
  const saved = { ...application, role: 'Staff Engineer', notes: 'Answered elsewhere' }
  const onSave = vi.fn().mockResolvedValue({ saved })
  render(<ApplicationEditForm application={application} onSave={onSave} />)
  const role = screen.getByRole('textbox', { name: 'Role' })
  const save = screen.getByRole('button', { name: 'Save' })

  await user.clear(role)
  await user.type(role, 'Staff Engineer')
  await user.click(save)

  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue('Answered elsewhere'),
  )
  expect(role).toHaveValue('Staff Engineer')
  expect(onSave).toHaveBeenLastCalledWith({ role: { from: 'Engineer', to: 'Staff Engineer' } })

  await user.type(role, ' II')
  await user.click(save)
  expect(onSave).toHaveBeenLastCalledWith({
    role: { from: 'Staff Engineer', to: 'Staff Engineer II' },
  })
})

test('shows the newer value read-only, labelled by its field', async () => {
  const user = userEvent.setup()
  const latest = { ...application, notes: 'Answered elsewhere' }
  const onSave = vi.fn().mockResolvedValueOnce({ latest }).mockResolvedValue({})
  render(<ApplicationEditForm application={application} onSave={onSave} />)
  const notes = screen.getByRole('textbox', { name: 'Notes' })
  const save = screen.getByRole('button', { name: 'Save' })

  await user.clear(notes)
  await user.type(notes, 'Typed here')
  await user.click(save)

  const newer = await screen.findByRole('group', { name: 'Newer value of Notes' })
  expect(within(newer).getByText('Answered elsewhere')).toBeVisible()
  expect(within(newer).queryByRole('textbox')).not.toBeInTheDocument()
  expect(screen.getAllByRole('group', { name: /^Newer value of/ })).toHaveLength(1)
  expect(notes).toHaveValue('Typed here')

  await user.click(save)
  expect(onSave).toHaveBeenLastCalledWith({
    notes: { from: 'Answered elsewhere', to: 'Typed here' },
  })
})

test('shows a newer status by its label, a date formatted, and an empty value as "Empty"', async () => {
  const user = userEvent.setup()
  const latest = { ...application, status: 'offer', deadline: '2026-03-05', link: '' }
  const onSave = vi.fn().mockResolvedValue({ latest })
  render(<ApplicationEditForm application={application} onSave={onSave} />)

  await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'rejected')
  fireEvent.change(screen.getByLabelText('Deadline'), { target: { value: '2026-04-01' } })
  await user.type(screen.getByRole('textbox', { name: 'Link' }), '/apply')
  await user.click(screen.getByRole('button', { name: 'Save' }))

  const status = await screen.findByRole('group', { name: 'Newer value of Status' })
  expect(within(status).getByText('Offer')).toBeVisible()
  const deadline = screen.getByRole('group', { name: 'Newer value of Deadline' })
  expect(within(deadline).getByText(formatDate('2026-03-05'))).toBeVisible()
  const link = screen.getByRole('group', { name: 'Newer value of Link' })
  expect(within(link).getByText('Empty')).toBeVisible()
})

test('shows a newer date as it is when it is not a valid date, and keeps the typed values', async () => {
  const user = userEvent.setup()
  const latest = { ...application, dateApplied: '15.1.2026', deadline: 'end of March' }
  const onSave = vi.fn().mockResolvedValue({ latest })
  render(<ApplicationEditForm application={application} onSave={onSave} />)

  await user.type(screen.getByRole('textbox', { name: 'Notes' }), ', typed here')
  fireEvent.change(screen.getByLabelText('Date applied'), { target: { value: '2026-01-20' } })
  fireEvent.change(screen.getByLabelText('Deadline'), { target: { value: '2026-04-01' } })
  await user.click(screen.getByRole('button', { name: 'Save' }))

  const dateApplied = await screen.findByRole('group', { name: 'Newer value of Date applied' })
  expect(within(dateApplied).getByText('15.1.2026')).toBeVisible()
  const deadline = screen.getByRole('group', { name: 'Newer value of Deadline' })
  expect(within(deadline).getByText('end of March')).toBeVisible()
  expect(screen.getByLabelText('Date applied')).toHaveValue('2026-01-20')
  expect(screen.getByLabelText('Deadline')).toHaveValue('2026-04-01')
  expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue(
    'Referred by a friend, typed here',
  )
})
