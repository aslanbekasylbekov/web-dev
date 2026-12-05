import { useState } from 'react'
import { CURRENCIES, CYCLES, today } from '../format'
import Alert from './Alert'
import Field from './Field'
import TagChip from './TagChip'

const toForm = (sub, defaultCurrency) =>
  sub
    ? {
        name: sub.name,
        category_id: String(sub.category_id),
        price: String(sub.price),
        currency: sub.currency,
        billing_cycle: sub.billing_cycle,
        start_date: sub.start_date,
        active: sub.active,
        notes: sub.notes || '',
        tag_ids: sub.tags.map((t) => t.id),
      }
    : {
        name: '',
        category_id: '',
        price: '',
        currency: defaultCurrency || 'KZT',
        billing_cycle: 'monthly',
        start_date: today(),
        active: true,
        notes: '',
        tag_ids: [],
      }

/** Create / edit form. `onSubmit(body)` gets the JSON body for POST or PUT /subscriptions. */
export default function SubscriptionForm({
  subscription,
  categories,
  tags,
  defaultCurrency,
  onSubmit,
  onCancel,
  pending,
  error,
}) {
  const [form, setForm] = useState(() => toForm(subscription, defaultCurrency))
  const onChange = (e) => {
    const { name, value, type, checked } = e.target
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value })
  }
  const toggleTag = (id) =>
    setForm({
      ...form,
      tag_ids: form.tag_ids.includes(id) ? form.tag_ids.filter((t) => t !== id) : [...form.tag_ids, id],
    })

  const submit = (e) => {
    e.preventDefault()
    onSubmit({
      name: form.name.trim(),
      category_id: Number(form.category_id),
      price: Number(form.price),
      currency: form.currency,
      billing_cycle: form.billing_cycle,
      start_date: form.start_date,
      active: form.active,
      notes: form.notes.trim() || null,
      tag_ids: form.tag_ids,
    })
  }

  return (
    <form className="card sub-form" onSubmit={submit}>
      <h2>{subscription ? `Edit “${subscription.name}”` : 'New subscription'}</h2>
      <Alert error={error} />
      <div className="form-row">
        <Field
          label="Service"
          name="name"
          error={error}
          value={form.name}
          onChange={onChange}
          placeholder="Netflix"
          required
          maxLength={100}
        />
        <Field label="Category" name="category_id" error={error}>
          <select name="category_id" value={form.category_id} onChange={onChange} required>
            <option value="" disabled>
              Choose...
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="form-row form-row-3">
        <Field
          label="Price"
          name="price"
          type="number"
          min="0.01"
          step="0.01"
          error={error}
          value={form.price}
          onChange={onChange}
          required
        />
        <Field label="Currency" name="currency" error={error}>
          <select name="currency" value={form.currency} onChange={onChange}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Billing cycle" name="billing_cycle" error={error}>
          <select name="billing_cycle" value={form.billing_cycle} onChange={onChange}>
            {CYCLES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
      </div>
      <div className="form-row">
        <Field
          label="First payment"
          name="start_date"
          type="date"
          error={error}
          value={form.start_date}
          onChange={onChange}
          required
        />
        {subscription && (
          <label className="checkbox">
            <input type="checkbox" name="active" checked={form.active} onChange={onChange} />
            Active (uncheck to cancel)
          </label>
        )}
      </div>
      <div className="field">
        <span className="field-label">Tags</span>
        <div className="tag-list">
          {tags.map((tag) => (
            <TagChip
              key={tag.id}
              tag={tag}
              selected={form.tag_ids.includes(tag.id)}
              onClick={() => toggleTag(tag.id)}
            />
          ))}
        </div>
      </div>
      <Field label="Notes" name="notes" error={error}>
        <textarea name="notes" rows={2} value={form.notes} onChange={onChange} maxLength={1000} />
      </Field>
      <div className="form-actions">
        <button className="btn btn-primary" disabled={pending}>
          {pending ? 'Saving...' : subscription ? 'Save changes' : 'Add subscription'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
