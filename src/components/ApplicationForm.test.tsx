import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { ApplicationForm } from './ApplicationForm'

test('fills the form and calls onSubmit with the entered values', async () => {
  const user = userEvent.setup()
  const onSubmit = vi.fn()
  render(<ApplicationForm submitLabel="Add application" onSubmit={onSubmit} />)

  await user.type(screen.getByRole('textbox', { name: 'Company' }), 'Acme')
  await user.type(screen.getByRole('textbox', { name: 'Role' }), 'Engineer')
  fireEvent.change(screen.getByLabelText('Date applied'), {
    target: { value: '2026-01-15' },
  })
  fireEvent.change(screen.getByLabelText('Deadline'), {
    target: { value: '2026-02-01' },
  })
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Status' }),
    'interview',
  )
  await user.type(
    screen.getByRole('textbox', { name: 'Link' }),
    'https://acme.example/jobs/1',
  )
  await user.type(
    screen.getByRole('textbox', { name: 'Notes' }),
    'Referred by a friend',
  )
  await user.click(screen.getByRole('button', { name: 'Add application' }))

  expect(onSubmit).toHaveBeenCalledWith({
    company: 'Acme',
    role: 'Engineer',
    dateApplied: '2026-01-15',
    deadline: '2026-02-01',
    status: 'interview',
    link: 'https://acme.example/jobs/1',
    notes: 'Referred by a friend',
  })
})

test('clears the add form after submit', async () => {
  const user = userEvent.setup()
  render(<ApplicationForm submitLabel="Add application" onSubmit={vi.fn().mockResolvedValue(true)} />)

  await user.type(screen.getByRole('textbox', { name: 'Company' }), 'Acme')
  await user.type(screen.getByRole('textbox', { name: 'Role' }), 'Engineer')
  await user.type(
    screen.getByRole('textbox', { name: 'Link' }),
    'https://acme.example/jobs/1',
  )
  await user.type(
    screen.getByRole('textbox', { name: 'Notes' }),
    'Referred by a friend',
  )
  await user.click(screen.getByRole('button', { name: 'Add application' }))

  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Company' })).toHaveValue(''))
  expect(screen.getByRole('textbox', { name: 'Role' })).toHaveValue('')
  expect(screen.getByRole('textbox', { name: 'Link' })).toHaveValue('')
  expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue('')
  expect(screen.getByLabelText('Date applied')).toHaveValue('')
  expect(screen.getByLabelText('Deadline')).toHaveValue('')
  expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue('draft')
})

test('keeps the typed values when the add fails', async () => {
  const user = userEvent.setup()
  const onSubmit = vi.fn().mockResolvedValue(false)
  render(<ApplicationForm submitLabel="Add application" onSubmit={onSubmit} />)

  await user.type(screen.getByRole('textbox', { name: 'Company' }), 'Acme')
  await user.type(screen.getByRole('textbox', { name: 'Role' }), 'Engineer')
  await user.type(
    screen.getByRole('textbox', { name: 'Notes' }),
    'Referred by a friend',
  )
  await user.click(screen.getByRole('button', { name: 'Add application' }))

  expect(onSubmit).toHaveBeenCalledOnce()
  expect(screen.getByRole('textbox', { name: 'Company' })).toHaveValue('Acme')
  expect(screen.getByRole('textbox', { name: 'Role' })).toHaveValue('Engineer')
  expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue(
    'Referred by a friend',
  )
})

test('setting a date on a draft switches its status to applied', () => {
  const onSubmit = vi.fn()
  render(<ApplicationForm submitLabel="Add application" onSubmit={onSubmit} />)

  fireEvent.change(screen.getByLabelText('Date applied'), {
    target: { value: '2026-01-15' },
  })

  expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue(
    'applied',
  )
})

test('the date input is required unless the status is draft', async () => {
  const user = userEvent.setup()
  render(<ApplicationForm submitLabel="Add application" onSubmit={vi.fn()} />)

  expect(screen.getByLabelText('Date applied')).not.toBeRequired()

  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Status' }),
    'interview',
  )

  expect(screen.getByLabelText('Date applied')).toBeRequired()
})

test('the deadline is never required, regardless of status', async () => {
  const user = userEvent.setup()
  render(<ApplicationForm submitLabel="Add application" onSubmit={vi.fn()} />)

  expect(screen.getByLabelText('Deadline')).not.toBeRequired()

  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Status' }),
    'interview',
  )

  expect(screen.getByLabelText('Deadline')).not.toBeRequired()
})

test.each([true, false])(
  'the submit button is disabled until the add succeeds or fails (added: %s)',
  async (added) => {
    const user = userEvent.setup()
    let resolve!: (added: boolean) => void
    const promise = new Promise<boolean>((settle) => {
      resolve = settle
    })
    render(<ApplicationForm submitLabel="Add application" onSubmit={() => promise} />)

    await user.type(screen.getByRole('textbox', { name: 'Company' }), 'Acme')
    await user.type(screen.getByRole('textbox', { name: 'Role' }), 'Engineer')
    await user.click(screen.getByRole('button', { name: 'Add application' }))
    expect(screen.getByRole('button', { name: 'Add application' })).toBeDisabled()

    resolve(added)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add application' })).toBeEnabled())
  },
)
