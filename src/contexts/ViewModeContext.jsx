import { createContext, useContext, useState, useEffect } from 'react'

/**
 * ViewModeContext — mobile chrome (bottom-nav + drawer) vs. desktop
 * chrome (fixed left sidebar).
 *
 * Auto-detection on first load:
 *   - If the user has already picked a mode (localStorage set), honor it.
 *   - Otherwise sniff the device: viewport ≤ 768px OR a mobile UA
 *     (iPhone / Android / etc.) → mobile, else desktop.
 *   - Any manual toggle (ViewModeToggle in the sidebar footer) writes
 *     the user's choice to localStorage, and from that point on they
 *     own it on this browser.
 *
 * Why UA sniff AND viewport width: a tablet with a wide viewport still
 * wants the mobile chrome; a phone in landscape still wants it too;
 * detecting on viewport alone trips the wrong way in those cases.
 */
const ViewModeContext = createContext()

const STORAGE_KEY = 'nexgen-view-mode'
const USER_CHOICE_KEY = 'nexgen-view-mode-user-set'

function detectMobile() {
  if (typeof window === 'undefined') return false
  // 1. Viewport width — phones are typically < 768px.
  const narrowViewport = window.matchMedia('(max-width: 768px)').matches
  // 2. UA sniff for actual mobile devices (phones + tablets). We keep
  //    it coarse on purpose; the viewport check does most of the work.
  const ua = String(navigator.userAgent || '')
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile|BlackBerry|Opera Mini/i.test(ua)
  return narrowViewport || mobileUa
}

export function ViewModeProvider({ children }) {
  const [mobileMode, setMobileModeState] = useState(() => {
    // Honor an explicit user choice first — someone on an iPhone who
    // flipped to Desktop once shouldn't be flipped back every reload.
    if (typeof window === 'undefined') return false
    const userChose = localStorage.getItem(USER_CHOICE_KEY) === 'yes'
    if (userChose) {
      return localStorage.getItem(STORAGE_KEY) === 'mobile'
    }
    return detectMobile()
  })

  // Only persist when the mode is explicitly set via setMobileMode.
  // Auto-detection on mount does NOT set the user-choice flag.
  function setMobileMode(nextOrUpdater) {
    setMobileModeState((prev) => {
      const next = typeof nextOrUpdater === 'function'
        ? nextOrUpdater(prev)
        : nextOrUpdater
      try {
        localStorage.setItem(STORAGE_KEY, next ? 'mobile' : 'desktop')
        localStorage.setItem(USER_CHOICE_KEY, 'yes')
      } catch { /* private mode */ }
      return next
    })
  }

  // Keep mode responsive to viewport changes AS LONG AS the user hasn't
  // made an explicit choice. Once they've toggled, their choice sticks.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(max-width: 768px)')
    const onChange = () => {
      if (localStorage.getItem(USER_CHOICE_KEY) === 'yes') return
      setMobileModeState(detectMobile())
    }
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  return (
    <ViewModeContext.Provider value={{ mobileMode, setMobileMode }}>
      {children}
    </ViewModeContext.Provider>
  )
}

export function useViewMode() {
  return useContext(ViewModeContext)
}
