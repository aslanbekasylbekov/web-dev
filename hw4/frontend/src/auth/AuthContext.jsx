import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, setSessionExpiredHandler, tokenStore } from '../api/client'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  // 'loading' while we check a saved token, then 'authenticated' or 'anonymous'
  const [status, setStatus] = useState(tokenStore.get() ? 'loading' : 'anonymous')
  const [notice, setNotice] = useState(null) // e.g. "Your session has expired"

  const loadUser = useCallback(async () => {
    const me = await api('/users/me')
    setUser(me)
    setStatus('authenticated')
    return me
  }, [])

  const logout = useCallback((message = null) => {
    tokenStore.clear()
    setUser(null)
    setStatus('anonymous')
    setNotice(message)
  }, [])

  // The API client calls this when a request gets 401 and the refresh token does not help.
  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null)
      setStatus('anonymous')
      setNotice('Your session has expired, please log in again.')
    })
  }, [])

  // Restore the session after a page reload.
  useEffect(() => {
    if (!tokenStore.get()) return
    loadUser().catch(() => {
      tokenStore.clear()
      setUser(null)
      setStatus('anonymous')
    })
  }, [loadUser])

  const login = useCallback(
    async (username, password) => {
      const tokens = await api('/auth/login', { method: 'POST', form: { username, password }, auth: false })
      tokenStore.set(tokens)
      setNotice(null)
      return loadUser()
    },
    [loadUser],
  )

  const signup = useCallback(
    async (username, password) => {
      const result = await api('/auth/signup', { method: 'POST', body: { username, password }, auth: false })
      tokenStore.set(result)
      setNotice(null)
      return loadUser()
    },
    [loadUser],
  )

  const value = useMemo(
    () => ({
      user,
      status,
      isAuthenticated: status === 'authenticated',
      notice,
      clearNotice: () => setNotice(null),
      login,
      signup,
      logout,
      refreshUser: loadUser,
      setUser,
    }),
    [user, status, notice, login, signup, logout, loadUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
