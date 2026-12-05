import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'

export default function Layout() {
  const { user, isAuthenticated, status, logout } = useAuth()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <div className="app">
      <header className="navbar">
        <div className="container navbar-inner">
          <Link to="/" className="brand">
            <img src="/favicon.svg" alt="" width="26" height="26" />
            SubTrack
          </Link>
          <nav className="nav-links">
            <NavLink to="/catalog">Catalog</NavLink>
            {isAuthenticated && <NavLink to="/subscriptions">My subscriptions</NavLink>}
            {isAuthenticated && <NavLink to="/profile">Profile</NavLink>}
          </nav>
          <div className="nav-user">
            {status === 'loading' ? null : isAuthenticated ? (
              <>
                <span className="nav-username">@{user.username}</span>
                <button type="button" className="btn btn-ghost" onClick={handleLogout}>
                  Log out
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login" className="btn btn-ghost">
                  Log in
                </NavLink>
                <NavLink to="/signup" className="btn btn-primary">
                  Sign up
                </NavLink>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="container main">
        <Outlet />
      </main>
      <footer className="footer container">SubTrack · Web Application Development, HW4</footer>
    </div>
  )
}
