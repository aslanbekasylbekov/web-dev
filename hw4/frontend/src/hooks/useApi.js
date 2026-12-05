import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'

/**
 * Loads data from the API: const { data, loading, error, reload } = useApi('/tags', { auth: false })
 * Pass `null` as the path to skip loading.
 */
export function useApi(path, options = {}) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(Boolean(path))
  const [error, setError] = useState(null)
  const optionsRef = useRef(options)
  optionsRef.current = options

  const load = useCallback(
    async (signal) => {
      if (!path) return
      setLoading(true)
      setError(null)
      try {
        const result = await api(path, { ...optionsRef.current, signal })
        setData(result)
      } catch (err) {
        if (err.name !== 'AbortError') setError(err)
      } finally {
        if (!signal?.aborted) setLoading(false)
      }
    },
    [path],
  )

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  return { data, loading, error, reload: () => load(), setData }
}

/** Runs a mutation (POST/PUT/PATCH/DELETE) and tracks its pending/error state. */
export function useMutation() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(null)

  const run = useCallback(async (fn) => {
    setPending(true)
    setError(null)
    try {
      return await fn()
    } catch (err) {
      setError(err)
      throw err
    } finally {
      setPending(false)
    }
  }, [])

  return { run, pending, error, setError }
}
