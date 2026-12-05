import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useApi, useMutation } from '../hooks/useApi'
import Alert from '../components/Alert'
import Spinner from '../components/Spinner'
import SubscriptionForm from '../components/SubscriptionForm'
import TagChip from '../components/TagChip'
import { cycleLabel, formatDate, money, moneyMap } from '../format'

function StatsCards({ stats, profile }) {
  const budget = profile?.monthly_budget
  const currency = profile?.default_currency
  const spent = stats.monthly_spend[currency] || 0
  const percent = budget ? Math.round((spent / budget) * 100) : null

  return (
    <div className="grid grid-4 stats">
      <div className="card stat">
        <span className="stat-label">Active</span>
        <span className="stat-value">{stats.active}</span>
        <span className="muted small">of {stats.total} subscriptions</span>
      </div>
      <div className="card stat">
        <span className="stat-label">Per month</span>
        <span className="stat-value stat-money">{moneyMap(stats.monthly_spend)}</span>
        <span className="muted small">per year {moneyMap(stats.yearly_spend)}</span>
      </div>
      <div className="card stat">
        <span className="stat-label">Budget ({currency})</span>
        {budget ? (
          <>
            <span className={`stat-value ${percent > 100 ? 'text-danger' : ''}`}>{percent}%</span>
            <div className="progress">
              <div
                className={`progress-bar ${percent > 100 ? 'over' : ''}`}
                style={{ width: `${Math.min(percent, 100)}%` }}
              />
            </div>
            <span className="muted small">
              {money(spent, currency)} of {money(budget, currency)}
            </span>
          </>
        ) : (
          <span className="muted small">
            Not set. <Link to="/profile">Set a budget</Link>
          </span>
        )}
      </div>
      <div className="card stat">
        <span className="stat-label">Next charge</span>
        {stats.next_payment ? (
          <>
            <span className="stat-value stat-money">
              {money(stats.next_payment.price, stats.next_payment.currency)}
            </span>
            <span className="muted small">
              {stats.next_payment.name}, {formatDate(stats.next_payment.date)}
            </span>
          </>
        ) : (
          <span className="muted small">Nothing active</span>
        )}
      </div>
    </div>
  )
}

function Upcoming({ data }) {
  return (
    <section className="card">
      <h2>Next 30 days</h2>
      {data.items.length === 0 ? (
        <p className="muted">No charges in the next 30 days.</p>
      ) : (
        <>
          <ul className="upcoming">
            {data.items.map((item) => (
              <li key={item.id}>
                <Link to={`/subscriptions/${item.id}`}>{item.name}</Link>
                <span className="muted small">
                  {item.days_left === 0 ? 'today' : `in ${item.days_left} d`} · {formatDate(item.next_payment_date)}
                </span>
                <strong>{money(item.price, item.currency)}</strong>
              </li>
            ))}
          </ul>
          <p className="small">
            Total due: <strong>{moneyMap(data.total_due)}</strong>
          </p>
        </>
      )}
    </section>
  )
}

