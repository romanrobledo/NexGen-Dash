import { useMemo, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
  Trash2,
  Filter as FilterIcon,
  CalendarDays,
  Users as UsersIcon,
} from 'lucide-react'
import { useStaff } from '../hooks/useStaff'
import { useStaffSchedule } from '../hooks/useStaffSchedule'
import { useAuth } from '../contexts/AuthContext'

/**
 * StaffSchedulingPage — weekly shift planner (Agendrix-style).
 *
 * Layout
 *   ┌───────────────┬────────────────────────────────────────┐
 *   │ Filter rail   │ Toolbar: week nav, + Create, Today     │
 *   │  (positions)  ├──┬───┬───┬───┬───┬───┬───┬───┐         │
 *   │               │  │Mon│Tue│Wed│Thu│Fri│Sat│Sun│ Total   │
 *   │               ├──┼───┼───┼───┼───┼───┼───┼───┤─────────│
 *   │               │RH│   │   │8a─│   │   │   │   │   8 h   │
 *   │               │  │   │   │3p │   │   │   │   │         │
 *   │               ├──┼───┼───┼───┼───┼───┼───┼───┤─────────│
 *   │               │MM│   │   │   │   │   │   │   │   0 h   │
 *   └───────────────┴──┴───┴───┴───┴───┴───┴───┴───┴─────────┘
 *
 * On mobile the filter rail collapses behind a FilterIcon; the grid
 * drops to a single-day view (one column) with prev/next arrows on the
 * day header.
 */

