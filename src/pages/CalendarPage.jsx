import { useMemo, useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  CalendarDays,
  Users,
  UserPlus,
  Home as HomeIcon,
  ChevronLeft,
  ChevronRight,
  Info,
  Loader2,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useViewMode } from '../contexts/ViewModeContext'

/**
 * Calendar — `/calendar`. Admin-oriented per Roman 2026-12-09: three
 * toggles across the top (Staff Scheduling, Candidate Interviews, Tours
 * & Enrollment), a month grid with event dots, and an upcoming-events
 * list below.
 *
 * Data sources per tab:
 *   - Staff Scheduling   → no DB table yet; renders a "coming soon"
 *                           empty state so the surface exists for the
 *                           future schema without faking data.
 *   - Candidate Interviews → public.interviews (scheduled_at + name).
 *   - Tours & Enrollment  → public.tours (scheduled_at) + public
 *                            .enrollments (start_date / created_at) in
 *                            one merged stream.
 */

const TABS = [
  { key: 'staff',       label: 'Staff Scheduling',     short: 'Staff',       icon: Users,     accent: 'emerald' },
  { key: 'interviews',  label: 'Candidate Interviews', short: 'Interviews',  icon: UserPlus,  accent: 'indigo'  },
  { key: 'tours',       label: 'Tours & Enrollment',   short: 'Tours',       icon: HomeIcon,  accent: 'amber'   },
]

const ACCENTS = {
  emerald: { chipBg: 'bg-emerald-50',  chipText: 'text-emerald-700',  dot: 'bg-emerald-500',  activeBorder: 'border-emerald-500 bg-emerald-50 text-emerald-700' },
  indigo:  { chipBg: 'bg-indigo-50',   chipText: 'text-indigo-700',   dot: 'bg-indigo-500',   activeBorder: 'border-indigo-500 bg-indigo-50 text-indigo-700' },
  amber:   { chipBg: 'bg-amber-50',    chipText: 'text-amber-700',    dot: 'bg-amber-500',    activeBorder: 'border-amber-500 bg-amber-50 text-amber-700' },
}

