import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, tokenStore } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useMutation } from '../hooks/useApi'
import Alert from '../components/Alert'
import Field from '../components/Field'
import Spinner from '../components/Spinner'
import { CURRENCIES, formatDate, money } from '../format'

function AccountCard({ user }) {
  return (
    <section className="card">
      <h2>Account</h2>
      <dl className="details">
        <dt>Username</dt>
        <dd>@{user.username}</dd>
        <dt>User ID</dt>
        <dd>{user.id}</dd>
        <dt>Full name</dt>
        <dd>{user.profile.full_name || '—'}</dd>
        <dt>Member since</dt>
        <dd>{formatDate(user.created_at)}</dd>
        <dt>Subscriptions</dt>
        <dd>
          {user.subscriptions_count} ({user.active_subscriptions_count} active)
        </dd>
        <dt>Payments recorded</dt>
        <dd>{user.payments_count}</dd>
        <dt>Monthly budget</dt>
        <dd>
          {user.profile.monthly_budget ? money(user.profile.monthly_budget, user.profile.default_currency) : 'not set'}
        </dd>
      </dl>
      {user.profile.bio && <p className="bio">“{user.profile.bio}”</p>}
    </section>
  )
}

function UsernameForm({ user, onSaved }) {
  const [username, setUsername] = useState(user.username)
  const [success, setSuccess] = useState(null)
  const { run, pending, error } = useMutation()

  useEffect(() => setUsername(user.username), [user.username])

  const onSubmit = async (e) => {
    e.preventDefault()
    setSuccess(null)
    try {
      const me = await run(() => api('/users/me', { method: 'PATCH', body: { username: username.trim() } }))
      onSaved(me)
      setSuccess(`Username changed to @${me.username}`)
    } catch {
      /* shown below */
    }
  }

  return (
    <form className="card" onSubmit={onSubmit}>
      <h2>Change username</h2>
      <Alert error={error} />
      <Alert success={success} />
      <Field
        label="New username"
        name="username"
        error={error}
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        hint="3-30 characters: letters, digits, _ . -"
        required
      />
      <button className="btn btn-primary" disabled={pending || username.trim() === user.username}>
        {pending ? 'Saving...' : 'Save username'}
      </button>
    </form>
  )
}

function PasswordForm() {
  const empty = { current_password: '', new_password: '', confirm: '' }
  const [form, setForm] = useState(empty)
  const [success, setSuccess] = useState(null)
  const { run, pending, error, setError } = useMutation()

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const onSubmit = async (e) => {
    e.preventDefault()
    setSuccess(null)
    if (form.new_password !== form.confirm) {
      setError({ message: 'New passwords do not match', fieldErrors: { confirm: 'Does not match the new password' } })
      return
    }
    try {
      const tokens = await run(() =>
        api('/users/me/password', {
          method: 'POST',
          body: { current_password: form.current_password, new_password: form.new_password },
        }),
      )
      // All old tokens are revoked by the server; keep working with the new pair.
      tokenStore.set(tokens)
      setForm(empty)
      setSuccess('Password changed. Other devices have been logged out.')
    } catch {
      /* shown below */
    }
  }

  return (
    <form className="card" onSubmit={onSubmit}>
      <h2>Change password</h2>
      <Alert error={error} />
      <Alert success={success} />
      <Field
        label="Current password"
        name="current_password"
        type="password"
        error={error}
        value={form.current_password}
        onChange={onChange}
        autoComplete="current-password"
        required
      />
      <Field
        label="New password"
        name="new_password"
        type="password"
        error={error}
        value={form.new_password}
        onChange={onChange}
        hint="At least 8 characters, a letter and a digit"
        autoComplete="new-password"
        required
      />
      <Field
        label="Repeat new password"
        name="confirm"
        type="password"
        error={error}
        value={form.confirm}
        onChange={onChange}
        autoComplete="new-password"
        required
      />
      <button className="btn btn-primary" disabled={pending}>
        {pending ? 'Saving...' : 'Change password'}
      </button>
    </form>
  )
}

function ProfileForm({ profile, onSaved }) {
  const toForm = (p) => ({
    full_name: p.full_name || '',
    bio: p.bio || '',
    default_currency: p.default_currency,
    monthly_budget: p.monthly_budget ?? '',
  })
  const [form, setForm] = useState(toForm(profile))
  const [success, setSuccess] = useState(null)
  const { run, pending, error } = useMutation()

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const onSubmit = async (e) => {
    e.preventDefault()
    setSuccess(null)
    try {
      const saved = await run(() =>
        api('/users/me/profile', {
          method: 'PUT',
          body: {
            full_name: form.full_name || null,
            bio: form.bio || null,
            default_currency: form.default_currency,
            monthly_budget: form.monthly_budget === '' ? null : Number(form.monthly_budget),
          },
        }),
      )
      setForm(toForm(saved))
      onSaved(saved)
      setSuccess('Profile saved')
    } catch {
      /* shown below */
    }
  }

  return (
    <form className="card" onSubmit={onSubmit}>
      <h2>Profile</h2>
      <Alert error={error} />
      <Alert success={success} />
      <Field
        label="Full name"
        name="full_name"
        error={error}
        value={form.full_name}
        onChange={onChange}
        maxLength={100}
      />
      <Field label="About me" name="bio" error={error}>
        <textarea name="bio" rows={3} value={form.bio} onChange={onChange} maxLength={500} />
      </Field>
      <div className="form-row">
        <Field label="Default currency" name="default_currency" error={error}>
          <select name="default_currency" value={form.default_currency} onChange={onChange}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field
          label="Monthly budget"
          name="monthly_budget"
          type="number"
          min="0.01"
          step="0.01"
          error={error}
          value={form.monthly_budget}
          onChange={onChange}
          hint="In the default currency, optional"
        />
      </div>
      <button className="btn btn-primary" disabled={pending}>
        {pending ? 'Saving...' : 'Save profile'}
      </button>
    </form>
  )
}

function DangerZone() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const { run, pending, error } = useMutation()

  const onDelete = async () => {
    if (!window.confirm('Delete your account with all subscriptions and payments? This cannot be undone.')) return
    try {
      await run(() => api('/users/me', { method: 'DELETE' }))
      logout()
      navigate('/')
    } catch {
      /* shown below */
    }
  }

  return (
    <section className="card danger-zone">
      <h2>Delete account</h2>
      <Alert error={error} />
      <p className="muted">Removes your profile, subscriptions and payment history.</p>
      <button type="button" className="btn btn-danger" onClick={onDelete} disabled={pending}>
        {pending ? 'Deleting...' : 'Delete my account'}
      </button>
    </section>
  )
}

export default function Profile() {
  const { user, setUser, refreshUser } = useAuth()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Fresh data (counters) every time the page opens.
  useEffect(() => {
    refreshUser()
      .catch(setError)
      .finally(() => setLoading(false))
  }, [refreshUser])

  if (!user) return <Spinner />

  return (
    <>
      <h1>Profile</h1>
      {loading && <Spinner inline label="Refreshing..." />}
      <Alert error={error} />
      <div className="grid grid-2">
        <div className="stack">
          <AccountCard user={user} />
          <UsernameForm user={user} onSaved={setUser} />
        </div>
        <div className="stack">
          <ProfileForm profile={user.profile} onSaved={(profile) => setUser({ ...user, profile })} />
          <PasswordForm />
          <DangerZone />
        </div>
      </div>
    </>
  )
}
