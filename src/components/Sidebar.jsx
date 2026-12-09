import { useState, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useViewMode } from '../contexts/ViewModeContext'
import { useAudience, AUDIENCES } from '../contexts/AudienceContext'
import { navItems } from '../lib/navItems'
import {
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Monitor,
  Smartphone,
  X,
  Menu,
} from 'lucide-react'

// The navItems array moved to src/lib/navItems.js on 2026-08-08 so
// Sidebar and MobileBottomNav can share one source. All permissionKeys
// on top-level items are now nav_* — kept in lockstep with the seeded
// rows in public.role_permissions.
//
// The old inline array + inline permissionKey conventions
// (families, admin_panel, quick_focus, library, etc.) have been
// retired from this file. If you need to change the sidebar's
// structure or permission keys, edit src/lib/navItems.js.
// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Recursively check if any descendant path matches the current location.
 *
 * Children with `exact: true` only match when the pathname equals the
 * child's path EXACTLY — no prefix matching. Needed for items whose path
 * is a prefix of sibling routes: e.g., Staff Management → Accounts sits
 * at `/admin`, but siblings live at `/admin/data-integrity` and
 * `/admin/performance-compliance`; without `exact: true`, prefix matching
 * would highlight Staff Management on every /admin/* URL.
 */
function hasActiveDescendant(children, pathname) {
  if (!children) return false
  return children.some((child) => {
    if (child.path && pathname === child.path) return true
    if (child.path && !child.exact && pathname.startsWith(child.path + '/')) return true
    return hasActiveDescendant(child.children, pathname)
  })
}

// ─── Recursive child-item renderer ───────────────────────────────────────────