export default function CalendarPage() {
  const { mobileMode } = useViewMode()
  const [searchParams, setSearchParams] = useSearchParams()

  const initialTab = TABS.some((t) => t.key === searchParams.get('tab'))
    ? searchParams.get('tab')
    : TABS[0].key
  const [activeKey, setActiveKey] = useState(initialTab)
  const active = TABS.find((t) => t.key === activeKey) || TABS[0]
  const accent = ACCENTS[active.accent]

  function switchTab(key) {
    setActiveKey(key)
    setSearchParams(key === TABS[0].key ? {} : { tab: key }, { replace: true })
  }

  // Which month is on screen. Start-of-month anchor.
  const [anchor, setAnchor] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })

  const { events, loading, error, emptyNote } = useCalendarEvents(active.key, anchor)

  const monthGrid = useMemo(() => buildMonthGrid(anchor, events), [anchor, events])

  const upcoming = useMemo(() => {
    const now = Date.now()
    return events
      .filter((e) => e.date.getTime() >= now - 36e5) // include today
      .sort((a, b) => a.date - b.date)
      .slice(0, 10)
  }, [events])

  const monthLabel = anchor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  const shiftMonth = (delta) => {
    setAnchor((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1))
  }
  const goToToday = () => {
    const d = new Date()
    setAnchor(new Date(d.getFullYear(), d.getMonth(), 1))
  }

  return (
    <div>
      {/* Header */}
      <div className="mb-5 flex items-start gap-3">
        <div className="w-12 h-12 rounded-2xl bg-indigo-600 flex items-center justify-center shrink-0">
          <CalendarDays className="w-6 h-6 text-white" />
        </div>
        <div className="min-w-0">
          <h1 className={`font-bold text-gray-900 ${mobileMode ? 'text-xl' : 'text-2xl'}`}>Calendar</h1>
          <p className="text-sm text-gray-500">
            Toggle a view to see what's on the schedule.
          </p>
        </div>
      </div>

      {/* Tab toggle — three pills across. On mobile they wrap but stay
          tappable; on desktop they lay out on a single row. */}
      <div className="grid grid-cols-3 gap-2 mb-4">
        {TABS.map((tab) => {
          const Icon = tab.icon
          const isActive = tab.key === activeKey
          const a = ACCENTS[tab.accent]
          return (
            <button
              key={tab.key}
              onClick={() => switchTab(tab.key)}
              className={`flex flex-col items-center gap-1 px-2 py-3 rounded-xl border-2 transition-colors ${
                isActive ? a.activeBorder : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] font-semibold text-center leading-tight">
                {mobileMode ? tab.short : tab.label}
              </span>
            </button>
          )
        })}
      </div>

      {/* Month controls */}
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-base font-bold text-gray-900">{monthLabel}</h2>
        <div className="flex items-center gap-1">
          <button
            onClick={() => shiftMonth(-1)}
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={goToToday}
            className="px-2.5 py-1 rounded-lg text-xs font-semibold text-gray-700 bg-white border border-gray-200 hover:bg-gray-50"
          >
            Today
          </button>
          <button
            onClick={() => shiftMonth(1)}
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100"
            aria-label="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Month grid */}
      <div className="bg-white border border-gray-200 rounded-2xl p-3 mb-4">
        <div className="grid grid-cols-7 gap-1 mb-1">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <div key={i} className="text-center text-[10px] uppercase tracking-wider font-bold text-gray-400 py-1">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {monthGrid.map((cell) => (
            <DayCell key={cell.key} cell={cell} dotClass={accent.dot} />
          ))}
        </div>
      </div>

      {/* Upcoming list */}
      <div className="bg-white border border-gray-200 rounded-2xl p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-[11px] uppercase tracking-wider font-bold text-gray-500">
            Upcoming — {active.label}
          </p>
          {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-gray-300" />}
        </div>
        {error ? (
          <div className="text-sm text-red-600">Couldn't load events — {error}</div>
        ) : emptyNote && upcoming.length === 0 ? (
          <div className="flex items-start gap-2.5 bg-gray-50 border border-gray-100 rounded-lg p-3">
            <Info className="w-4 h-4 text-gray-400 shrink-0 mt-0.5" />
            <p className="text-xs text-gray-500 leading-relaxed">{emptyNote}</p>
          </div>
        ) : upcoming.length === 0 ? (
          <p className="text-xs text-gray-400 italic">
            Nothing on the calendar for {active.label.toLowerCase()} in the near future.
          </p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {upcoming.map((e) => (
              <li key={e.id} className="py-2.5 flex items-start gap-3">
                <div className={`w-2 h-2 rounded-full ${accent.dot} mt-1.5 shrink-0`} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-gray-900 truncate">{e.title}</p>
                  <p className="text-xs text-gray-500">
                    {e.date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                    {' · '}
                    {e.date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                    {e.subtitle ? ` · ${e.subtitle}` : ''}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

// ─── Day cell ────────────────────────────────────────────────────────────

function DayCell({ cell, dotClass }) {
  const { date, isCurrentMonth, isToday, events } = cell
  const dots = Math.min(events.length, 3)
  return (
    <div
      className={`aspect-square rounded-lg border p-1 flex flex-col items-center justify-center text-[11px] ${
        isToday
          ? 'border-indigo-500 bg-indigo-50 text-indigo-700 font-bold'
          : isCurrentMonth
            ? 'border-gray-100 text-gray-800'
            : 'border-transparent text-gray-300'
      }`}
    >
      <div className="leading-none">{date.getDate()}</div>
      {dots > 0 && (
        <div className="flex gap-0.5 mt-1">
          {Array.from({ length: dots }).map((_, i) => (
            <span key={i} className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Events hook (per tab) ───────────────────────────────────────────────

function useCalendarEvents(tabKey, anchor) {
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [emptyNote, setEmptyNote] = useState(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      setEmptyNote(null)
      try {
        const rangeStart = new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1).toISOString()
        const rangeEnd = new Date(anchor.getFullYear(), anchor.getMonth() + 2, 1).toISOString()
        if (tabKey === 'staff') {
          // No staff_schedule table yet — surface the gap as an empty
          // state rather than a 404. When the schema lands, swap this
          // branch for a real supabase query.
          setEvents([])
          setEmptyNote(
            "Staff scheduling data hasn't been wired to the database yet. Once there's a schedule table, shifts, PTO, and training days will appear here."
          )
        } else if (tabKey === 'interviews') {
          const { data, error: err } = await supabase
            .from('interviews')
            .select('id, scheduled_at, status, candidate_name, first_name, last_name, role')
            .gte('scheduled_at', rangeStart)
            .lt('scheduled_at', rangeEnd)
            .order('scheduled_at', { ascending: true })
          if (err) {
            if (String(err.code) === '42P01') {
              setEvents([])
              setEmptyNote('No interviews table in the database yet.')
            } else throw err
          } else {
            setEvents(
              (data || [])
                .filter((r) => r.scheduled_at)
                .map((r) => ({
                  id: r.id,
                  date: new Date(r.scheduled_at),
                  title:
                    r.candidate_name ||
                    [r.first_name, r.last_name].filter(Boolean).join(' ') ||
                    'Candidate interview',
                  subtitle: r.role || r.status || undefined,
                }))
            )
          }
        } else if (tabKey === 'tours') {
          const [toursRes, enrollRes] = await Promise.all([
            supabase
              .from('tours')
              .select('id, scheduled_at, status, name, first_name, last_name')
              .gte('scheduled_at', rangeStart)
              .lt('scheduled_at', rangeEnd)
              .order('scheduled_at', { ascending: true }),
            supabase
              .from('enrollments')
              .select('id, start_date, created_at, child_name, parent_name, first_name, last_name')
              .gte('created_at', rangeStart)
              .lt('created_at', rangeEnd)
              .order('created_at', { ascending: true }),
          ])
          const merged = []
          if (toursRes.data) {
            for (const r of toursRes.data) {
              if (!r.scheduled_at) continue
              merged.push({
                id: `tour:${r.id}`,
                date: new Date(r.scheduled_at),
                title:
                  r.name ||
                  [r.first_name, r.last_name].filter(Boolean).join(' ') ||
                  'Tour',
                subtitle: r.status ? `Tour · ${r.status}` : 'Tour',
              })
            }
          }
          if (enrollRes.data) {
            for (const r of enrollRes.data) {
              const when = r.start_date || r.created_at
              if (!when) continue
              merged.push({
                id: `enr:${r.id}`,
                date: new Date(when),
                title:
                  r.child_name ||
                  r.parent_name ||
                  [r.first_name, r.last_name].filter(Boolean).join(' ') ||
                  'Enrollment',
                subtitle: 'New enrollment',
              })
            }
          }
          setEvents(merged)
        }
      } catch (err) {
        if (!cancelled) setError(err.message || String(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [tabKey, anchor])

  return { events, loading, error, emptyNote }
}

// ─── Month grid builder ──────────────────────────────────────────────────

function buildMonthGrid(anchor, events) {
  const year = anchor.getFullYear()
  const month = anchor.getMonth()
  const firstOfMonth = new Date(year, month, 1)
  const startDay = firstOfMonth.getDay() // 0 = Sun
  const gridStart = new Date(year, month, 1 - startDay)

  const today = new Date()
  today.setHours(0, 0, 0, 0)

  // Bucket events by yyyy-mm-dd for O(1) lookup per cell.
  const byDay = new Map()
  for (const e of events) {
    const k = isoDay(e.date)
    if (!byDay.has(k)) byDay.set(k, [])
    byDay.get(k).push(e)
  }

  const cells = []
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i)
    const key = isoDay(d)
    cells.push({
      key,
      date: d,
      isCurrentMonth: d.getMonth() === month,
      isToday: d.getTime() === today.getTime(),
      events: byDay.get(key) || [],
    })
  }
  return cells
}

function isoDay(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
