import { expect, test } from '@playwright/test'
import type { Locator, Page, TestInfo } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { logIn } from './login.ts'

const FIELDS = {
  role: 'Engineer',
  dateApplied: '2026-01-15',
  deadline: '2099-01-01',
  status: 'draft',
  link: '',
  notes: 'Old notes',
}

let company: string
let applicationId: number
let detail: Locator

test.beforeEach(async ({ page }) => {
  company = `Conflict ${randomUUID()}`
  await logIn(page)
  const response = await page.request.post('/api/applications', { data: { ...FIELDS, company } })
  applicationId = (await response.json()).id

  await page.reload()
  // Latest first, so this row stays on page 1 whatever the other specs add.
  await page.getByLabel('Sort by').selectOption({ label: 'Deadline' })
  const row = page.getByRole('button', { name: company })
  await row.click()
  detail = page.getByRole('listitem').filter({ has: row })
})

test.afterEach(async ({ page }) => {
  await page.request.delete(`/api/applications/${applicationId}`)
})

function field(name: string): Locator {
  return detail.getByRole('textbox', { name, exact: true })
}

/** Writes all seven fields, as Claude Desktop's update_application does. */
async function changeElsewhere(page: Page, changes: Partial<typeof FIELDS>) {
  const response = await page.request.put(`/api/applications/${applicationId}`, {
    data: { ...FIELDS, company, ...changes },
  })
  expect(response.ok()).toBe(true)
}

async function storedApplication(page: Page) {
  const response = await page.request.get('/api/applications')
  const applications: { id: number }[] = await response.json()
  return applications.find((application) => application.id === applicationId)
}

/**
 * Clicks Save and waits for that save's answer and toast, then for `settled`:
 * what the form shows once it is done. On code that never shows it, the wait
 * ends after its timeout, so that the screenshot is still taken.
 */
async function save(page: Page, settled: () => Promise<void> = async () => {}) {
  const toasts = page.getByRole('button', { name: /^Dismiss: / })
  await toasts.evaluateAll((buttons) => buttons.forEach((button) => (button as HTMLElement).click()))
  await expect(toasts).toHaveCount(0)

  const answered = page.waitForResponse(
    (response) =>
      ['PUT', 'PATCH'].includes(response.request().method()) &&
      new URL(response.url()).pathname === `/api/applications/${applicationId}`,
  )
  await detail.getByRole('button', { name: 'Save', exact: true }).click()
  await answered
  await toasts.first().waitFor()
  await settled().catch(() => {})
}

async function attachShot(page: Page, testInfo: TestInfo, name: string) {
  await testInfo.attach(name, {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  })
}

test('saving keeps a change made elsewhere to another field', async ({ page }, testInfo) => {
  await changeElsewhere(page, { notes: 'Changed elsewhere' })
  await field('Role').fill('Staff Engineer')

  await save(page, () => expect(field('Notes')).toHaveValue('Changed elsewhere', { timeout: 2000 }))
  await attachShot(page, testInfo, 'saved-other-field')

  await expect(page.getByText('Application saved', { exact: true })).toBeVisible()
  await expect(field('Role')).toHaveValue('Staff Engineer')
  await expect(field('Notes')).toHaveValue('Changed elsewhere')
  expect(await storedApplication(page)).toMatchObject({
    role: 'Staff Engineer',
    notes: 'Changed elsewhere',
  })
})

test('a save is refused when the edited field changed elsewhere', async ({ page }, testInfo) => {
  await changeElsewhere(page, { notes: 'Changed elsewhere' })
  await field('Role').fill('Staff Engineer')
  await field('Notes').fill('Typed here')

  await save(page, () =>
    expect(page.getByRole('group', { name: 'Newer value of Notes' })).toBeVisible({
      timeout: 2000,
    }),
  )
  await attachShot(page, testInfo, 'refused-save')

  await expect(page.getByRole('alert')).toContainText('not saved, changed elsewhere: notes')
  await expect(field('Role')).toHaveValue('Staff Engineer')
  await expect(field('Notes')).toHaveValue('Typed here')
  expect(await storedApplication(page)).toMatchObject({
    role: 'Engineer',
    notes: 'Changed elsewhere',
  })
})

