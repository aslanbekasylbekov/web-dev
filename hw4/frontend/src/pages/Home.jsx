import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import Alert from '../components/Alert'
import Spinner from '../components/Spinner'
import TagChip from '../components/TagChip'

export default function Home() {
  const { isAuthenticated, user } = useAuth()
  // Public endpoints: no token needed.
  const categories = useApi('/categories?sort=-subscription_count&limit=6', { auth: false })
  const tags = useApi('/tags?limit=100', { auth: false })

  return (
    <>
      <section className="hero card">
        <h1>Know what your subscriptions really cost</h1>
        <p className="lead">
          SubTrack keeps all your paid subscriptions in one place: how much you spend per month, when the next charge is
          coming and what you have already paid.
        </p>
        {isAuthenticated ? (
          <div className="hero-actions">
            <Link to="/subscriptions" className="btn btn-primary">
              Open my subscriptions
            </Link>
            <span className="muted">Logged in as @{user.username}</span>
          </div>
        ) : (
          <div className="hero-actions">
            <Link to="/signup" className="btn btn-primary">
              Create an account
            </Link>
            <Link to="/login" className="btn btn-ghost">
              Log in
            </Link>
            <span className="muted small">
              Demo: <code>aslan</code> / <code>password123</code>
            </span>
          </div>
        )}
      </section>

      <section>
        <div className="section-head">
          <h2>Popular categories</h2>
          <Link to="/catalog">Whole catalog →</Link>
        </div>
        {categories.loading && <Spinner />}
        <Alert error={categories.error} />
        {categories.data && (
          <div className="grid grid-3">
            {categories.data.items.map((cat) => (
              <div key={cat.id} className="card category-card">
                <h3>{cat.name}</h3>
                <p className="muted">{cat.description || 'No description'}</p>
                <span className="badge">{cat.subscription_count} subscriptions</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2>Tags</h2>
        {tags.loading && <Spinner />}
        <Alert error={tags.error} />
        {tags.data && (
          <div className="tag-list">
            {tags.data.items.map((tag) => (
              <TagChip key={tag.id} tag={tag} />
            ))}
          </div>
        )}
      </section>
    </>
  )
}
