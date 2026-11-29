import { useEffect, useState, type ReactNode } from 'react'
import { Auth0Provider, useAuth0 } from '@auth0/auth0-react'
import { LoaderCircle, LogOut } from 'lucide-react'
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router'
import { ApiError, apiFetch, setTokenSource } from './api/client'
import Dashboard from './screens/Dashboard'
import Review from './screens/Review'
import RubricSetup from './screens/RubricSetup'

// redirect_uri is the site root, so the page to come back to travels in appState.
const returnHere = () => ({ appState: { returnTo: window.location.pathname } })

export default function App() {
  const navigate = useNavigate()
  return (
    <Auth0Provider
      domain={import.meta.env.VITE_AUTH0_DOMAIN}
      clientId={import.meta.env.VITE_AUTH0_CLIENT_ID}
      authorizationParams={{
        redirect_uri: window.location.origin,
        audience: import.meta.env.VITE_AUTH0_AUDIENCE,
      }}
      // In-memory tokens are lost on reload where the browser blocks Auth0's third-party cookie.
      cacheLocation="localstorage"
      onRedirectCallback={(appState) => navigate(appState?.returnTo ?? '/', { replace: true })}
    >
      <SignInGate />
    </Auth0Provider>
  )
}

function SignInGate() {
  const { isLoading, isAuthenticated, error, loginWithRedirect } = useAuth0()

  if (isLoading) return <Screen><Waiting text="Loading..." /></Screen>
  if (!isAuthenticated) {
    return (
      <Screen>
        <div className="card sign-in">
          <h2>Sign in</h2>
          <p className="muted">Review AI-suggested scores for Canvas submissions, then publish the grades you approve.</p>
          {error && <p role="alert" className="notice error">{error.message}</p>}
          {/* Auth0 keeps its session after an Action refuses a login; prompt=login asks for an account again. */}
          <button onClick={() => loginWithRedirect({ ...returnHere(), authorizationParams: error ? { prompt: 'login' } : undefined })}>
            {error ? 'Log in with another account' : 'Log in'}
          </button>
        </div>
      </Screen>
    )
  }
  return <GraderGate />
}

function GraderGate() {
  const { user, getAccessTokenSilently, loginWithRedirect, logout } = useAuth0()
  const [me, setMe] = useState<'checking' | 'ok' | Error>('checking')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    setTokenSource(getAccessTokenSilently)
    apiFetch('/api/me')
      .then(() => setMe('ok'))
      .catch((e: Error) => setMe(e))
  }, [getAccessTokenSilently, attempt])

  const logoutButton = (
    <button className="secondary small" onClick={() => logout({ logoutParams: { returnTo: window.location.origin } })}>
      <LogOut size={15} aria-hidden="true" />
      Log out
    </button>
  )

  if (me === 'checking') return <Screen><Waiting text="Checking your access..." /></Screen>
  if (me !== 'ok') {
    return (
      <Screen>
        <div className="card sign-in">
          <p role="alert">{me.message}</p>
          {me instanceof ApiError && me.status === 401 ? (
            <button onClick={() => loginWithRedirect(returnHere())}>Sign in again</button>
          ) : (
            logoutButton
          )}
          {me instanceof ApiError && me.body.retryable && (
            <button
              className="secondary"
              onClick={() => {
                setMe('checking')
                setAttempt((n) => n + 1)
              }}
            >
              Try again
            </button>
          )}
        </div>
      </Screen>
    )
  }
  return (
    <Screen
      account={
        <>
          <span>{user?.email ?? user?.name}</span>
          {logoutButton}
        </>
      }
    >
      <Routes>
        <Route path="/" element={<RubricSetup />} />
        <Route path="/batches/:batchId" element={<Dashboard />} />
        <Route path="/results/:resultId" element={<Review />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Screen>
  )
}

function Screen({ children, account }: { children: ReactNode; account?: ReactNode }) {
  return (
    <>
      <header className="topbar">
        <h1 className="brand">
          <Link to="/">Canvas Autograder</Link>
        </h1>
        {account && <div className="account">{account}</div>}
      </header>
      <main className="page">{children}</main>
    </>
  )
}

function Waiting({ text }: { text: string }) {
  return (
    <p className="center" role="status">
      <LoaderCircle size={18} className="spin" aria-hidden="true" />
      {text}
    </p>
  )
}
