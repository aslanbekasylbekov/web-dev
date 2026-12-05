import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { useApi, useMutation } from '../hooks/useApi'
import Alert from '../components/Alert'
import Field from '../components/Field'
import Spinner from '../components/Spinner'
import TagChip from '../components/TagChip'
import { cycleLabel, formatDate, money, today } from '../format'

function PaymentForm({ sub, onAdded }) {
  const empty = { paid_at: today(), amount: '', note: '' }
  const [form, setForm] = useState(empty)
  const { run, pending, error } = useMutation()
  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const onSubmit = async (e) => {
    e.preventDefault()
    try {
      await run(() =>
        api(`/subscriptions/${sub.id}/payments`, {
          method: 'POST',
          body: {
            paid_at: form.paid_at,
            amount: form.amount === '' ? null : Number(form.amount),
            note: form.note || null,
          },
        }),
      )
      setForm(empty)
      onAdded()
    } catch {
      /* shown below */
    }
  }

  return (
    <form className="card" onSubmit={onSubmit}>
      <h2>Record a payment</h2>
      <Alert error={error} />
      <div className="form-row form-row-3">
        <Field
          label="Date"
          name="paid_at"
          type="date"
          max={today()}
          error={error}
          value={form.paid_at}
          onChange={onChange}
          required
        />
        <Field
          label={`Amount, ${sub.currency}`}
          name="amount"
          type="number"
          min="0.01"
          step="0.01"
          error={error}
          value={form.amount}
          onChange={onChange}
          placeholder={String(sub.price)}
          hint="Empty = current price"
        />
        <Field
          label="Note"
          name="note"
          error={error}
          value={form.note}
          onChange={onChange}
          placeholder="Kaspi Gold"
          maxLength={500}
        />
      </div>
      <button className="btn btn-primary" disabled={pending}>
        {pending ? 'Saving...' : 'Add payment'}
      </button>
    </form>
  )
}

function PaymentRow({ payment, onChanged }) {
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ amount: String(payment.amount), note: payment.note || '' })
  const { run, pending, error, setError } = useMutation()

  const save = async (e) => {
    e.preventDefault()
    try {
      await run(() =>
        api(`/payments/${payment.id}`, {
          method: 'PATCH',
          body: { amount: Number(form.amount), note: form.note || null },
        }),
      )
      setEditing(false)
      onChanged()
    } catch {
      /* shown below */
    }
  }

  const remove = async () => {
    if (!window.confirm(`Delete the payment of ${formatDate(payment.paid_at)}?`)) return
    try {
      await run(() => api(`/payments/${payment.id}`, { method: 'DELETE' }))
      onChanged()
    } catch {
      /* shown below */
    }
  }

  return (
    <tr>
      <td>{formatDate(payment.paid_at)}</td>
      {editing ? (
        <td colSpan={2}>
          <form className="inline-form" onSubmit={save}>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              required
            />
            <input
              placeholder="Note"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              maxLength={500}
            />
            <button className="btn btn-small btn-primary" disabled={pending}>
              Save
            </button>
            <button
              type="button"
              className="btn btn-small btn-ghost"
              onClick={() => {
                setEditing(false)
                setError(null)
              }}
            >
              Cancel
            </button>
          </form>
          <Alert error={error} />
        </td>
      ) : (
        <>
          <td>{money(payment.amount, payment.currency)}</td>
          <td className="muted">
            {payment.note || '—'}
            <Alert error={error} />
          </td>
        </>
      )}
      <td className="actions-cell">
        <div className="row-actions">
          {!editing && (
            <>
              <button type="button" className="btn btn-small" onClick={() => setEditing(true)}>
                Edit
              </button>
              <button type="button" className="btn btn-small btn-danger" onClick={remove} disabled={pending}>
                Delete
              </button>
            </>
          )}
        </div>
      </td>
    </tr>
  )
}

export default function SubscriptionDetail() {
  const { id } = useParams()
  const sub = useApi(`/subscriptions/${id}`)
  const payments = useApi(`/subscriptions/${id}/payments?limit=100`)

  const reload = () => {
    sub.reload()
    payments.reload()
  }

  if (sub.loading && !sub.data) return <Spinner label="Loading subscription..." />
  if (sub.error) {
    return (
      <div className="stack">
        <Alert error={sub.error} />
        <Link to="/subscriptions">← Back to my subscriptions</Link>
      </div>
    )
  }
  if (!sub.data) return null
  const s = sub.data

  return (
    <>
      <Link to="/subscriptions" className="back-link">
        ← My subscriptions
      </Link>
      <div className="page-head">
        <h1>
          {s.name} {!s.active && <span className="badge badge-muted">cancelled</span>}
        </h1>
      </div>

      <div className="grid grid-2">
        <section className="card">
          <dl className="details">
            <dt>Category</dt>
            <dd>{s.category_name}</dd>
            <dt>Price</dt>
            <dd>
              {money(s.price, s.currency)} {cycleLabel[s.billing_cycle]}
            </dd>
            <dt>Per month</dt>
            <dd>{money(s.monthly_cost, s.currency)}</dd>
            <dt>Started</dt>
            <dd>{formatDate(s.start_date)}</dd>
            <dt>{s.active ? 'Next charge' : 'Cancelled'}</dt>
            <dd>{s.active ? formatDate(s.next_payment_date) : formatDate(s.cancelled_at)}</dd>
            <dt>Paid so far</dt>
            <dd>
              {money(s.total_paid, s.currency)} ({s.payments_count} payments)
            </dd>
            <dt>Tags</dt>
            <dd className="tag-list">{s.tags.length ? s.tags.map((t) => <TagChip key={t.id} tag={t} />) : '—'}</dd>
          </dl>
          {s.notes && <p className="bio">{s.notes}</p>}
        </section>
        <PaymentForm sub={s} onAdded={reload} />
      </div>

      <section className="card">
        <div className="section-head">
          <h2>Payment history</h2>
          {payments.loading && payments.data && <Spinner inline label="Updating..." />}
        </div>
        {payments.loading && !payments.data && <Spinner />}
        <Alert error={payments.error} />
        {payments.data &&
          (payments.data.items.length === 0 ? (
            <p className="muted">No payments recorded yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Amount</th>
                    <th>Note</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {payments.data.items.map((p) => (
                    <PaymentRow key={`${p.id}-${p.updated_at}`} payment={p} onChanged={reload} />
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </section>
    </>
  )
}
