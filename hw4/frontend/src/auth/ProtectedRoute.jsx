import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext'
import Spinner from '../components/Spinner'

/** Wraps routes that need a logged-in user. Not logged in -> /login, then back here after login. */
export function ProtectedRoute() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <Spinner label="Checking your session..." />
  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  return <Outlet />
}

/** Login and signup pages: a logged-in user is sent to the app instead. */
export function GuestRoute() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <Spinner label="Checking your session..." />
  if (status === 'authenticated') {
    return <Navigate to={location.state?.from?.pathname || '/subscriptions'} replace />
  }
  return <Outlet />
}
