import { expect, test } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { TEST_USERNAME } from './credentials.ts'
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

async function addApplication(page: Page) {
  await page.getByRole('button', { name: 'Add an application' }).click()
  await page.getByRole('textbox', { name: 'Company', exact: true }).fill(company)
  await page.getByRole('textbox', { name: 'Role', exact: true }).fill('Engineer')
  await page.getByRole('button', { name: 'Add application' }).click()
}

async function addUser(page: Page, username: string) {
  await page.getByRole('button', { name: 'Admin' }).click()
  await page.getByRole('textbox', { name: 'Username' }).fill(username)
  await page.getByLabel('Password', { exact: true }).fill('typed-password')
  await page.getByRole('combobox', { name: 'Role', exact: true }).selectOption('admin')
  await page.getByRole('button', { name: 'Add user' }).click()
}

async function expectEmptyApplicationForm(page: Page) {
  await expect(page.getByRole('textbox', { name: 'Company', exact: true })).toHaveValue('')
  await expect(page.getByRole('textbox', { name: 'Role', exact: true })).toHaveValue('')
}

async function expectEmptyUserForm(page: Page) {
  await expect(page.getByRole('textbox', { name: 'Username' })).toHaveValue('')
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('')
  await expect(page.getByRole('combobox', { name: 'Role', exact: true })).toHaveValue('basic')
}

/** Lets the list load and the add go through, and fails every list request after the add. */
async function failReloadAfterAdd(page: Page, url: string, error: string) {
  let added = false
  await page.route(url, (route) => {
    if (route.request().method() === 'POST') added = true
    else if (added) return route.fulfill({ status: 500, json: { error } })
    return route.continue()
  })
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

test('a failed add keeps the typed user', async ({ page }, testInfo) => {
  await addUser(page, TEST_USERNAME)

  await page.getByRole('alert').waitFor()
  await attachShot(page, testInfo, 'failed-user')

  await expect(page.getByRole('alert')).toContainText('username taken')
  await expect(page.getByRole('textbox', { name: 'Username' })).toHaveValue(TEST_USERNAME)
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('typed-password')
  await expect(page.getByRole('combobox', { name: 'Role', exact: true })).toHaveValue('admin')
})

test('both add forms clear after a successful add', async ({ page }, testInfo) => {
  await addApplication(page)
  await expect(page.getByText('Application added', { exact: true })).toBeVisible()
  await expectEmptyApplicationForm(page)
  await attachShot(page, testInfo, 'added-application')

  // Clears the toast too, so the next shot shows only its own.
  await page.reload()
  await addUser(page, `added-${randomUUID()}`)
  await expect(page.getByText('User added', { exact: true })).toBeVisible()
  await expectEmptyUserForm(page)
  await attachShot(page, testInfo, 'added-user')
})

test('both add forms clear when only the list reload fails', async ({ page }, testInfo) => {
  await failReloadAfterAdd(page, '**/api/applications', 'application list failed')
  await addApplication(page)
  await expect(page.getByRole('alert')).toContainText('application list failed')
  await expectEmptyApplicationForm(page)
  await attachShot(page, testInfo, 'application-reload-failed')
  expect(await storedApplications(page)).toHaveLength(1)

  await page.unrouteAll()
  await page.reload()
  const username = `added-${randomUUID()}`
  await failReloadAfterAdd(page, '**/api/users', 'user list failed')
  await addUser(page, username)
  await expect(page.getByRole('alert')).toContainText('user list failed')
  await expectEmptyUserForm(page)
  await attachShot(page, testInfo, 'user-reload-failed')
  const users: { username: string }[] = await (await page.request.get('/api/users')).json()
  expect(users.filter((user) => user.username === username)).toHaveLength(1)
})
