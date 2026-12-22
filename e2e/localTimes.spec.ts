import { expect, test } from '@playwright/test'
import type { Locator, Page, TestInfo } from '@playwright/test'
import { logIn } from './login.ts'

test.use({ timezoneId: 'Europe/Helsinki' })

interface Row {
  id: number
}

function uniqueKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

async function createRow(page: Page, path: string, data: Record<string, unknown>): Promise<Row> {
  const response = await page.request.post(path, { data })
  expect(response.status()).toBe(201)
  return (await response.json()) as Row
}

// The server sets its times itself, so the browser's list is answered with the real row and fixed times.
async function rowWith(page: Page, path: string, changes: Row & Record<string, unknown>): Promise<Row> {
  const response = await page.request.get(path)
  const rows = (await response.json()) as Row[]
  return { ...rows.find((row) => row.id === changes.id), ...changes }
}

async function attachScreenshot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await testInfo.attach(name, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })
}

async function createApplication(page: Page, company: string): Promise<Row> {
  return createRow(page, '/api/applications', {
    company,
    role: 'Engineer',
    dateApplied: '2026-01-15',
    deadline: '2026-03-01',
    status: 'applied',
  })
}

async function openApplication(page: Page, company: string): Promise<Locator> {
  const row = page.getByRole('button', { name: new RegExp(company) })
  await row.click()
  const detail = page.getByRole('listitem').filter({ has: row })
  await expect(detail.getByText(/^Created /)).toBeVisible()
  return detail
}

async function openInbox(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Ad inbox' }).click()
  await expect(page.getByRole('heading', { name: 'Ad inbox' })).toBeVisible()
}

test('an application shows its times in local time', async ({ page }, testInfo) => {
  await logIn(page)
  const key = uniqueKey()
  const winter = await createApplication(page, `Winter ${key}`)
  const summer = await createApplication(page, `Summer ${key}`)
  const applications = [
    await rowWith(page, '/api/applications', { id: winter.id, createdAt: '2026-01-15 09:00:00', updatedAt: '2026-01-16 22:30:00' }),
    await rowWith(page, '/api/applications', { id: summer.id, createdAt: '2026-07-15 09:00:00', updatedAt: '2026-07-15 21:30:00' }),
  ]
  await page.route('**/api/applications', (route) => route.fulfill({ json: applications }))
  await page.reload()

  const winterDetail = await openApplication(page, `Winter ${key}`)
  await attachScreenshot(page, testInfo, 'application-winter')
  await expect(winterDetail.getByText('due 1 Mar 2026')).toBeVisible()
  await expect(winterDetail.getByLabel('Date applied', { exact: true })).toHaveValue('2026-01-15')
  await expect(winterDetail.getByText('Created 15 Jan 2026, 11:00')).toBeVisible()
  await expect(winterDetail.getByText('Updated 17 Jan 2026, 00:30')).toBeVisible()

  const summerDetail = await openApplication(page, `Summer ${key}`)
  await attachScreenshot(page, testInfo, 'application-summer')
  await expect(summerDetail.getByText('Created 15 Jul 2026, 12:00')).toBeVisible()
  await expect(summerDetail.getByText('Updated 16 Jul 2026, 00:30')).toBeVisible()
})

test('an untitled ad shows the local day it was first seen', async ({ page }, testInfo) => {
  await logIn(page)
  const key = uniqueKey()
  const { id } = await createRow(page, '/api/ads', {
    source: 'e2e',
    sourceMode: 'automatic',
    externalId: key,
    url: `https://jobs.example.com/ad/${key}`,
    title: `Untitled Lead ${key}`,
    company: `Company ${key}`,
  })
  const moved = await page.request.post(`/api/ads/${id}/transition`, { data: { to: 'failed', error: 'fetch_failed' } })
  expect(moved.status()).toBe(200)
  const ad = await rowWith(page, '/api/ads', { id, title: '', firstSeenAt: '2026-11-21 22:30:00' })
  await page.route('**/api/ads', (route) => route.fulfill({ json: [ad] }))

  await openInbox(page)
  await page
    .getByRole('group', { name: 'Filter ads by state' })
    .getByRole('button', { name: /^Failed \d+$/ })
    .click()
  await expect(page.getByText('Failed with fetch_failed')).toBeVisible()
  await attachScreenshot(page, testInfo, 'ad-inbox')
  await expect(page.getByText(/ad · 22 Nov 2026$/)).toBeVisible()
})

test('an agent run keeps its local start time', async ({ page }, testInfo) => {
  await logIn(page)
  const run = {
    id: 1,
    kind: 'collect',
    adId: null,
    startedAt: '2026-11-26T08:00:00.000Z',
    finishedAt: '2026-11-26T08:01:00.000Z',
    exitCode: 0,
    output: 'collect: 0 new ads',
  }
  await page.route('**/api/agent/runs', (route) => route.fulfill({ json: { current: null, recent: [run] } }))

  await openInbox(page)
  const panel = page.getByRole('region', { name: 'Runs' })
  await expect(panel.getByText('Mail check')).toBeVisible()
  await attachScreenshot(page, testInfo, 'run-panel')
  await expect(panel.getByText('26 Nov 2026, 10:00')).toBeVisible()
})
