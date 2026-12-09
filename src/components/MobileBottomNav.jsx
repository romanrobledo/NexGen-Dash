import { useLocation, useNavigate } from 'react-router-dom'
import {
  Home,
  MessageSquare,
  CheckSquare,
  Menu,
} from 'lucide-react'

/**
 * MobileBottomNav — iOS/Android-style tab bar fixed to the bottom edge.
 * Rendered only when mobileMode is true (see AppShell in App.jsx).
 *
 * Four tabs, same for every role (dev/admin/sales/user):
 *   Home  → /
 *   Chat  → /team-chat
 *   Tasks → /targets/tasks
 *   Menu  → opens the full sidebar as a slide-over drawer (no route
 *           change — just invokes onMenuOpen)
 *
 * The sidebar isn't a persistent left panel on mobile — the Menu tab is
 * how users reach everything else in the nav. Per-role filtering of the
 * drawer's contents still applies (see AudienceContext).
 */

const MOBILE_TABS = [
  { label: 'Home',  icon: Home,            path: '/',               exact: true },
  { label: 'Chat',  icon: MessageSquare,   path: '/team-chat',      matchPrefix: ['/team-chat'] },
  { label: 'Tasks', icon: CheckSquare,     path: '/targets/tasks',  matchPrefix: ['/targets/tasks'] },
  // Menu is special — no path, no active state. Clicking opens the
  // slide-over sidebar drawer managed by the parent AppShell.
  { label: 'Menu',  icon: Menu,            kind: 'menu' },
]

export default function MobileBottomNav({ onMenuOpen }) {
  const location = useLocation()
  const navigate = useNavigate()

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 shadow-[0_-1px_6px_rgba(0,0,0,0.04)] z-40"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-label="Bottom navigation"
    >
      <div className="flex items-stretch justify-around">
        {MOBILE_TABS.map((item) => {
          const active = item.kind === 'menu' ? false : isActive(location.pathname, item)
          const Icon = item.icon
          const handleClick = () => {
            if (item.kind === 'menu') onMenuOpen?.()
            else navigate(item.path)
          }
          return (
            <button
              key={item.label}
              onClick={handleClick}
              className={`relative flex-1 flex flex-col items-center justify-center gap-1 py-2.5 px-1 transition-colors ${
                active ? 'text-blue-600' : 'text-gray-400 hover:text-gray-600 active:text-gray-700'
              }`}
              title={item.label}
            >
              <span
                className={`absolute top-0 left-1/2 -translate-x-1/2 h-0.5 rounded-b-full transition-all ${
                  active ? 'w-8 bg-blue-600' : 'w-0 bg-transparent'
                }`}
                aria-hidden="true"
              />
              <Icon className={`w-5 h-5 ${active ? 'scale-105' : ''} transition-transform`} />
              <span className="text-[10px] font-semibold leading-tight truncate max-w-full">
                {item.label}
              </span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}

// ─── Active matcher ─────────────────────────────────────────────────────────

function isActive(pathname, item) {
  if (item.exact) return pathname === item.path
  if (pathname === item.path) return true
  if (item.matchPrefix) {
    return item.matchPrefix.some((p) => pathname === p || pathname.startsWith(p))
  }
  return pathname.startsWith(item.path + '/')
}
