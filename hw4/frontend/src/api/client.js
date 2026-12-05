// One place that talks to the backend: base URL, JWT tokens, refresh on 401, error parsing.

const API_URL = import.meta.env.VITE_API_URL || '/api'
const STORAGE_KEY = 'subtrack.tokens'

// ---------------------------------------------------------------- token storage

export const tokenStore = {
  get() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || null
    } catch {
      return null
    }
  },
  set(tokens) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ access: tokens.access_token, refresh: tokens.refresh_token }))
  },
  clear() {
    localStorage.removeItem(STORAGE_KEY)
  },
}

/** Reads the `exp` claim of a JWT (the payload is only base64url-encoded, not encrypted). */
function isExpired(token, skewSeconds = 10) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return payload.exp * 1000 < Date.now() + skewSeconds * 1000
  } catch {
    return true
  }
}

// The AuthProvider registers a callback here: called when the session cannot be restored.
let onSessionExpired = () => {}
export function setSessionExpiredHandler(handler) {
  onSessionExpired = handler
}

// ---------------------------------------------------------------- errors

export class ApiError extends Error {
  constructor(status, message, fieldErrors = {}) {
    super(message)
    this.status = status
    this.fieldErrors = fieldErrors // { fieldName: "message" } from FastAPI 422 bodies
  }
}

async function toApiError(response) {
  let detail = null
  try {
    detail = (await response.json()).detail
  } catch {
    /* empty or non-JSON body */
  }

  if (Array.isArray(detail)) {
    // FastAPI validation error: [{loc: ["body", "price"], msg: "..."}]
    const fieldErrors = {}
    const lines = detail.map((err) => {
      const field = err.loc?.filter((part) => part !== 'body').join('.') || 'request'
      const msg = (err.msg || 'Invalid value').replace(/^Value error, /, '')
      fieldErrors[field] ??= msg
      return `${field}: ${msg}`
    })
    return new ApiError(response.status, lines.join('; '), fieldErrors)
  }

  const fallback = {
    401: 'Please log in',
    403: 'You are not allowed to do this',
    404: 'Not found',
    500: 'Server error, try again later',
    502: 'The API is not reachable',
    503: 'The API is not reachable',
  }
  return new ApiError(response.status, detail || fallback[response.status] || `Request failed (${response.status})`)
}

// ---------------------------------------------------------------- refresh (one at a time)

let refreshing = null

async function refreshTokens() {
  const tokens = tokenStore.get()
  if (!tokens?.refresh || isExpired(tokens.refresh, 0)) return false

  refreshing ??= fetch(`${API_URL}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: tokens.refresh }),
  })
    .then(async (res) => {
      if (!res.ok) return false
      tokenStore.set(await res.json())
      return true
    })
    .catch(() => false)
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

// ---------------------------------------------------------------- request

/**
 * api('/subscriptions')                                  GET with the access token
 * api('/tags', { method: 'POST', body: {...} })          JSON body
 * api('/categories', { auth: false })                    public endpoint, no token
 * api('/auth/login', { form: {username, password} })     x-www-form-urlencoded body
 */
export async function api(path, { method = 'GET', body, form, auth = true, signal } = {}) {
  const send = async () => {
    const headers = {}
    let payload
    if (form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded'
      payload = new URLSearchParams(form)
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
      payload = JSON.stringify(body)
    }
    const access = tokenStore.get()?.access
    if (auth && access) headers.Authorization = `Bearer ${access}`

    try {
      return await fetch(`${API_URL}${path}`, { method, headers, body: payload, signal })
    } catch (err) {
      if (err.name === 'AbortError') throw err
      throw new ApiError(0, 'Network error: the API is not reachable')
    }
  }

  // Access token already expired? Refresh before sending instead of collecting a 401 first.
  if (auth) {
    const tokens = tokenStore.get()
    if (tokens?.access && isExpired(tokens.access)) await refreshTokens()
  }

  let response = await send()

  if (response.status === 401 && auth && tokenStore.get()) {
    if (await refreshTokens()) {
      response = await send()
    }
    if (response.status === 401) {
      tokenStore.clear()
      onSessionExpired()
    }
  }

  if (!response.ok) throw await toApiError(response)
  if (response.status === 204) return null
  return response.json()
}
