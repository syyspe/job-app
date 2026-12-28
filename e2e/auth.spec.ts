import { expect, test } from '@playwright/test'
import type { Page, Route, TestInfo } from '@playwright/test'
import { TEST_PASSWORD, TEST_USERNAME } from './credentials.ts'
import { logIn, submitLogin } from './login.ts'

const EXPIRED_MESSAGE = 'Your session expired — please log in again'

async function attachShot(page: Page, testInfo: TestInfo, name: string) {
  await testInfo.attach(name, {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  })
}

/** Leaves the application list's requests unanswered until the test answers them. */
async function holdListRequests(page: Page) {
  const held: Route[] = []
  let holding = true
  await page.route('**/api/applications', async (route) => {
    if (holding) held.push(route)
    else await route.fallback()
  })
  return {
    waitUntilHeld: () => expect.poll(() => held.length).toBeGreaterThan(0),
    stopHolding: () => {
      holding = false
    },
    // Not sent on to the server: after a new login the browser could send the
    // new cookie with them, and get a 200.
    answerWith401: () =>
      Promise.all(
        held.map((route) => route.fulfill({ status: 401, json: { error: 'unauthorized' } })),
      ),
  }
}

test('the login form appears when logged out', async ({ page }) => {
  await page.goto('/')
  await expect(
    page.getByRole('button', { name: 'Log in' }),
  ).toBeVisible()
})

test('a reload keeps the session', async ({ page }) => {
  await logIn(page)
  await expect(page.getByText('Logged in')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
})

test('logging out brings the form back', async ({ page }) => {
  await logIn(page)
  await page.getByRole('button', { name: 'Log out' }).click()
  // Exact: a toast's button, "Dismiss: … please log in again", matches too.
  await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible()
})

test('a request still running at logout shows no expired message', async ({ page }, testInfo) => {
  const list = await holdListRequests(page)
  await page.route('**/api/logout', async (route) => {
    await list.answerWith401()
    await route.fallback()
  })
  await logIn(page)
  await list.waitUntilHeld()

  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByText('Logged out')).toBeVisible()
  await attachShot(page, testInfo, 'after-logout')

  await expect(page.getByText(EXPIRED_MESSAGE)).toHaveCount(0)
})

test('a 401 from before a logout keeps the next login', async ({ page }, testInfo) => {
  const list = await holdListRequests(page)
  await logIn(page)
  await list.waitUntilHeld()
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByText('Logged out')).toBeVisible()
  list.stopHolding()
  await submitLogin(page, TEST_USERNAME, TEST_PASSWORD)

  const late401 = page.waitForResponse(
    (response) => response.url().endsWith('/api/applications') && response.status() === 401,
  )
  await list.answerWith401()
  await late401
  await attachShot(page, testInfo, 'after-late-401')

  await expect(page.getByRole('button', { name: 'Ad inbox' })).toBeVisible()
  await page.getByRole('button', { name: 'Ad inbox' }).click()
  await expect(page.getByRole('heading', { name: 'Ad inbox' })).toBeVisible()
  await expect(page.getByText(EXPIRED_MESSAGE)).toHaveCount(0)
})

test('an expired session shows the message and the login form', async ({ page }, testInfo) => {
  await logIn(page)
  await page.context().clearCookies()

  await page.getByRole('button', { name: 'Ad inbox' }).click()
  await expect(page.getByText(EXPIRED_MESSAGE).first()).toBeVisible()
  await attachShot(page, testInfo, 'expired-session')

  await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible()
})

test("a logout that can't reach the server says so", async ({ page }, testInfo) => {
  await page.route('**/api/logout', (route) => route.abort())
  await logIn(page)

  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByText('Could not log out — please try again')).toBeVisible()
  await attachShot(page, testInfo, 'failed-logout')

  // Exact: the toast's button, "Dismiss: Could not log out …", matches too.
  await expect(page.getByRole('button', { name: 'Log out', exact: true })).toBeVisible()
})
