import { useEffect, useState } from 'react'
import { searchMessages } from '../lib/teamChat'

/**
 * useChatSearch — debounced full-text search across the user's chat
 * rooms. Returns [] for empty/short queries. Latest query always wins:
 * stale fetches are dropped via a running request id, so a user typing
 * quickly doesn't see jumping results.
 */
export function useChatSearch(query, { debounceMs = 200, minChars = 2 } = {}) {
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState(null)

  useEffect(() => {
    const q = (query || '').trim()
    if (q.length < minChars) {
      setResults([])
      setError(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    const t = setTimeout(async () => {
      try {
        const rows = await searchMessages(q, { limit: 30 })
        if (!cancelled) {
          setResults(rows)
          setError(null)
        }
      } catch (e) {
        if (!cancelled) setError(e.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }, debounceMs)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [query, debounceMs, minChars])

  return { results, loading, error }
}