export default function Subscriptions() {
  const { user } = useAuth()
  const subs = useApi('/subscriptions?limit=100&sort=name')
  const stats = useApi('/subscriptions/stats')
  const upcoming = useApi('/subscriptions/upcoming?days=30')
  const categories = useApi('/categories?limit=100', { auth: false })
  const tags = useApi('/tags?limit=100', { auth: false })

  const { run, pending, error, setError } = useMutation()
  const [editing, setEditing] = useState(null) // null | 'new' | subscription
  const [filter, setFilter] = useState('active')
  const [success, setSuccess] = useState(null)

  const reloadAll = () => {
    subs.reload()
    stats.reload()
    upcoming.reload()
  }

  const save = async (body) => {
    setSuccess(null)
    try {
      const saved = await run(() =>
        editing === 'new'
          ? api('/subscriptions', { method: 'POST', body })
          : api(`/subscriptions/${editing.id}`, { method: 'PUT', body }),
      )
      setSuccess(editing === 'new' ? `“${saved.name}” added` : `“${saved.name}” saved`)
      setEditing(null)
      reloadAll()
    } catch {
      /* shown in the form */
    }
  }

  const quickAction = async (fn, message) => {
    setSuccess(null)
    try {
      await run(fn)
      setSuccess(message)
      reloadAll()
    } catch {
      /* shown above the list */
    }
  }

  const toggleActive = (sub) =>
    quickAction(
      () => api(`/subscriptions/${sub.id}`, { method: 'PATCH', body: { active: !sub.active } }),
      sub.active ? `“${sub.name}” cancelled` : `“${sub.name}” resumed`,
    )

  const remove = (sub) => {
    if (!window.confirm(`Delete “${sub.name}” and its ${sub.payments_count} payment(s)?`)) return
    quickAction(() => api(`/subscriptions/${sub.id}`, { method: 'DELETE' }), `“${sub.name}” deleted`)
  }

  const startEdit = (value) => {
    setError(null)
    setEditing(value)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const items = subs.data?.items.filter((s) => filter === 'all' || s.active === (filter === 'active')) || []
  const loadError = subs.error || stats.error || upcoming.error || categories.error || tags.error

  return (
    <>
      <div className="page-head">
        <h1>My subscriptions</h1>
        {!editing && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => startEdit('new')}
            disabled={!categories.data || !tags.data}
          >
            + New subscription
          </button>
        )}
      </div>

      <Alert error={loadError} />
      <Alert success={success} onClose={() => setSuccess(null)} />
      {!editing && <Alert error={error} onClose={() => setError(null)} />}

      {editing && categories.data && tags.data && (
        <SubscriptionForm
          key={editing === 'new' ? 'new' : editing.id}
          subscription={editing === 'new' ? null : editing}
          categories={categories.data.items}
          tags={tags.data.items}
          defaultCurrency={user.profile.default_currency}
          onSubmit={save}
          onCancel={() => setEditing(null)}
          pending={pending}
          error={error}
        />
      )}

      {stats.loading && !stats.data ? (
        <Spinner label="Loading statistics..." />
      ) : (
        stats.data && <StatsCards stats={stats.data} profile={user.profile} />
      )}

      <div className="layout-main-side">
        <section className="card">
          <div className="section-head">
            <div className="segmented" role="tablist">
              {['active', 'cancelled', 'all'].map((f) => (
                <button key={f} type="button" className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>
                  {f[0].toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
            {subs.loading && subs.data && <Spinner inline label="Updating..." />}
          </div>

          {subs.loading && !subs.data && <Spinner label="Loading subscriptions..." />}
          {subs.data && items.length === 0 && (
            <div className="empty-state">
              <p className="muted">No {filter === 'all' ? '' : filter} subscriptions yet.</p>
            </div>
          )}

          {items.length > 0 && (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Service</th>
                    <th>Price</th>
                    <th>Next charge</th>
                    <th>Paid so far</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map((sub) => (
                    <tr key={sub.id} className={sub.active ? '' : 'row-muted'}>
                      <td>
                        <Link to={`/subscriptions/${sub.id}`} className="sub-name">
                          {sub.name}
                        </Link>
                        <div className="muted small">{sub.category_name}</div>
                        <div className="tag-list tag-list-small">
                          {sub.tags.map((tag) => (
                            <TagChip key={tag.id} tag={tag} />
                          ))}
                        </div>
                      </td>
                      <td>
                        {money(sub.price, sub.currency)}{' '}
                        <span className="muted small">{cycleLabel[sub.billing_cycle]}</span>
                      </td>
                      <td>
                        {sub.active ? (
                          formatDate(sub.next_payment_date)
                        ) : (
                          <span className="badge badge-muted">cancelled</span>
                        )}
                      </td>
                      <td>
                        {money(sub.total_paid, sub.currency)}
                        <div className="muted small">{sub.payments_count} payments</div>
                      </td>
                      <td className="actions-cell">
                        <div className="row-actions">
                          <button type="button" className="btn btn-small" onClick={() => startEdit(sub)}>
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-small"
                            onClick={() => toggleActive(sub)}
                            disabled={pending}
                          >
                            {sub.active ? 'Cancel' : 'Resume'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-small btn-danger"
                            onClick={() => remove(sub)}
                            disabled={pending}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside>
          {upcoming.loading && !upcoming.data ? <Spinner /> : upcoming.data && <Upcoming data={upcoming.data} />}
        </aside>
      </div>
    </>
  )
}