test('after a save the form shows the saved application and saves again', async ({
  page,
}, testInfo) => {
  await changeElsewhere(page, { notes: 'Changed elsewhere' })
  await field('Role').fill('Staff Engineer')

  await save(page, () => expect(field('Notes')).toHaveValue('Changed elsewhere', { timeout: 2000 }))
  await attachShot(page, testInfo, 'first-save')
  await expect(field('Notes')).toHaveValue('Changed elsewhere')

  await field('Role').fill('Architect')
  await field('Notes').fill('Changed elsewhere, then here')
  await save(page)
  await attachShot(page, testInfo, 'second-save')

  await expect(page.getByText('Application saved', { exact: true })).toBeVisible()
  expect(await storedApplication(page)).toMatchObject({
    role: 'Architect',
    notes: 'Changed elsewhere, then here',
  })
})

test('uploading and editing an attachment never refuses a save', async ({ page }, testInfo) => {
  await field('Notes').fill('Typed before the upload')
  await detail.getByLabel('Attach a file').setInputFiles({
    name: 'letter.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('Hello'),
  })
  await detail.getByRole('button', { name: 'Edit letter.md' }).click()
  await field('Edit letter.md').fill('Hello again')
  await detail.getByRole('button', { name: 'Save letter.md' }).click()
  await expect(page.getByText('Attachment saved', { exact: true })).toBeVisible()

  await save(page)
  await attachShot(page, testInfo, 'saved-after-attachments')

  await expect(page.getByText('Application saved', { exact: true })).toBeVisible()
  await expect(detail.getByRole('link', { name: 'letter.md', exact: true })).toBeVisible()
  await expect(detail.getByRole('link', { name: 'letter (edited).md' })).toBeVisible()
  expect(await storedApplication(page)).toMatchObject({ notes: 'Typed before the upload' })
})

test('the newer value shows below the field and the next save goes through', async ({
  page,
}, testInfo) => {
  const newer = detail.getByRole('group', { name: 'Newer value of Notes' })
  await changeElsewhere(page, { notes: 'Answered in Claude Desktop' })
  await field('Notes').fill('Typed here')

  await save(page, () => expect(newer).toBeVisible({ timeout: 2000 }))
  await attachShot(page, testInfo, 'newer-value')
  await expect(newer).toContainText('Answered in Claude Desktop')
  await expect(field('Notes')).toHaveValue('Typed here')

  await save(page, () => expect(newer).toHaveCount(0, { timeout: 2000 }))
  await attachShot(page, testInfo, 'saved-again')
  await expect(page.getByText('Application saved', { exact: true })).toBeVisible()
  await expect(newer).toHaveCount(0)
  await expect(field('Notes')).toHaveValue('Typed here')
  expect(await storedApplication(page)).toMatchObject({ notes: 'Typed here' })
})

test('the rules across fields hold for the merged result', async ({ page }, testInfo) => {
  const status = detail.getByRole('combobox', { name: 'Status' })
  const dateApplied = detail.getByLabel('Date applied')
  await changeElsewhere(page, { status: 'applied' })
  await dateApplied.fill('')

  await save(page, () => expect(status).toHaveValue('applied', { timeout: 2000 }))
  await attachShot(page, testInfo, 'merged-rule')

  await expect(page.getByRole('alert')).toContainText(
    'dateApplied is required unless status is draft',
  )
  await expect(status).toHaveValue('applied')
  await expect(dateApplied).toHaveValue('')
  expect(await storedApplication(page)).toMatchObject({
    dateApplied: FIELDS.dateApplied,
    status: 'applied',
  })
})
