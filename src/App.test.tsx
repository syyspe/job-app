import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { UserEvent } from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import App from './App'
import { ToastProvider } from './components/ToastProvider'
import type { Application, User } from './types'

const sampleUser: User = { id: 1, username: 'testuser', role: 'admin', agentAccess: true }
const basicUser: User = { id: 2, username: 'basic-user', role: 'basic', agentAccess: false }

const sampleApplications: Application[] = [
  {
    id: 1,
    company: 'Acme',
    role: 'Engineer',
    dateApplied: '2026-01-15',
    deadline: '',
    status: 'applied',
    link: '',
    notes: '',
    archived: false,
    createdAt: '2026-01-15 09:00:00',
    updatedAt: '2026-01-15 09:00:00',
    attachments: [],
  },
]

type Answer = () => Response | Promise<Response>

const unauthorized = () =>
  new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 })

/** `overrides` answers a path in place of the usual response. */
function stubFetch(
  meStatus: number,
  me: User = sampleUser,
  overrides: Record<string, Answer> = {},
) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (overrides[url]) return overrides[url]()
      if (url.endsWith('/api/me')) {
        return meStatus === 200
          ? new Response(JSON.stringify(me), { status: 200 })
          : unauthorized()
      }
      if (url.endsWith('/api/users')) {
        return new Response(JSON.stringify([me]), { status: 200 })
      }
      if (url.endsWith('/api/login')) {
        return unauthorized()
      }
      if (url.endsWith('/api/config')) {
        return new Response(JSON.stringify({ pageSize: 7 }), { status: 200 })
      }
      if (url.endsWith('/api/applications')) {
        return new Response(JSON.stringify(sampleApplications), { status: 200 })
      }
      if (url.endsWith('/api/ads')) {
        return new Response(JSON.stringify([]), { status: 200 })
      }
      return new Response(null, { status: 404 })
    }),
  )
}

function renderApp() {
  render(
    <ToastProvider>
      <App />
    </ToastProvider>,
  )
}

/** A response that arrives when the test resolves it. */
function heldResponse() {
  let resolve!: (response: Response) => void
  const promise = new Promise<Response>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

async function submitLogin(user: UserEvent, password: string) {
  await user.type(
    await screen.findByRole('textbox', { name: 'Username' }),
    'testuser',
  )
  await user.type(screen.getByLabelText('Password'), password)
  await user.click(screen.getByRole('button', { name: 'Log in' }))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

test('renders the login form when /api/me is 401', async () => {
  stubFetch(401)
  renderApp()
  expect(
    await screen.findByRole('button', { name: 'Log in' }),
  ).toBeVisible()
})

test('renders the applications when /api/me succeeds', async () => {
  stubFetch(200)
  renderApp()
  expect(
    await screen.findByRole('button', { name: /Acme/ }),
  ).toBeVisible()
})

test('a failed login shows an error toast', async () => {
  const user = userEvent.setup()
  stubFetch(401)
  renderApp()

  await submitLogin(user, 'wrong')

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Invalid username or password',
  )
})

test('an admin can switch to the admin view and back', async () => {
  const user = userEvent.setup()
  stubFetch(200)
  renderApp()

  await user.click(await screen.findByRole('button', { name: 'Admin' }))
  expect(await screen.findByRole('heading', { name: 'Add a user' })).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Applications' }))
  expect(
    await screen.findByRole('heading', { name: 'Add an application' }),
  ).toBeVisible()
})

test('a user can switch to the ad inbox and back', async () => {
  const user = userEvent.setup()
  stubFetch(200, basicUser)
  renderApp()

  await user.click(await screen.findByRole('button', { name: 'Ad inbox' }))
  expect(await screen.findByRole('heading', { name: 'Ad inbox' })).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Applications' }))
  expect(
    await screen.findByRole('heading', { name: 'Add an application' }),
  ).toBeVisible()
})

test('a summary link to an ad opens the ad inbox', async () => {
  window.location.hash = '#ad-7'
  try {
    stubFetch(200, basicUser)
    renderApp()

    expect(await screen.findByRole('heading', { name: 'Ad inbox' })).toBeVisible()
  } finally {
    window.location.hash = ''
  }
})

test('a basic user gets the applications view and no admin control', async () => {
  stubFetch(200, basicUser)
  renderApp()

  expect(await screen.findByRole('button', { name: /Acme/ })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Admin' })).not.toBeInTheDocument()
})

test('an expired session shows the message and the login form', async () => {
  stubFetch(200, sampleUser, { '/api/applications': unauthorized })
  renderApp()

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Your session expired — please log in again',
  )
  expect(screen.getByRole('button', { name: 'Log in' })).toBeVisible()
})

test('a 401 after logging out shows no expired message', async () => {
  const user = userEvent.setup()
  const list = heldResponse()
  stubFetch(200, sampleUser, { '/api/applications': () => list.promise })
  renderApp()

  await user.click(await screen.findByRole('button', { name: 'Log out' }))
  await screen.findByText('Logged out')
  await act(async () => list.resolve(unauthorized()))

  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('a 401 from before a logout keeps the next login', async () => {
  const user = userEvent.setup()
  const firstList = heldResponse()
  const listAnswers = vi
    .fn<Answer>(() => new Response(JSON.stringify(sampleApplications), { status: 200 }))
    .mockReturnValueOnce(firstList.promise)
  stubFetch(200, sampleUser, {
    '/api/applications': listAnswers,
    '/api/login': () => new Response(JSON.stringify(sampleUser), { status: 200 }),
  })
  renderApp()

  await user.click(await screen.findByRole('button', { name: 'Log out' }))
  await submitLogin(user, 'right')
  await screen.findByRole('button', { name: /Acme/ })
  await act(async () => firstList.resolve(unauthorized()))

  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Log out' })).toBeVisible()
})

test('a session that expires after a failed logout still shows the message', async () => {
  const user = userEvent.setup()
  stubFetch(200, basicUser, {
    '/api/logout': () => Promise.reject(new TypeError('Failed to fetch')),
    '/api/ads': unauthorized,
  })
  renderApp()

  await user.click(await screen.findByRole('button', { name: 'Log out' }))
  expect(await screen.findByText('Could not log out — please try again')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Ad inbox' }))

  expect(
    await screen.findByText('Your session expired — please log in again'),
  ).toBeVisible()
  expect(screen.getByRole('button', { name: 'Log in' })).toBeVisible()
})
