import { expect, test } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { logIn } from './login.ts'

let company: string

test.beforeEach(async ({ page }) => {
  company = `Added ${randomUUID()}`
  await logIn(page)
})

test.afterEach(async ({ page }) => {
  for (const { id } of await storedApplications(page)) {
    await page.request.delete(`/api/applications/${id}`)
  }
})

/** The applications this test added. `page.route` doesn't catch this request. */
async function storedApplications(page: Page) {
  const response = await page.request.get('/api/applications')
  const applications: { id: number; company: string }[] = await response.json()
  return applications.filter((application) => application.company === company)
}

async function attachShot(page: Page, testInfo: TestInfo, name: string) {
  await testInfo.attach(name, {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  })
}

test('a failed add keeps the typed application', async ({ page }, testInfo) => {
  await page.route('**/api/applications', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 500, json: { error: 'internal server error' } })
      : route.continue(),
  )
  const notes = 'Met the team lead at a meetup, who asked for a portfolio.\n'.repeat(20)
  const textbox = (name: string) => page.getByRole('textbox', { name, exact: true })
  const dateApplied = page.getByLabel('Date applied', { exact: true })
  const deadline = page.getByLabel('Deadline', { exact: true })
  const status = page.getByRole('combobox', { name: 'Status', exact: true })

  await page.getByRole('button', { name: 'Add an application' }).click()
  await textbox('Company').fill(company)
  await textbox('Role').fill('Engineer')
  await dateApplied.fill('2026-01-15')
  await deadline.fill('2026-02-01')
  await status.selectOption('interview')
  await textbox('Link').fill('https://acme.example/jobs/1')
  await textbox('Notes').fill(notes)
  await page.getByRole('button', { name: 'Add application' }).click()

  await page.getByRole('alert').waitFor()
  await attachShot(page, testInfo, 'failed-application')

  await expect(page.getByRole('alert')).toContainText('internal server error')
  await expect(textbox('Company')).toHaveValue(company)
  await expect(textbox('Role')).toHaveValue('Engineer')
  await expect(dateApplied).toHaveValue('2026-01-15')
  await expect(deadline).toHaveValue('2026-02-01')
  await expect(status).toHaveValue('interview')
  await expect(textbox('Link')).toHaveValue('https://acme.example/jobs/1')
  await expect(textbox('Notes')).toHaveValue(notes)
})
