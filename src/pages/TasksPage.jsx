import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Activity,
  Clock3,
  Pause,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Loader2,
  Plus,
} from 'lucide-react'
import { useViewMode } from '../contexts/ViewModeContext'
import { useAuth } from '../contexts/AuthContext'
import { usePriorities } from '../hooks/usePriorities'
import { useTasks } from '../hooks/useTasks'

/**
 * Tasks home — redesigned 2026-12-09 around the mobile-first mockup
 * Roman shared:
 *   1. Welcome back header with the signed-in user's avatar
 *   2. Task Category — horizontal scroll of priority cards with a
 *      progress bar and completed/total count
 *   3. Task Overview — 4-tile status grid (In Process, Reviewing,
 *      On Hold, Complete). Reviewing and On Hold are placeholder
 *      buckets until a real `status` enum lands on public.tasks;
 *      they render honest zeros rather than fabricated counts.
 *   4. Selected category drills down into its task list below;
 *      tapping a task opens /targets/tasks/:id (TaskDetailPage).
 */

const STATUS_TILES = [
  { key: 'in_process', label: 'In Process', sublabel: 'Active today',     icon: Activity,     accent: 'blue'   },
  { key: 'reviewing',  label: 'Reviewing',  sublabel: 'Awaiting review',  icon: Clock3,       accent: 'purple' },
  { key: 'on_hold',    label: 'On Hold',    sublabel: 'Paused for later', icon: Pause,        accent: 'amber'  },
  { key: 'complete',   label: 'Complete',   sublabel: 'Wrapped up',       icon: CheckCircle2, accent: 'emerald'},
]

const STATUS_ACCENTS = {
  blue:    { cardBg: 'bg-gradient-to-br from-blue-50 to-blue-100/60',       border: 'border-blue-200/60',    num: 'text-blue-700',    chip: 'bg-white/80 text-blue-600',    ring: 'ring-blue-500' },
  purple:  { cardBg: 'bg-gradient-to-br from-purple-50 to-purple-100/60',   border: 'border-purple-200/60',  num: 'text-purple-700',  chip: 'bg-white/80 text-purple-600',  ring: 'ring-purple-500' },
  amber:   { cardBg: 'bg-gradient-to-br from-amber-50 to-amber-100/60',     border: 'border-amber-200/60',   num: 'text-amber-700',   chip: 'bg-white/80 text-amber-600',   ring: 'ring-amber-500' },
  emerald: { cardBg: 'bg-gradient-to-br from-emerald-50 to-emerald-100/60', border: 'border-emerald-200/60', num: 'text-emerald-700', chip: 'bg-white/80 text-emerald-600', ring: 'ring-emerald-500' },
}

