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
} from 'lucide-react'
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
  { key: 'in_process', label: 'In Process', icon: Activity,     accent: 'blue'   },
  { key: 'reviewing',  label: 'Reviewing',  icon: Clock3,       accent: 'purple' },
  { key: 'on_hold',    label: 'On Hold',    icon: Pause,        accent: 'amber'  },
  { key: 'complete',   label: 'Complete',   icon: CheckCircle2, accent: 'emerald'},
]

const STATUS_ACCENTS = {
  blue:    { card: 'bg-blue-50 border-blue-100',       text: 'text-blue-700',    icon: 'text-blue-500',    dot: 'bg-blue-500'    },
  purple:  { card: 'bg-purple-50 border-purple-100',   text: 'text-purple-700',  icon: 'text-purple-500',  dot: 'bg-purple-500'  },
  amber:   { card: 'bg-amber-50 border-amber-100',     text: 'text-amber-700',   icon: 'text-amber-500',   dot: 'bg-amber-500'   },
  emerald: { card: 'bg-emerald-50 border-emerald-100', text: 'text-emerald-700', icon: 'text-emerald-500', dot: 'bg-emerald-500' },
}

export default function TasksPage() {
  const navigate = useNavigate()
  const { staff } = useAuth()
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
    <div className="space-y-6">
      {/* Welcome header */}
      <div className="flex items-center gap-3">
        <div
          className="w-11 h-11 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0"
          style={{ backgroundColor: staff?.avatar_color || '#6b7280' }}
        >
          {(staff?.first_name?.[0] || '') + (staff?.last_name?.[0] || '')}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold text-gray-900 truncate">{greetingName}</p>
          <p className="text-xs text-gray-400">Welcome back</p>
        </div>
      </div>

      {/* Task Category — horizontal scroll */}
      <section>
        <div className="flex items-baseline justify-between mb-2">
          <h2 className="text-sm font-bold text-gray-900">Task Category</h2>
          <button
            className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            onClick={() => { setSelectedPriority(null); setSelectedStatus('in_process') }}
          >
            View All
          </button>
        </div>
        <div className="flex gap-3 overflow-x-auto -mx-4 px-4 pb-1 snap-x">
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
        <div className="flex items-baseline justify-between mb-2">
          <h2 className="text-sm font-bold text-gray-900">Task Overview</h2>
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
                className={`${a.card} rounded-2xl p-4 text-left border transition-shadow ${
                  active ? 'ring-2 ring-offset-1 ring-current ' + a.text : 'hover:shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <Icon className={`w-5 h-5 ${a.icon}`} />
                  <span className={`text-xl font-bold tabular-nums ${a.text}`}>{count}</span>
                </div>
                <p className="text-sm font-bold text-gray-900">{tile.label}</p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  {tile.key === 'in_process' && 'tasks active today'}
                  {tile.key === 'reviewing'  && 'awaiting review'}
                  {tile.key === 'on_hold'    && 'paused for later'}
                  {tile.key === 'complete'   && 'wrapped up'}
                </p>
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
      className={`shrink-0 w-56 snap-start rounded-2xl p-4 text-left border-2 transition-all ${
        active ? 'border-current' : 'border-transparent'
      }`}
      style={{ backgroundColor: color + '14', color }}
    >
      <div className="flex items-center justify-between mb-1">
        <span
          className="inline-flex items-center justify-center text-[11px] font-bold px-2 py-0.5 rounded-md text-white"
          style={{ backgroundColor: color }}
        >
          {priority.code}
        </span>
        <span className="text-xs font-semibold text-gray-700 tabular-nums">{pct}%</span>
      </div>
      <p className="text-sm font-bold text-gray-900 leading-snug line-clamp-2 mb-2">
        {priority.name}
      </p>
      {/* Progress bar */}
      <div className="w-full h-1.5 rounded-full bg-white/70 overflow-hidden">
        <div
          className="h-full rounded-full"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
      <p className="text-[11px] text-gray-500 mt-2">
        {done} of {total} tasks done
      </p>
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
