import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { useAuth } from './AuthContext'

/**
 * AudienceContext — which role-style VIEW of the app the current session
 * is in.
 *
 *   dev   — Founder (Roman). Sees EVERYTHING. The ONLY audience that
 *           can switch to any other view via the Sidebar toggle.
 *   admin — Operators / Directors / Managers. Facility, staff, families,
 *           billing, admin oversight.
 *   sales — Outsourced sales reps + marketing. Funnel + content tools.
 *   user  — Regular staff (teachers, support). Mobile-focused day-to-day.
 *
 * Non-dev users have NO toggle and cannot change their view — it's auto-
 * selected from their staff.role at login. The toggle in the sidebar
 * footer renders only when the current user maps to `dev`.
 *
 * This is a VIEW toggle, not a security boundary. Server-side RLS +
 * role_permissions still gate who can actually do what.
 *
 * To hide an item from an audience, add `audiences: ['dev', 'admin']`
 * on the navItems entry (or on its section header — inherited down).
 * Items with NO `audiences` key show everywhere (default).
 */
export const AUDIENCES = ['dev', 'sales', 'admin', 'user']

const AudienceContext = createContext(null)

const STORAGE_KEY = 'nexgen-audience'

/**
 * Map a free-text staff.role to an audience bucket. Keep the staff.role
 * strings as the DB's source of truth (payroll, HR, TRS reporting) and
 * translate at the UI layer. Add a role here when a new one appears in
 * public.staff.role.
 */
function roleToAudience(role) {
  const r = String(role || '').trim().toLowerCase()
  if (r === 'founder') return 'dev'
  if (['operator', 'director', 'admin', 'manager', 'owner', 'office manager'].includes(r)) return 'admin'
  if (['sales', 'marketing', 'bdr', 'sdr', 'sales rep', 'account executive'].includes(r)) return 'sales'
  // Teachers, support, aides, kitchen, custodial, and anything else
  // we haven't explicitly bucketed → `user` (the most restrictive view).
  return 'user'
}

export function AudienceProvider({ children }) {
  const { staff } = useAuth()

  // The user's "home" audience — derived from their staff.role. This is
  // the only view non-dev users ever see; dev users may switch from it.
  const homeAudience = useMemo(() => roleToAudience(staff?.role), [staff?.role])
  const canSwitchAudience = homeAudience === 'dev'

  // Persisted preview-audience for dev only. Non-dev users ignore
  // localStorage entirely — their audience is always homeAudience.
  const [devAudience, setDevAudienceState] = useState(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    return AUDIENCES.includes(saved) ? saved : 'dev'
  })

  useEffect(() => {
    if (!canSwitchAudience) return
    try { localStorage.setItem(STORAGE_KEY, devAudience) } catch { /* private mode */ }
  }, [devAudience, canSwitchAudience])

  // Effective audience actually used for filtering.
  const audience = canSwitchAudience ? devAudience : homeAudience

  function setAudience(next) {
    if (!canSwitchAudience) return      // non-dev users can't switch
    if (AUDIENCES.includes(next)) setDevAudienceState(next)
  }

  /**
   * Visibility helper. Returns true if the given nav item should show
   * for the current audience.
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
    () => ({ audience, setAudience, isVisibleToAudience, audiences: AUDIENCES, canSwitchAudience, homeAudience }),
    [audience, canSwitchAudience, homeAudience]
  )

  return <AudienceContext.Provider value={value}>{children}</AudienceContext.Provider>
}

export function useAudience() {
  const ctx = useContext(AudienceContext)
  if (!ctx) throw new Error('useAudience must be used inside AudienceProvider')
  return ctx
}