export default function TasksPage() {
  const navigate = useNavigate()
  const { staff } = useAuth()
  const { mobileMode } = useViewMode()
  const { priorities, loading: prioritiesLoading } = usePriorities()
  const { tasks, loading: tasksLoading } = useTasks()

  const [selectedStatus, setSelectedStatus] = useState(null)   // 'in_process' | ... | null
  const [selectedPriority, setSelectedPriority] = useState(null) // priority.id | null

  const isLoading = prioritiesLoading || tasksLoading

  // Per-priority rollup: tasks grouped + completion stats.
  const prioRollups = useMemo(() => {
    return priorities.map((p) => {
      const list = tasks.filter((t) => t.priority_id === p.id)
      const done = list.filter((t) => t.is_completed).length
      const pct = list.length === 0 ? 0 : Math.round((done / list.length) * 100)
      return { priority: p, tasks: list, done, total: list.length, pct }
    })
  }, [priorities, tasks])

  // Status counts across all tasks. Reviewing / On Hold are 0 until we
  // add a real status column — intentionally honest rather than fake.
  const statusCounts = useMemo(() => {
    let inProc = 0, done = 0
    for (const t of tasks) {
      if (t.is_completed) done += 1
      else inProc += 1
    }
    return { in_process: inProc, reviewing: 0, on_hold: 0, complete: done }
  }, [tasks])

  // Which tasks the filter zone shows. Status filter + priority filter
  // can combine; if neither is set the zone is hidden.
  const filtered = useMemo(() => {
    if (!selectedStatus && !selectedPriority) return []
    let list = tasks
    if (selectedPriority) list = list.filter((t) => t.priority_id === selectedPriority)
    if (selectedStatus === 'in_process') list = list.filter((t) => !t.is_completed)
    if (selectedStatus === 'complete')   list = list.filter((t) =>  t.is_completed)
    if (selectedStatus === 'reviewing')  list = []
    if (selectedStatus === 'on_hold')    list = []
    return list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  }, [tasks, selectedStatus, selectedPriority])

  const greetingName = staff?.first_name || 'there'

  if (isLoading) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center">
        <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
      </div>
    )
  }

  return (
    <div className="space-y-7 relative">
      {/* Welcome header + New Task shortcut (desktop) */}
      <div className="flex items-center gap-3">
        <div
          className="w-12 h-12 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0 shadow-sm"
          style={{ backgroundColor: staff?.avatar_color || '#6b7280' }}
        >
          {(staff?.first_name?.[0] || '') + (staff?.last_name?.[0] || '')}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] uppercase tracking-wider font-bold text-gray-400">Welcome back</p>
          <p className="text-lg font-bold text-gray-900 truncate leading-tight">{greetingName}</p>
        </div>
        {/* Desktop-only inline button — mobile uses the FAB at the bottom */}
        {!mobileMode && (
          <button
            onClick={() => navigate('/targets/submit')}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            New Task
          </button>
        )}
      </div>

      {/* Task Category — horizontal scroll */}
      <section>
        <div className="flex items-end justify-between mb-3">
          <h2 className="text-base font-bold text-gray-900">Task Category</h2>
          <button
            className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            onClick={() => { setSelectedPriority(null); setSelectedStatus('in_process') }}
          >
            View All
          </button>
        </div>
        <div className="flex gap-3 overflow-x-auto -mx-4 px-4 pb-2 snap-x">
          {prioRollups.length === 0 ? (
            <EmptyCard note="No priorities yet. Create one on the Targets page." />
          ) : (
            prioRollups.map((r) => (
              <PriorityCard
                key={r.priority.id}
                rollup={r}
                active={selectedPriority === r.priority.id}
                onClick={() => {
                  setSelectedPriority(selectedPriority === r.priority.id ? null : r.priority.id)
                  setSelectedStatus(null)
                }}
              />
            ))
          )}
        </div>
      </section>

      {/* Task Overview — 4 status tiles */}
      <section>
        <div className="flex items-end justify-between mb-3">
          <h2 className="text-base font-bold text-gray-900">Task Overview</h2>
          {(selectedStatus || selectedPriority) && (
            <button
              className="text-xs font-semibold text-gray-500 hover:text-gray-700"
              onClick={() => { setSelectedStatus(null); setSelectedPriority(null) }}
            >
              Clear filter
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {STATUS_TILES.map((tile) => {
            const a = STATUS_ACCENTS[tile.accent]
            const Icon = tile.icon
            const count = statusCounts[tile.key]
            const active = selectedStatus === tile.key
            return (
              <button
                key={tile.key}
                onClick={() => {
                  setSelectedStatus(active ? null : tile.key)
                }}
                className={`${a.cardBg} ${a.border} rounded-2xl p-4 text-left border transition-all ${
                  active ? 'ring-2 ring-offset-2 ' + a.ring : 'hover:shadow-md shadow-sm'
                }`}
              >
                <div className="flex items-start justify-between mb-4">
                  <div className={`w-9 h-9 rounded-xl ${a.chip} flex items-center justify-center shadow-sm`}>
                    <Icon className="w-4.5 h-4.5" />
                  </div>
                  <span className={`text-2xl font-black tabular-nums ${a.num} leading-none`}>{count}</span>
                </div>
                <p className="text-sm font-bold text-gray-900 leading-tight">{tile.label}</p>
                <p className="text-[11px] text-gray-500 mt-0.5">{tile.sublabel}</p>
              </button>
            )
          })}
        </div>
      </section>

      {/* Filtered task list — only shows when a tile or category is selected */}
      {(selectedStatus || selectedPriority) && (
        <section>
          <div className="flex items-baseline justify-between mb-2">
            <h2 className="text-sm font-bold text-gray-900">
              {filterHeadline(selectedStatus, selectedPriority, prioRollups)}
            </h2>
            <span className="text-xs text-gray-400 tabular-nums">{filtered.length}</span>
          </div>
          {filtered.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-xl p-5 text-center">
              <ClipboardList className="w-5 h-5 text-gray-300 mx-auto mb-1.5" />
              <p className="text-xs text-gray-500">
                {selectedStatus === 'reviewing' || selectedStatus === 'on_hold'
                  ? `No tasks in ${STATUS_TILES.find((t) => t.key === selectedStatus)?.label} — these buckets start populating once tasks get an explicit status column.`
                  : 'No tasks match this filter.'}
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {filtered.map((t) => (
                <li key={t.id}>
                  <TaskRow
                    task={t}
                    priority={prioRollups.find((r) => r.priority.id === t.priority_id)?.priority}
                    onClick={() => navigate(`/targets/tasks/${t.id}`)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Default state when nothing is selected — show a hint */}
      {!selectedStatus && !selectedPriority && (
        <p className="text-center text-xs text-gray-400 italic">
          Tap a category or status tile above to see tasks.
        </p>
      )}

      {/* Mobile FAB — floats above the bottom nav. Routes to the existing
          submit page, which has the full task-creation form wired up. */}
      {mobileMode && (
        <button
          onClick={() => navigate('/targets/submit')}
          className="fixed right-4 z-30 inline-flex items-center gap-1.5 h-12 px-4 rounded-full bg-blue-600 text-white font-bold text-sm shadow-lg shadow-blue-600/30 active:bg-blue-700"
          style={{ bottom: 'calc(env(safe-area-inset-bottom) + 72px)' }}
          aria-label="New task"
        >
          <Plus className="w-5 h-5" />
          New Task
        </button>
      )}
    </div>
  )
}

// ─── Priority card (horizontal scroll) ───────────────────────────────────

function PriorityCard({ rollup, active, onClick }) {
  const { priority, done, total, pct } = rollup
  const color = priority.color || '#6366f1'
  return (
    <button
      onClick={onClick}
      className={`shrink-0 w-52 snap-start rounded-2xl p-4 text-left transition-all border shadow-sm ${
        active ? 'ring-2 ring-offset-2' : 'hover:shadow-md border-transparent'
      }`}
      style={{
        background: `linear-gradient(135deg, ${color}18 0%, ${color}0a 100%)`,
        borderColor: active ? color : undefined,
        ['--tw-ring-color']: color,
      }}
    >
      {/* Top row — priority chip + percentage */}
      <div className="flex items-center justify-between mb-3">
        <span
          className="inline-flex items-center justify-center text-[10px] font-black px-2 py-1 rounded-lg text-white tracking-wide shadow-sm"
          style={{ backgroundColor: color }}
        >
          {priority.code}
        </span>
        <span
          className="text-xs font-bold tabular-nums"
          style={{ color }}
        >
          {pct}%
        </span>
      </div>

      {/* Priority name */}
      <p className="text-sm font-bold text-gray-900 leading-snug line-clamp-2 min-h-[2.5rem] mb-3">
        {priority.name}
      </p>

      {/* Progress bar — thicker + rounded */}
      <div className="w-full h-2 rounded-full bg-white/80 overflow-hidden shadow-inner">
        <div
          className="h-full rounded-full transition-all"
          style={{
            width: `${pct}%`,
            background: `linear-gradient(90deg, ${color} 0%, ${color}cc 100%)`,
          }}
        />
      </div>

      {/* Count row */}
      <div className="flex items-center justify-between mt-2.5">
        <p className="text-[11px] font-semibold text-gray-600 tabular-nums">
          {done}/{total} tasks
        </p>
        <p className="text-[11px] text-gray-400">
          {total === 0 ? 'none yet' : done === total ? 'done' : 'in progress'}
        </p>
      </div>
    </button>
  )
}

// ─── Task row (filtered list) ────────────────────────────────────────────

function TaskRow({ task, priority, onClick }) {
  const done = task.is_completed
  const color = priority?.color || '#94a3b8'
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 bg-white border rounded-xl p-3 text-left hover:shadow-sm transition-shadow ${
        done ? 'border-gray-100 opacity-70' : 'border-gray-200'
      }`}
    >
      <span
        className="w-1 h-10 rounded-full shrink-0"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-semibold truncate ${done ? 'line-through text-gray-400' : 'text-gray-900'}`}>
          {task.task_number ? `${task.task_number}. ` : ''}{task.name}
        </p>
        <p className="text-[11px] text-gray-500 truncate">
          {task.owner ? `${task.owner} · ` : ''}{task.time_estimate || ''}
        </p>
      </div>
      <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
    </button>
  )
}

function EmptyCard({ note }) {
  return (
    <div className="shrink-0 w-full rounded-2xl border border-dashed border-gray-200 bg-gray-50 p-5 text-center">
      <p className="text-xs text-gray-500">{note}</p>
    </div>
  )
}

function filterHeadline(status, priId, rollups) {
  if (priId) {
    const p = rollups.find((r) => r.priority.id === priId)?.priority
    return p ? p.name : 'Tasks'
  }
  const tile = STATUS_TILES.find((t) => t.key === status)
  return tile ? tile.label : 'Tasks'
}
