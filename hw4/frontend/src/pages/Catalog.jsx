import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useApi, useMutation } from '../hooks/useApi'
import Alert from '../components/Alert'
import Spinner from '../components/Spinner'
import TagChip from '../components/TagChip'

// Categories and tags are a shared catalog: anyone can see it (public GET),
// creating, editing and deleting needs a login (the API answers 401 otherwise).

const SECTIONS = {
  categories: {
    title: 'Categories',
    path: '/categories',
    empty: { name: '', description: '' },
    toBody: (f) => ({ name: f.name, description: f.description || null }),
    fromItem: (item) => ({ name: item.name, description: item.description || '' }),
  },
  tags: {
    title: 'Tags',
    path: '/tags',
    empty: { name: '', color: '#6366f1' },
    toBody: (f) => ({ name: f.name, color: f.color }),
    fromItem: (item) => ({ name: item.name, color: item.color }),
  },
}

function ItemForm({ kind, initial, onSubmit, onCancel, pending, submitLabel }) {
  const [form, setForm] = useState(initial)
  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit(form, () => setForm(initial))
      }}
    >
      <input
        name="name"
        placeholder="Name"
        value={form.name}
        onChange={onChange}
        required
        maxLength={kind === 'tags' ? 30 : 50}
      />
      {kind === 'categories' ? (
        <input
          name="description"
          placeholder="Description (optional)"
          value={form.description}
          onChange={onChange}
          maxLength={500}
        />
      ) : (
        <input name="color" type="color" value={form.color} onChange={onChange} title="Color" />
      )}
      <button className="btn btn-primary" disabled={pending}>
        {pending ? 'Saving...' : submitLabel}
      </button>
      {onCancel && (
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      )}
    </form>
  )
}

function CatalogSection({ kind }) {
  const config = SECTIONS[kind]
  const { isAuthenticated } = useAuth()
  const list = useApi(`${config.path}?limit=100`, { auth: false })
  const { run, pending, error, setError } = useMutation()
  const [editingId, setEditingId] = useState(null)
  const [success, setSuccess] = useState(null)

  const mutate = async (fn, message) => {
    setSuccess(null)
    try {
      await run(fn)
      setSuccess(message)
      setEditingId(null)
      list.reload()
      return true
    } catch {
      return false
    }
  }

  const create = (form, reset) =>
    mutate(() => api(config.path, { method: 'POST', body: config.toBody(form) }), `"${form.name}" added`).then(
      (ok) => ok && reset(),
    )
  const update = (id, form) =>
    mutate(() => api(`${config.path}/${id}`, { method: 'PUT', body: config.toBody(form) }), `"${form.name}" saved`)
  const remove = (item) => {
    if (!window.confirm(`Delete "${item.name}"?`)) return
    mutate(() => api(`${config.path}/${item.id}`, { method: 'DELETE' }), `"${item.name}" deleted`)
  }

  return (
    <section className="card">
      <div className="section-head">
        <h2>{config.title}</h2>
        {list.data && <span className="muted">{list.data.total} total</span>}
      </div>

      <Alert error={error} onClose={() => setError(null)} />
      <Alert success={success} onClose={() => setSuccess(null)} />

      {isAuthenticated ? (
        <ItemForm kind={kind} initial={config.empty} onSubmit={create} pending={pending} submitLabel="Add" />
      ) : (
        <p className="muted small">
          <Link to="/login">Log in</Link> to add, edit or delete {config.title.toLowerCase()}.
        </p>
      )}

      {list.loading && !list.data && <Spinner />}
      <Alert error={list.error} />
      {list.data && (
        <ul className="catalog-list">
          {list.data.items.map((item) =>
            editingId === item.id ? (
              <li key={item.id}>
                <ItemForm
                  kind={kind}
                  initial={config.fromItem(item)}
                  onSubmit={(form) => update(item.id, form)}
                  onCancel={() => setEditingId(null)}
                  pending={pending}
                  submitLabel="Save"
                />
              </li>
            ) : (
              <li key={item.id}>
                <div className="catalog-item">
                  {kind === 'tags' ? <TagChip tag={item} /> : <strong>{item.name}</strong>}
                  {item.description && <span className="muted">{item.description}</span>}
                  <span className="badge">{item.subscription_count} subs</span>
                </div>
                {isAuthenticated && (
                  <div className="row-actions">
                    <button type="button" className="btn btn-small" onClick={() => setEditingId(item.id)}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-small btn-danger"
                      onClick={() => remove(item)}
                      disabled={pending}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  )
}

export default function Catalog() {
  return (
    <>
      <div className="page-intro">
        <h1>Catalog</h1>
        <p className="muted">Shared by all users. Pick them when you add a subscription.</p>
      </div>
      <div className="grid grid-2">
        <CatalogSection kind="categories" />
        <CatalogSection kind="tags" />
      </div>
    </>
  )
}
