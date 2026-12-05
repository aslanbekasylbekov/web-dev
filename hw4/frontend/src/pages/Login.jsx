import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useMutation } from '../hooks/useApi'
import Alert from '../components/Alert'
import Field from '../components/Field'

export default function Login() {
  const { login, notice, clearNotice } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { run, pending, error } = useMutation()
  const [form, setForm] = useState({ username: '', password: '' })

  const from = location.state?.from?.pathname || '/subscriptions'
  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const onSubmit = async (e) => {
    e.preventDefault()
    try {
      await run(() => login(form.username.trim(), form.password))
      navigate(from, { replace: true })
    } catch {
      /* shown by <Alert error> */
    }
  }

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={onSubmit}>
        <h1>Log in</h1>
        {location.state?.from && !notice && <Alert error="Please log in to open this page." />}
        <Alert error={notice} onClose={clearNotice} />
        <Alert error={error} />
        <Field
          label="Username"
          name="username"
          value={form.username}
          onChange={onChange}
          autoComplete="username"
          required
          autoFocus
        />
        <Field
          label="Password"
          name="password"
          type="password"
          value={form.password}
          onChange={onChange}
          autoComplete="current-password"
          required
        />
        <button className="btn btn-primary btn-block" disabled={pending}>
          {pending ? 'Logging in...' : 'Log in'}
        </button>
        <p className="muted small">
          No account?{' '}
          <Link to="/signup" state={location.state}>
            Sign up
          </Link>
        </p>
        <p className="muted small demo-hint">
          Demo account: <code>aslan</code> / <code>password123</code>
        </p>
      </form>
    </div>
  )
}
