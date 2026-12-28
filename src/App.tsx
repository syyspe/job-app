import { useCallback, useEffect, useRef, useState } from 'react'
import { AdminView } from './components/AdminView.tsx'
import { AdsView } from './components/AdsView.tsx'
import { ApplicationsView } from './components/ApplicationsView.tsx'
import { LoginForm } from './components/LoginForm.tsx'
import { NavBar } from './components/NavBar.tsx'
import type { View } from './components/NavBar.tsx'
import { adIdFromHash } from './lib/adLink.ts'
import { getCurrentUser, login, logout } from './lib/api.ts'
import { useToast } from './lib/toast.ts'
import type { User } from './types.ts'
import './App.css'
import './applications.css'
import './admin.css'
import './ads.css'

/** Starts the session the browser already has, if any. True once that is known. */
function useFirstLoad(startSession: (user: User | null) => void) {
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    async function load() {
      try {
        startSession(await getCurrentUser())
      } finally {
        setLoaded(true)
      }
    }
    void load()
  }, [startSession])

  return loaded
}

function useSession(onLoggedOut: () => void) {
  const [user, setUser] = useState<User | null>(null)
  // The user whose session is believed live: null once a logout starts.
  const liveUser = useRef<User | null>(null)
  const { showSuccess, showError } = useToast()

  const startSession = useCallback((next: User | null) => {
    liveUser.current = next
    setUser(next)
  }, [])
  const loaded = useFirstLoad(startSession)

  // Each login has its own user object, and a running request keeps the callback
  // it started with: a 401 from an ended session finds another user, or none.
  const handleUnauthorized = useCallback(() => {
    if (liveUser.current !== user) return
    startSession(null)
    showError('Your session expired — please log in again')
  }, [user, startSession, showError])

  async function handleLogin(username: string, password: string) {
    try {
      startSession(await login(username, password))
      showSuccess('Logged in')
    } catch {
      showError('Invalid username or password')
    }
  }

  async function handleLogout() {
    // Before the request: the server ends the session before its answer arrives.
    liveUser.current = null
    try {
      await logout()
    } catch {
      liveUser.current = user
      showError('Could not log out — please try again')
      return
    }
    setUser(null)
    onLoggedOut()
    showSuccess('Logged out')
  }

  return { user, loaded, handleUnauthorized, handleLogin, handleLogout }
}

/** The ad a summary link names, read once: the hash outlives the in-page login. */
function useLinkedAd() {
  const [focusAdId] = useState(() => adIdFromHash(window.location.hash) ?? undefined)
  const initialView: View = focusAdId === undefined ? 'applications' : 'ads'
  return { focusAdId, initialView }
}

function App() {
  const { focusAdId, initialView } = useLinkedAd()
  const [view, setView] = useState<View>(initialView)
  const { user, loaded, handleUnauthorized, handleLogin, handleLogout } = useSession(() =>
    setView('applications'),
  )

  return (
    <>
      <NavBar user={user} view={view} onViewChange={setView} onLogout={handleLogout} />
      <main>
        {loaded && !user && <LoginForm onLogin={handleLogin} />}
        {user && view === 'applications' && (
          <ApplicationsView onUnauthorized={handleUnauthorized} />
        )}
        {user && view === 'ads' && (
          <AdsView
            onUnauthorized={handleUnauthorized}
            canRunAgent={user.agentAccess}
            focusAdId={focusAdId}
          />
        )}
        {user && view === 'admin' && <AdminView onUnauthorized={handleUnauthorized} />}
      </main>
    </>
  )
}

export default App