const WEEKDAY_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const WEEKDAY_FULL  = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export default function StaffSchedulingPage() {
  const { staff: me } = useAuth()
  const { staff, loading: staffLoading } = useStaff()

  const [anchor, setAnchor] = useState(() => startOfWeek(new Date()))
  const [viewMode, setViewMode] = useState('week')   // 'week' | 'day'
  const [filterOpen, setFilterOpen] = useState(false)
  const [positionFilter, setPositionFilter] = useState(() => new Set())  // empty = all
  const [editing, setEditing] = useState(null) // { shift? , staffId?, date? }

  const [startDate, endDate] = useMemo(() => {
    const s = fmtDate(anchor)
    const e = fmtDate(addDays(anchor, viewMode === 'day' ? 0 : 6))
    return [s, e]
  }, [anchor, viewMode])

  const {
    positions,
    positionsById,
    shiftsByCell,
    loading: schedLoading,
    createShift,
    updateShift,
    deleteShift,
  } = useStaffSchedule({ startDate, endDate })

  // Only show active staff on the grid
  const scheduleableStaff = useMemo(
    () => (staff || []).filter((s) => (s.status || 'active') !== 'separated'),
    [staff]
  )

  const daysInView = useMemo(() => {
    const n = viewMode === 'day' ? 1 : 7
    return Array.from({ length: n }, (_, i) => addDays(anchor, i))
  }, [anchor, viewMode])

  const prev = () => setAnchor(addDays(anchor, viewMode === 'day' ? -1 : -7))
  const next = () => setAnchor(addDays(anchor, viewMode === 'day' ? 1  : 7))
  const goToday = () => setAnchor(viewMode === 'day' ? todayAtMidnight() : startOfWeek(new Date()))

  const togglePositionFilter = (id) => {
    setPositionFilter((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  const visibleShift = (s) => {
    if (positionFilter.size === 0) return true
    return positionFilter.has(s.position_id)
  }

  return (
    <div className="space-y-4">
      {/* Page header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-black text-gray-900 leading-tight">Staff Scheduling</h1>
            <p className="text-xs text-gray-500">
              Shifts, time off, and coverage for the week
            </p>
          </div>
        </div>
        <button
          onClick={() => setFilterOpen(true)}
          className="md:hidden inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-bold bg-white border border-gray-200 text-gray-700 shadow-sm"
        >
          <FilterIcon className="w-4 h-4" />
          Filters
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 bg-white border border-gray-200 rounded-xl p-2">
        <div className="flex items-center gap-1">
          <button
            onClick={prev}
            className="w-9 h-9 rounded-lg hover:bg-gray-100 text-gray-600 flex items-center justify-center"
            aria-label="Previous"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={goToday}
            className="h-9 px-3 rounded-lg text-xs font-bold text-gray-700 hover:bg-gray-100"
          >
            Today
          </button>
          <button
            onClick={next}
            className="w-9 h-9 rounded-lg hover:bg-gray-100 text-gray-600 flex items-center justify-center"
            aria-label="Next"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <div className="text-sm font-bold text-gray-900 tabular-nums">
          {formatRange(daysInView)}
        </div>
        <div className="ml-auto flex items-center gap-1">
          <div className="flex rounded-lg border border-gray-200 overflow-hidden text-xs font-bold">
            <button
              onClick={() => setViewMode('day')}
              className={`px-3 h-9 ${viewMode === 'day' ? 'bg-gray-900 text-white' : 'bg-white text-gray-700'}`}
            >
              Day
            </button>
            <button
              onClick={() => setViewMode('week')}
              className={`px-3 h-9 ${viewMode === 'week' ? 'bg-gray-900 text-white' : 'bg-white text-gray-700'}`}
            >
              Week
            </button>
          </div>
          <button
            onClick={() => setEditing({ staffId: null, date: fmtDate(anchor) })}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            New Shift
          </button>
        </div>
      </div>

      {/* Body: optional filter rail + grid */}
      <div className="flex gap-4">
        {/* Desktop filter rail */}
        <aside className="hidden md:block w-56 shrink-0">
          <FilterPanel
            positions={positions}
            selected={positionFilter}
            onToggle={togglePositionFilter}
          />
        </aside>

        {/* Grid */}
        <div className="flex-1 min-w-0 bg-white border border-gray-200 rounded-xl overflow-hidden">
          {staffLoading || schedLoading ? (
            <div className="p-10 text-center text-sm text-gray-400">Loading the schedule…</div>
          ) : scheduleableStaff.length === 0 ? (
            <div className="p-10 text-center text-sm text-gray-400">
              No active staff yet. Add staff from Staff Management to start scheduling.
            </div>
          ) : (
            <ScheduleGrid
              days={daysInView}
              staffList={scheduleableStaff}
              shiftsByCell={shiftsByCell}
              positionsById={positionsById}
              visibleShift={visibleShift}
              onCellTap={(staffId, date) => setEditing({ staffId, date })}
              onShiftTap={(shift) => setEditing({ shift })}
            />
          )}
        </div>
      </div>

      {/* Mobile filter sheet */}
      {filterOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/40 z-40"
            onClick={() => setFilterOpen(false)}
          />
          <div className="fixed left-0 right-0 bottom-0 z-50 bg-white rounded-t-2xl shadow-2xl p-4 max-h-[75vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-bold text-gray-900">Filters</h2>
              <button
                onClick={() => setFilterOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-gray-100 text-gray-500 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <FilterPanel
              positions={positions}
              selected={positionFilter}
              onToggle={togglePositionFilter}
            />
          </div>
        </>
      )}

      {/* Shift editor modal */}
      {editing && (
        <ShiftEditor
          editing={editing}
          staffList={scheduleableStaff}
          positions={positions}
          currentUserId={me?.id}
          onClose={() => setEditing(null)}
          onCreate={async (payload) => {
            const { error } = await createShift(payload)
            if (!error) setEditing(null)
            return { error }
          }}
          onUpdate={async (id, patch) => {
            const { error } = await updateShift(id, patch)
            if (!error) setEditing(null)
            return { error }
          }}
          onDelete={async (id) => {
            const { error } = await deleteShift(id)
            if (!error) setEditing(null)
            return { error }
          }}
        />
      )}
    </div>
  )
}

// ─── Filter panel ───────────────────────────────────────────────────────────

function FilterPanel({ positions, selected, onToggle }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4">
      <h3 className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-3">
        Positions
      </h3>
      {positions.length === 0 ? (
        <p className="text-xs text-gray-400">No positions defined.</p>
      ) : (
        <ul className="space-y-2">
          {positions.map((p) => {
            const active = selected.has(p.id)
            return (
              <li key={p.id}>
                <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => onToggle(p.id)}
                    className="rounded"
                  />
                  <span
                    className="w-3 h-3 rounded-full inline-block"
                    style={{ backgroundColor: p.color }}
                    aria-hidden="true"
                  />
                  <span className="text-gray-700">{p.name}</span>
                </label>
              </li>
            )
          })}
        </ul>
      )}
      <p className="text-[11px] text-gray-400 mt-3">
        {selected.size === 0 ? 'Showing all positions.' : `Filter: ${selected.size} selected`}
      </p>
    </div>
  )
}

// ─── Grid ───────────────────────────────────────────────────────────────────

function ScheduleGrid({ days, staffList, shiftsByCell, positionsById, visibleShift, onCellTap, onShiftTap }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-gray-50 border-b border-gray-200">
            <th className="sticky left-0 bg-gray-50 text-left px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-gray-500 w-44 min-w-44 border-r border-gray-200">
              <span className="inline-flex items-center gap-1.5"><UsersIcon className="w-3.5 h-3.5" /> Staff</span>
            </th>
            {days.map((d) => {
              const isToday = isSameDate(d, new Date())
              return (
                <th
                  key={d.toISOString()}
                  className="px-2 py-2 text-center min-w-[7rem] border-r border-gray-200 last:border-r-0"
                >
                  <div className={`text-[10px] font-bold uppercase tracking-wider ${isToday ? 'text-indigo-600' : 'text-gray-500'}`}>
                    {WEEKDAY_FULL[d.getDay()]}
                  </div>
                  <div className={`text-sm font-bold tabular-nums ${isToday ? 'text-indigo-600' : 'text-gray-900'}`}>
                    {d.getDate()}
                  </div>
                </th>
              )
            })}
            <th className="px-3 py-2 text-right text-[10px] font-bold uppercase tracking-wider text-gray-500 w-20 border-l border-gray-200">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {staffList.map((s) => {
            let weeklyMinutes = 0
            const cells = days.map((d) => {
              const key = `${s.id}:${fmtDate(d)}`
              const list = (shiftsByCell.get(key) || []).filter(visibleShift)
              weeklyMinutes += list.reduce((sum, sh) => sum + minutesBetween(sh.start_at, sh.end_at) - (sh.break_minutes || 0), 0)
              return { d, list }
            })
            return (
              <tr key={s.id} className="border-b border-gray-100 last:border-b-0 hover:bg-gray-50/60">
                <td className="sticky left-0 bg-white px-3 py-2 border-r border-gray-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center text-white text-[11px] font-bold shrink-0"
                      style={{ backgroundColor: s.avatar_color || '#6b7280' }}
                    >
                      {(s.first_name?.[0] || '') + (s.last_name?.[0] || '')}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-gray-900 truncate leading-tight">
                        {s.first_name} {s.last_name?.[0]}.
                      </p>
                      <p className="text-[10px] text-gray-400 truncate">{s.role || '—'}</p>
                    </div>
                  </div>
                </td>
                {cells.map(({ d, list }) => (
                  <td
                    key={d.toISOString()}
                    className="align-top p-1.5 border-r border-gray-100 last:border-r-0"
                  >
                    <div className="space-y-1.5">
                      {list.map((sh) => (
                        <ShiftChip
                          key={sh.id}
                          shift={sh}
                          position={positionsById.get(sh.position_id)}
                          onClick={() => onShiftTap(sh)}
                        />
                      ))}
                      <button
                        onClick={() => onCellTap(s.id, fmtDate(d))}
                        className="w-full h-6 rounded-md border border-dashed border-gray-200 text-gray-300 hover:text-indigo-600 hover:border-indigo-300 text-xs flex items-center justify-center transition-colors"
                        aria-label="Add shift"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                ))}
                <td className="px-3 py-2 text-right text-xs font-bold tabular-nums text-gray-700 border-l border-gray-100">
                  {formatHours(weeklyMinutes)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function ShiftChip({ shift, position, onClick }) {
  const color = position?.color || '#6366f1'
  return (
    <button
      onClick={onClick}
      className="w-full text-left rounded-md px-2 py-1.5 text-[11px] leading-tight shadow-sm hover:shadow transition-shadow border-l-4"
      style={{
        backgroundColor: color + '18',
        borderLeftColor: color,
      }}
    >
      <div className="font-bold text-gray-900 tabular-nums">
        {formatClock(shift.start_at)}–{formatClock(shift.end_at)}
      </div>
      <div className="text-gray-600 truncate" style={{ color }}>
        {position?.name || 'Unassigned'}
      </div>
      {shift.break_minutes > 0 && (
        <div className="text-[10px] text-gray-400">{shift.break_minutes}m break</div>
      )}
    </button>
  )
}

// ─── Shift editor ───────────────────────────────────────────────────────────

function ShiftEditor({
  editing, staffList, positions, currentUserId,
  onClose, onCreate, onUpdate, onDelete,
}) {
  const existing = editing.shift
  const defaultStart = existing
    ? toLocalInput(existing.start_at)
    : (editing.date || fmtDate(new Date())) + 'T09:00'
  const defaultEnd = existing
    ? toLocalInput(existing.end_at)
    : (editing.date || fmtDate(new Date())) + 'T17:00'

  const [staffId, setStaffId] = useState(existing?.staff_id ?? editing.staffId ?? staffList[0]?.id ?? null)
  const [positionId, setPositionId] = useState(existing?.position_id ?? positions[0]?.id ?? null)
  const [startStr, setStartStr] = useState(defaultStart)
  const [endStr, setEndStr] = useState(defaultEnd)
  const [breakMin, setBreakMin] = useState(existing?.break_minutes ?? 0)
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [submitting, setSubmitting] = useState(false)
  const [err, setErr] = useState(null)

  const save = async () => {
    setSubmitting(true); setErr(null)
    const payload = {
      staff_id: staffId,
      position_id: positionId,
      start_at: new Date(startStr).toISOString(),
      end_at: new Date(endStr).toISOString(),
      break_minutes: Number(breakMin) || 0,
      notes: notes || null,
    }
    const result = existing
      ? await onUpdate(existing.id, payload)
      : await onCreate({ ...payload, created_by: currentUserId })
    if (result?.error) {
      setErr(result.error.message || 'Could not save shift')
      setSubmitting(false)
    }
  }

  const remove = async () => {
    if (!existing) return
    if (!confirm('Delete this shift?')) return
    setSubmitting(true)
    const result = await onDelete(existing.id)
    if (result?.error) {
      setErr(result.error.message || 'Could not delete')
      setSubmitting(false)
    }
  }

  return (
    <>
      <div className="fixed inset-0 bg-black/40 z-40" onClick={onClose} />
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-md bg-white rounded-2xl shadow-2xl p-5 mx-4">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-gray-900">
            {existing ? 'Edit shift' : 'New shift'}
          </h2>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-gray-100 text-gray-500 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <Field label="Employee">
            <select
              value={staffId || ''}
              onChange={(e) => setStaffId(e.target.value || null)}
              className="w-full h-10 px-3 rounded-lg border border-gray-200 text-sm bg-white"
            >
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.first_name} {s.last_name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Position">
            <select
              value={positionId || ''}
              onChange={(e) => setPositionId(e.target.value || null)}
              className="w-full h-10 px-3 rounded-lg border border-gray-200 text-sm bg-white"
            >
              {positions.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts">
              <input
                type="datetime-local"
                value={startStr}
                onChange={(e) => setStartStr(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-gray-200 text-sm"
              />
            </Field>
            <Field label="Ends">
              <input
                type="datetime-local"
                value={endStr}
                onChange={(e) => setEndStr(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-gray-200 text-sm"
              />
            </Field>
          </div>

          <Field label="Unpaid break (minutes)">
            <input
              type="number"
              min="0"
              step="5"
              value={breakMin}
              onChange={(e) => setBreakMin(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-gray-200 text-sm"
            />
          </Field>

          <Field label="Notes (optional)">
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm"
              placeholder="e.g. covering Alexa's lunch block"
            />
          </Field>

          {err && (
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg p-2">
              {err}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 mt-5">
          {existing && (
            <button
              onClick={remove}
              disabled={submitting}
              className="inline-flex items-center gap-1.5 h-10 px-3 rounded-lg text-xs font-bold text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="w-4 h-4" />
              Delete
            </button>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={onClose}
              disabled={submitting}
              className="h-10 px-4 rounded-lg text-xs font-bold text-gray-700 hover:bg-gray-100"
            >
              Cancel
            </button>
            <button
              onClick={save}
              disabled={submitting || !staffId}
              className="h-10 px-4 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? 'Saving…' : existing ? 'Save' : 'Create'}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1 block">{label}</span>
      {children}
    </label>
  )
}

// ─── Date helpers ───────────────────────────────────────────────────────────

function startOfWeek(d) {
  const dt = new Date(d)
  dt.setHours(0, 0, 0, 0)
  const day = dt.getDay()  // 0 = Sun; week starts Sunday to match US scheduling convention
  dt.setDate(dt.getDate() - day)
  return dt
}

function todayAtMidnight() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

function addDays(d, n) {
  const dt = new Date(d)
  dt.setDate(dt.getDate() + n)
  return dt
}

function fmtDate(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}

function isSameDate(a, b) {
  return a.getFullYear() === b.getFullYear()
      && a.getMonth() === b.getMonth()
      && a.getDate() === b.getDate()
}

function formatRange(days) {
  if (days.length === 1) {
    return days[0].toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })
  }
  const first = days[0]
  const last = days[days.length - 1]
  const sameMonth = first.getMonth() === last.getMonth()
  const monthFirst = first.toLocaleDateString(undefined, { month: 'short' })
  const monthLast  = last.toLocaleDateString(undefined, { month: 'short' })
  const year = last.getFullYear()
  return sameMonth
    ? `${monthFirst} ${first.getDate()}–${last.getDate()}, ${year}`
    : `${monthFirst} ${first.getDate()} – ${monthLast} ${last.getDate()}, ${year}`
}

function formatClock(iso) {
  const d = new Date(iso)
  let h = d.getHours()
  const m = d.getMinutes()
  const suffix = h >= 12 ? 'p' : 'a'
  h = h % 12 || 12
  return m === 0 ? `${h}${suffix}` : `${h}:${String(m).padStart(2, '0')}${suffix}`
}

function formatHours(mins) {
  if (!mins) return '—'
  const h = mins / 60
  return `${h.toFixed(h % 1 === 0 ? 0 : 1)}h`
}

function minutesBetween(startIso, endIso) {
  return Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000)
}

function toLocalInput(iso) {
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
