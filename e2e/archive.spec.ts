import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Application } from '../src/types.ts'
import { logIn } from './login.ts'

function newerApplication(number: number): Application {
  return {
    id: -number,
    company: `Newer ${number}`,
    role: 'Engineer',
    dateApplied: '2026-01-15',
    deadline: '',
    status: 'applied',
    link: '',
    notes: '',
    archived: false,
    createdAt: '2100-01-01 00:00:00',
    updatedAt: '2100-01-01 00:00:00',
    attachments: [],
  }
}

// The specs share one list, so parallel specs can add newer rows at any time. These fill page 1 on every load.
async function listNewerApplications(page: Page): Promise<void> {
  const newer = [1, 2, 3].map(newerApplication)
  await page.route('**/api/applications', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const response = await route.fetch()
    const applications = (await response.json()) as Application[]
    await route.fulfill({ response, json: [...newer, ...applications] })
  })
}

test('archive an application, reveal it, and unarchive it', async ({ page }) => {
  await listNewerApplications(page)
  await logIn(page)
  await page.getByRole('button', { name: 'Add an application' }).click()

  await page.getByRole('textbox', { name: 'Company' }).fill('Archivco')
  await page.getByRole('textbox', { name: 'Role' }).fill('Engineer')
  await page.getByLabel('Date applied', { exact: true }).fill('2026-01-15')
  await page.getByLabel('Deadline', { exact: true }).fill('2100-01-01')
  await page.getByRole('button', { name: 'Add application' }).click()

  await expect(page.getByRole('textbox', { name: 'Company' })).toHaveValue('')

  // Latest first, so this row stays on page 1 whatever the other specs add.
  await page.getByLabel('Sort by').selectOption({ label: 'Deadline' })
  const row = page.getByRole('button', { name: /Archivco/ })
  await expect(row).toBeVisible()
  const item = page.getByRole('listitem').filter({ has: row })

  await row.click()
  await item.getByRole('button', { name: 'Archive', exact: true }).click()
  await expect(row).not.toBeVisible()

  // The specs share one database, so match the count loosely.
  await page.getByRole('button', { name: /^Show \d+ archived$/ }).click()
  await expect(row).toBeVisible()

  await item.getByRole('button', { name: 'Unarchive' }).click()
  await expect(item.getByRole('button', { name: 'Archive', exact: true })).toBeVisible()

  // Nothing is archived any more, so the toggle stops existing.
  await expect(page.getByRole('button', { name: /^(Show \d+|Hide) archived$/ })).toHaveCount(0)
  await expect(row).toBeVisible()
})
