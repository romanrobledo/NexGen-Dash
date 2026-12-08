import { createContext, useContext, useEffect, useMemo, useState } from 'react'

/**
 * AudienceContext — which role-style VIEW of the app the current session
 * is in. Lets Roman preview the sidebar as any of the four audiences so
 * he can see what each role will get before login + permission wiring
 * is finished.
 *
 *   dev   — sees EVERYTHING, used by Roman while building
 *   sales — outsourced sales reps; only sales + close + content tools
 *   admin — operations managers; facility, staff, families, billing,
 *           admin oversight
 *   user  — regular staff; mobile-focused day-to-day tools
 *
 * This is a VIEW toggle, not a security boundary. Server-side RLS +
 * role_permissions still gate who can actually do what. It's a UI slice
 * for the sidebar so Roman can design each audience's menu without
 * having 4 different accounts to sign into.
 *
 * To hide an item from an audience, add `audiences: ['dev', 'admin']`
 * on the navItems entry. Items with NO `audiences` key show everywhere
 * (default), and `dev` always sees everything regardless of the key.
 */
export const AUDIENCES = ['dev', 'sales', 'admin', 'user']

const AudienceContext = createContext(null)

const STORAGE_KEY = 'nexgen-audience'

export function AudienceProvider({ children }) {
  const [audience, setAudienceState] = useState(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    return AUDIENCES.includes(saved) ? saved : 'dev'
  })

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, audience) } catch { /* private mode */ }
  }, [audience])

  function setAudience(next) {
    if (AUDIENCES.includes(next)) setAudienceState(next)
  }

  /**
   * Visibility helper. Returns true if the given nav item (or any item
   * with an `audiences` array) should show for the current audience.
   *
   *   - `dev` sees everything
   *   - no `audiences` key → visible in every audience (safe default)
   *   - `audiences: [...]`  → visible only when current audience is listed
   */
  function isVisibleToAudience(item) {
    if (audience === 'dev') return true
    if (!item?.audiences) return true
    return Array.isArray(item.audiences) && item.audiences.includes(audience)
  }

  const value = useMemo(
    () => ({ audience, setAudience, isVisibleToAudience, audiences: AUDIENCES }),
    [audience]
  )

  return <AudienceContext.Provider value={value}>{children}</AudienceContext.Provider>
}

export function useAudience() {
  const ctx = useContext(AudienceContext)
  if (!ctx) throw new Error('useAudience must be used inside AudienceProvider')
  return ctx
}
