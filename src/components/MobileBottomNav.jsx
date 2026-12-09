import { useLocation, useNavigate } from 'react-router-dom'
import {
  Home,
  MessageSquare,
  CheckSquare,
  Calendar,
} from 'lucide-react'

/**
 * MobileBottomNav — iOS/Android-style tab bar fixed to the bottom edge.
 * Rendered only when mobileMode is true (see AppShell in App.jsx).
 *
 * Four tabs, same for every role (dev/admin/sales/user):
 *   Home     → /
 *   Chat     → /team-chat
 *   Tasks    → /targets/tasks
 *   Calendar → /calendar  (admins see staff scheduling, candidate
 *              interviews, tours & enrollment toggles)
 *
 * The sidebar lives behind the hamburger on the top toolbar, not down
 * here anymore.
 */

const MOBILE_TABS = [
  { label: 'Home',     icon: Home,            path: '/',               exact: true },
  { label: 'Chat',     icon: MessageSquare,   path: '/team-chat',      matchPrefix: ['/team-chat'] },
  { label: 'Tasks',    icon: CheckSquare,     path: '/targets/tasks',  matchPrefix: ['/targets/tasks'] },
  { label: 'Calendar', icon: Calendar,        path: '/calendar',       matchPrefix: ['/calendar'] },
]

export default function MobileBottomNav() {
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
          const active = isActive(location.pathname, item)
          const Icon = item.icon
          const handleClick = () => navigate(item.path)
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