function ChildItem({ child, depth = 0 }) {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const hasChildren = child.children && child.children.length > 0

  const isDirectActive = child.path && location.pathname === child.path
  const isDescendantActive = hasChildren && hasActiveDescendant(child.children, location.pathname)
  const isActive = isDirectActive || isDescendantActive

  // Auto-expand when a descendant is active
  useEffect(() => {
    if (isDescendantActive || isDirectActive) {
      setOpen(true)
    }
  }, [isDescendantActive, isDirectActive])

  const handleClick = () => {
    if (hasChildren) {
      setOpen(!open)
      // Also navigate if the item has its own path
      if (child.path) navigate(child.path)
    } else if (child.path) {
      navigate(child.path)
    }
  }

  // Indentation: first level of children uses pl-3, deeper levels add pl-3 more
  const paddingLeft = `${0.75 + depth * 0.75}rem`

  return (
    <div>
      <button
        onClick={handleClick}
        style={{ paddingLeft }}
        className={`w-full text-left pr-3 py-2 text-sm rounded-lg transition-colors flex items-center justify-between ${
          isDirectActive
            ? 'text-blue-600 bg-blue-50 font-medium'
            : isDescendantActive
              ? 'text-blue-600 font-medium'
              : child.path || hasChildren
                ? 'text-gray-500 hover:text-gray-900 hover:bg-gray-50 cursor-pointer'
                : 'text-gray-400 cursor-default'
        }`}
      >
        <span className="truncate">{child.label}</span>
        {hasChildren && (
          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        )}
      </button>
      {hasChildren && open && (
        <div className="mt-0.5 space-y-0.5">
          {child.children.map((grandchild) => (
            <ChildItem key={grandchild.label} child={grandchild} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Top-level NavItem ───────────────────────────────────────────────────────

function NavItem({ item, collapsed }) {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const hasChildren = item.children && item.children.length > 0

  // Check if this item or any child is active
  const isDirectActive = item.path && location.pathname === item.path
  const isChildActive = hasChildren && hasActiveDescendant(item.children, location.pathname)
  // For nested menus: also highlight when on nested routes.
  // Training's nested check excludes /trainings/role-clarity because that
  // page now lives under the Org Chart menu — Training should NOT light up
  // while a user is on any Role Clarity or Org Chart page.
  const isNestedActive =
    // HELP → Training (bot library, path /trainings/practice) — active on
    // any /trainings/practice subtree only.
    (item.path === '/trainings/practice' &&
      location.pathname.startsWith('/trainings/practice')) ||
    // ONBOARD → Training (curriculum tile dashboard, path /trainings) —
    // active on the tile dashboard and its category leaves (onboarding,
    // trs, teachers, admin, tools, howtos, view). Explicitly excludes
    // paths owned by sibling nav items: /trainings/practice (HELP →
    // Training bots), /trainings/onboarding/exercise (ONBOARD → Exercise),
    // and /trainings/role-clarity (Org Chart). Also matches legacy
    // /dashboard/* URLs the previous Training check covered.
    (item.path === '/trainings' &&
      ((location.pathname === '/trainings' ||
        (location.pathname.startsWith('/trainings/') &&
          !location.pathname.startsWith('/trainings/practice') &&
          !location.pathname.startsWith('/trainings/onboarding/exercise') &&
          !location.pathname.startsWith('/trainings/role-clarity'))) ||
       location.pathname.startsWith('/dashboard/'))) ||
    (item.label === 'Org Chart' &&
      (location.pathname.startsWith('/org-chart') ||
       location.pathname.startsWith('/trainings/role-clarity') ||
       location.pathname.startsWith('/dashboard/'))) ||
    (item.label === 'Projects' && location.pathname.startsWith('/targets')) ||
    // Admin owns most /admin/* routes EXCEPT the ones that got lifted into
    // top-level menus (Meetings, Compliance). Without those exclusions,
    // Admin would light up simultaneously with Meetings on /admin/meetings
    // or with Compliance on /admin/data-integrity — both would look active.
    (item.label === 'Admin' &&
      ((location.pathname.startsWith('/admin') &&
        !location.pathname.startsWith('/admin/meetings') &&
        !location.pathname.startsWith('/admin/data-integrity') &&
        !location.pathname.startsWith('/admin/performance-compliance')) ||
       location.pathname.startsWith('/staff/'))) ||
    (item.label === 'Training Compliance' &&
      location.pathname.startsWith('/admin/performance-compliance/')) ||
    (item.label === 'Finance' && location.pathname.startsWith('/finance')) ||
    (item.label === 'Pulse' && location.pathname === '/quick-focus') ||
    (item.label === 'Handbooks' && location.pathname === '/handbooks') ||
    (item.label === 'Applications' && location.pathname === '/applications') ||
    // Marketing / Leads / Candidates nested-active rules removed — those
    // items are now leaves (SELL and HIRE were flattened). Leaving them
    // in caused Leads to light up on /leads/tours alongside the Tours
    // leaf, and same for Candidates on /candidates/interviews.
    (item.label === 'AI Chat' && location.pathname.startsWith('/ai-chat'))
  const isParentActive = isDirectActive || isChildActive || isNestedActive

  // Auto-expand when a child route is active (only when not collapsed)
  useEffect(() => {
    if ((isChildActive || isNestedActive) && !collapsed) {
      setOpen(true)
    }
  }, [isChildActive, isNestedActive, collapsed])

  // Collapse children when sidebar collapses
  useEffect(() => {
    if (collapsed) setOpen(false)
  }, [collapsed])

  const handleClick = () => {
    if (collapsed) {
      if (item.path) {
        navigate(item.path)
      } else if (hasChildren) {
        const firstWithPath = item.children.find((c) => c.path)
        if (firstWithPath) navigate(firstWithPath.path)
      }
      return
    }
    if (hasChildren) {
      setOpen(!open)
    } else if (item.path) {
      navigate(item.path)
    }
  }

  if (collapsed) {
    return (
      <div className="relative group">
        <button
          onClick={handleClick}
          className={`w-full flex items-center justify-center p-2.5 rounded-lg mb-0.5 transition-colors ${
            isParentActive
              ? 'bg-blue-50 text-blue-600'
              : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
          }`}
          title={item.label}
        >
          <item.icon className="w-5 h-5" />
        </button>
        {/* Tooltip */}
        <div className="absolute left-full top-1/2 -translate-y-1/2 ml-2 px-2.5 py-1.5 bg-gray-900 text-white text-xs rounded-lg whitespace-nowrap opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity z-50 shadow-lg">
          {item.label}
        </div>
      </div>
    )
  }

  return (
    <div>
      <button
        onClick={handleClick}
        title={item.label}
        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium mb-0.5 transition-colors ${
          isParentActive
            ? 'bg-blue-50 text-blue-600'
            : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <item.icon className="w-5 h-5 shrink-0" />
          {/*
            `truncate` cuts labels that don't fit at the sidebar's 240px
            width instead of wrapping to two lines — keeps every row a
            uniform height. `min-w-0` on the parent + `flex-1` on this
            container is what actually lets the truncation kick in
            (without them, flex refuses to shrink the text and the row
            wraps). `title` on the button gives hover-tooltip access to
            the full label when truncated.
          */}
          <span className="truncate">{item.label}</span>
        </div>
        {hasChildren && (
          <ChevronDown
            className={`w-4 h-4 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        )}
      </button>
      {hasChildren && open && (
        <div className="ml-8 mt-0.5 space-y-0.5">
          {item.children.map((child) => (
            <ChildItem key={child.label} child={child} depth={0} />
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * AudienceToggle — four role-style views Roman can preview without
 * having multiple accounts. Only rendered for users whose staff.role
 * maps to `dev` (per AudienceContext.roleToAudience). Non-dev users
 * get their audience auto-selected and see no toggle.
 *
 * Expanded: horizontal strip of four small pills.
 * Collapsed: single letter button that cycles through the four modes.
 */
function AudienceToggle({ collapsed }) {
  const { audience, setAudience, canSwitchAudience } = useAudience()

  if (!canSwitchAudience) return null

  if (collapsed) {
    const next = () => {
      const i = AUDIENCES.indexOf(audience)
      setAudience(AUDIENCES[(i + 1) % AUDIENCES.length])
    }
    return (
      <button
        onClick={next}
        className="w-full flex items-center justify-center py-1.5 mb-2 rounded-lg text-[11px] font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
        title={`View as: ${audience} (click to cycle)`}
      >
        {audience[0].toUpperCase()}
      </button>
    )
  }

  return (
    <div className="mb-3">
      <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">View as</div>
      <div className="flex items-center gap-1">
        {AUDIENCES.map(a => (
          <button
            key={a}
            onClick={() => setAudience(a)}
            className={`
              flex-1 text-[10px] font-semibold uppercase py-1 rounded transition-colors
              ${audience === a
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}
            `}
            title={`Preview sidebar as ${a}`}
          >
            {a}
          </button>
        ))}
      </div>
    </div>
  )
}

function ViewModeToggle({ collapsed }) {
  const { mobileMode, setMobileMode } = useViewMode()
  const { canSwitchAudience } = useAudience()

  // Dev-only lever. Roman's rule (2026-12-09, reiterated): "Only Dev
  // will be able to see the toggles on the bottom." Non-dev users never
  // see the mobile/desktop switch — just the copyright line stays, so
  // the footer doesn't look empty. In the collapsed desktop rail there
  // is no copyright line to show, so render nothing.
  if (!canSwitchAudience) {
    return collapsed ? null : (
      <p className="text-xs text-gray-400">&copy; 2026 NexGen School</p>
    )
  }

  if (collapsed) {
    return (
      <button
        onClick={() => setMobileMode(!mobileMode)}
        className="w-full flex items-center justify-center p-2.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
        title={mobileMode ? 'Switch to Desktop' : 'Switch to Mobile'}
      >
        {mobileMode ? <Monitor className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
      </button>
    )
  }

  return (
    <div className="flex items-center justify-between">
      <p className="text-xs text-gray-400">&copy; 2026 NexGen School</p>
      <button
        onClick={() => setMobileMode(!mobileMode)}
        className={`relative w-11 h-6 rounded-full transition-colors duration-200 ${
          mobileMode ? 'bg-blue-600' : 'bg-gray-300'
        }`}
        title={mobileMode ? 'Switch to Desktop' : 'Switch to Mobile'}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow-sm flex items-center justify-center transition-transform duration-200 ${
            mobileMode ? 'translate-x-5' : 'translate-x-0'
          }`}
        >
          {mobileMode ? (
            <Smartphone className="w-3 h-3 text-blue-600" />
          ) : (
            <Monitor className="w-3 h-3 text-gray-500" />
          )}
        </span>
      </button>
    </div>
  )
}

export default function Sidebar({ collapsed = false, onToggle, mobileOpen = false, onMobileClose }) {
  const { hasPermission, staff } = useAuth()
  const { mobileMode } = useViewMode()
  const location = useLocation()

  // Close mobile drawer on navigation
  useEffect(() => {
    if (mobileMode && onMobileClose) {
      onMobileClose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, mobileMode])

  const { isVisibleToAudience } = useAudience()

  // Filter nav items by user permissions AND the active audience view.
  //
  // Audience inheritance: a `sectionHeader` entry with `audiences: [...]`
  // propagates that visibility to every item under it, up to the next
  // header. Items can still carry their own `audiences` to override the
  // section's bucket (rare — only when one item in a sales-only section
  // should still show for admin, for example). The orphan-header pass
  // below drops section headers whose entire section got filtered out,
  // so a tagged audience doesn't see dangling labels.
  const permFiltered = []
  let sectionAudiences = null
  for (const item of navItems) {
    if (item.separator) { permFiltered.push(item); continue }
    if (item.sectionHeader) {
      sectionAudiences = item.audiences || null
      permFiltered.push(item)
      continue
    }
    const effective = item.audiences
      ? item
      : (sectionAudiences ? { ...item, audiences: sectionAudiences } : item)
    if (!isVisibleToAudience(effective)) continue
    if (item.permissionKey && staff && !hasPermission(item.permissionKey)) continue
    permFiltered.push(item)
  }

  // Drop section headers whose entire section is empty under the
  // current audience. A header is empty when the next non-separator
  // entry is another header, or we've hit the end of the list.
  const visibleItems = permFiltered.filter((item, i, arr) => {
    if (!item.sectionHeader) return true
    for (let j = i + 1; j < arr.length; j++) {
      const n = arr[j]
      if (n.separator) continue
      if (n.sectionHeader) return false
      return true
    }
    return false
  })

  // Tiny divider component used inline in the nav. Forest-gray line with
  // breathing room above and below. Hides its own padding when collapsed so
  // the line stays visually symmetric against the narrow rail.
  const NavDivider = ({ collapsed: isCollapsed }) => (
    <div
      className={isCollapsed ? 'my-2 mx-auto w-6 h-px bg-gray-200' : 'my-3 mx-2 h-px bg-gray-200'}
      aria-hidden="true"
    />
  )

  // Section header — a small-caps label with an inline hairline that
  // starts a few pixels after the label and extends to the sidebar's
  // right edge (same baseline as the text, not underneath it):
  //   HELP ─────────────────────────
  // The `-mx-3` escapes the nav's px-3 horizontal padding so the flex
  // row reaches both walls; `pl-6` restores label alignment with the
  // icon column. Falls back to a plain divider when the sidebar is
  // collapsed to icons — a text label can't render in a 64px rail.
  const NavSectionHeader = ({ label, collapsed: isCollapsed }) =>
    isCollapsed ? (
      <NavDivider collapsed={true} />
    ) : (
      <div className="-mx-3 flex items-center gap-2 pt-4 pb-2 mb-2 pl-6 select-none">
        <span
          role="heading"
          aria-level={3}
          className="shrink-0 text-[10px] font-bold tracking-widest uppercase text-gray-400"
        >
          {label}
        </span>
        <span className="flex-1 h-px bg-gray-200" aria-hidden="true" />
      </div>
    )

  // Mobile mode: slide-over drawer.
  //
  // Stability guards for the mobile drawer (glitch-proofing pass):
  //  1. Body-scroll lock while open — swipes on the page behind the overlay
  //     don't fire page-level actions.
  //  2. Backdrop is z-50 and panel z-60 so they sit ABOVE the MobileBottomNav
  //     (z-40). Without this, equal-z + later-in-DOM made the bottom tabs
  //     tap-through the overlay.
  //  3. Esc key closes the drawer.
  //  4. Pointer-events on the drawer's own buttons stop propagation into the
  //     page to defeat any accidental double-targets.
  //  5. AppShell also closes on every route change — redundant with this
  //     component's own listener, but the belt-and-suspenders catches both
  //     controlled and uncontrolled nav.
  if (mobileMode) {
    return (
      <>
        <MobileDrawerSideEffects open={!!mobileOpen} onClose={onMobileClose} />
        {/* Backdrop — z-50 so it covers the bottom nav */}
        {mobileOpen && (
          <div
            className="fixed inset-0 bg-black/40 z-50 transition-opacity"
            onClick={onMobileClose}
            aria-hidden="true"
          />
        )}
        <aside
          className={`bg-white flex flex-col h-screen fixed left-0 top-0 w-72 z-[60] shadow-xl transition-transform duration-300 ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
          aria-hidden={!mobileOpen}
          // When the drawer is closed, pointer-events-none keeps its
          // DOM out of the hit-test path so nothing in it can be
          // accidentally touched.
          style={{ pointerEvents: mobileOpen ? 'auto' : 'none' }}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-5">
            <h1 className="text-2xl font-black text-gray-900 tracking-tight">NEXGEN</h1>
            <button
              onClick={onMobileClose}
              className="p-2 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Nav */}
          <nav className="flex-1 overflow-y-auto px-3">
            {visibleItems.map((item, i) =>
              item.separator ? (
                <NavDivider key={`sep-${i}`} collapsed={false} />
              ) : item.sectionHeader ? (
                <NavSectionHeader
                  key={`sh-${i}`}
                  label={item.sectionHeader}
                  collapsed={false}
                />
              ) : (
                <NavItem key={`nav-${i}-${item.label}`} item={item} collapsed={false} />
              )
            )}
          </nav>

          {/* Footer with toggles */}
          <div className="py-4 border-t border-gray-100 px-5">
            <AudienceToggle collapsed={false} />
            <ViewModeToggle collapsed={false} />
          </div>
        </aside>
      </>
    )
  }

  // Desktop mode: standard sidebar
  return (
    <aside
      className={`bg-white border-r border-gray-200 flex flex-col h-screen fixed left-0 top-0 transition-all duration-300 z-40 ${
        collapsed ? 'w-16' : 'w-60'
      }`}
    >
      {/* Header */}
      <div className={`flex items-center py-6 ${collapsed ? 'justify-center px-3' : 'px-5'}`}>
        {!collapsed && (
          <h1 className="flex-1 text-center text-2xl font-black text-gray-900 tracking-tight">NEXGEN</h1>
        )}
        <button
          onClick={onToggle}
          className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <PanelLeftOpen className="w-5 h-5" />
          ) : (
            <PanelLeftClose className="w-5 h-5" />
          )}
        </button>
      </div>

      {/* Nav items */}
      <nav className={`flex-1 overflow-y-auto ${collapsed ? 'px-2' : 'px-3'}`}>
        {visibleItems.map((item, i) =>
          item.separator ? (
            <NavDivider key={`sep-${i}`} collapsed={collapsed} />
          ) : item.sectionHeader ? (
            <NavSectionHeader
              key={`sh-${i}`}
              label={item.sectionHeader}
              collapsed={collapsed}
            />
          ) : (
            <NavItem key={`nav-${i}-${item.label}`} item={item} collapsed={collapsed} />
          )
        )}
      </nav>

      {/* Footer with toggles */}
      <div className={`py-4 border-t border-gray-100 ${collapsed ? 'px-2' : 'px-5'}`}>
        <AudienceToggle collapsed={collapsed} />
        <ViewModeToggle collapsed={collapsed} />
      </div>
    </aside>
  )
}

// ─── MobileDrawerSideEffects ────────────────────────────────────────────────
// Headless helper that owns two cross-cutting behaviors for the mobile drawer:
//   - Body-scroll lock while open (prevents swipes on the page behind from
//     firing page-level actions).
//   - Esc key closes the drawer (parity with desktop modal behavior).
// Rendered once inside the mobile branch; renders nothing.
function MobileDrawerSideEffects({ open, onClose }) {
  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKey = (e) => {
      if (e.key === 'Escape' && onClose) onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKey)
    }
  }, [open, onClose])
  return null
}

