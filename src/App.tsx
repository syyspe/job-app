import { useCallback, useEffect, useState } from 'react'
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

function useSession(onLoggedOut: () => void) {
  const [user, setUser] = useState<User | null>(null)
  const [loaded, setLoaded] = useState(false)
  const { showSuccess, showError } = useToast()

  useEffect(() => {
    async function load() {
      try {
        const currentUser = await getCurrentUser()
        setUser(currentUser)
      } finally {
        setLoaded(true)
      }
    }
    void load()
  }, [])

  const handleUnauthorized = useCallback(() => {
    setUser(null)
    showError('Your session expired — please log in again')
  }, [showError])

  async function handleLogin(username: string, password: string) {
    try {
      setUser(await login(username, password))
      showSuccess('Logged in')
    } catch {
      showError('Invalid username or password')
    }
  }

  async function handleLogout() {
    await logout()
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
