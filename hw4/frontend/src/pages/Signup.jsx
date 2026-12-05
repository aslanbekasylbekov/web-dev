import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useMutation } from '../hooks/useApi'
import Alert from '../components/Alert'
import Field from '../components/Field'

export default function Signup() {
  const { signup } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { run, pending, error, setError } = useMutation()
  const [form, setForm] = useState({ username: '', password: '', confirm: '' })

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const onSubmit = async (e) => {
    e.preventDefault()
    if (form.password !== form.confirm) {
      setError({ message: 'Passwords do not match', fieldErrors: { confirm: 'Passwords do not match' } })
      return
    }
    try {
      await run(() => signup(form.username.trim(), form.password))
      navigate(location.state?.from?.pathname || '/profile', { replace: true })
    } catch {
      /* shown by <Alert error> */
    }
  }

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={onSubmit}>
        <h1>Create an account</h1>
        <Alert error={error} />
        <Field
          label="Username"
          name="username"
          error={error}
          value={form.username}
          onChange={onChange}
          hint="3-30 characters: letters, digits, _ . -"
          autoComplete="username"
          required
          autoFocus
        />
        <Field
          label="Password"
          name="password"
          type="password"
          error={error}
          value={form.password}
          onChange={onChange}
          hint="At least 8 characters, a letter and a digit"
          autoComplete="new-password"
          required
        />
        <Field
          label="Repeat password"
          name="confirm"
          type="password"
          error={error}
          value={form.confirm}
          onChange={onChange}
          autoComplete="new-password"
          required
        />
        <button className="btn btn-primary btn-block" disabled={pending}>
          {pending ? 'Creating...' : 'Sign up'}
        </button>
        <p className="muted small">
          Already have an account?{' '}
          <Link to="/login" state={location.state}>
            Log in
          </Link>
        </p>
      </form>
    </div>
  )
}
