import { useMemo, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Clock,
  User2,
  Pencil,
  ExternalLink,
  Loader2,
  AlertCircle,
  FileText,
} from 'lucide-react'
import { useTasks } from '../hooks/useTasks'
import { usePriorities } from '../hooks/usePriorities'
import { useTargetTaskMutations } from '../hooks/useTargetTaskMutations'

/**
 * TaskDetailPage — `/targets/tasks/:id`. Detail-only surface for a
 * single execution task. Modeled on the "Task Detail" mockup Roman
 * shared 2026-12-09:
 *   - Back button + title at top
 *   - Priority / status chips
 *   - Owner strip
 *   - Objective (project description)
 *   - Tools / tags
 *   - Action Steps checklist (uses task.steps array; completion is
 *     stored in localStorage until a real subtasks table exists)
 *   - Founder notes + cross-links if present
 *
 * Writes that matter (marking the whole task done) still go through
 * useTargetTaskMutations so the main list stays in sync.
 */

export default function TaskDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { tasks, loading: tasksLoading, refetch } = useTasks()
  const { priorities, loading: prioritiesLoading } = usePriorities()
  const { toggleTaskCompletion, saving } = useTargetTaskMutations()

  const task = useMemo(() => tasks.find((t) => t.id === id), [tasks, id])
  const priority = useMemo(
    () => priorities.find((p) => p.id === task?.priority_id),
    [priorities, task]
  )

  if (tasksLoading || prioritiesLoading) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center">
        <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
      </div>
    )
  }

  if (!task) {
    return (
      <div className="space-y-4">
        <BackButton onClick={() => navigate('/targets/tasks')} />
        <div className="bg-white border border-gray-200 rounded-2xl p-6 text-center">
          <AlertCircle className="w-6 h-6 text-gray-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-gray-900">Task not found</p>
          <p className="text-xs text-gray-500 mt-1">It may have been deleted or the link is out of date.</p>
        </div>
      </div>
    )
  }

  const done = task.is_completed
  const color = priority?.color || '#6366f1'
  const steps = Array.isArray(task.steps) ? task.steps : []
  const tools = Array.isArray(task.tools) ? task.tools : []
  const notes = Array.isArray(task.notes) ? task.notes : []
  const crossLinks = Array.isArray(task.cross_links) ? task.cross_links : []

  async function handleToggle() {
    if (saving) return
    await toggleTaskCompletion(task.id, task.is_completed)
    refetch()
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <BackButton onClick={() => navigate('/targets/tasks')} />
        <button
          onClick={handleToggle}
          disabled={saving}
          className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold ${
            done
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'bg-blue-600 text-white hover:bg-blue-700'
          }`}
        >
          {done ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
          {done ? 'Completed' : 'Mark complete'}
        </button>
      </div>

      {/* Title + status chips */}
      <div>
        <p className="text-[10px] uppercase tracking-wider font-bold text-gray-400 mb-1">
          Task Detail
        </p>
        <h1 className={`text-xl font-bold leading-snug ${done ? 'text-gray-400 line-through' : 'text-gray-900'}`}>
          {task.task_number ? `${task.task_number}. ` : ''}{task.name}
        </h1>
        <div className="flex flex-wrap items-center gap-2 mt-2">
          {priority && (
            <span
              className="inline-flex items-center text-[11px] font-bold px-2 py-0.5 rounded-md text-white"
              style={{ backgroundColor: color }}
            >
              {priority.code} · {priority.name}
            </span>
          )}
          {task.timeline && (
            <span className="inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 border border-gray-200">
              {task.timeline}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
              done
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-blue-50 text-blue-700 border-blue-200'
            }`}
          >
            {done ? <CheckCircle2 className="w-3 h-3" /> : <Circle className="w-3 h-3" />}
            {done ? 'Complete' : 'In Process'}
          </span>
        </div>
      </div>

      {/* Owner strip */}
      {(task.owner || task.time_estimate) && (
        <div className="bg-white border border-gray-200 rounded-2xl p-4 flex items-center gap-4 flex-wrap">
          {task.owner && (
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold">
                {initialsOf(task.owner)}
              </div>
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider font-bold text-gray-400">Owner</p>
                <p className="text-sm font-semibold text-gray-900 truncate">
                  <User2 className="inline w-3 h-3 mr-1 text-gray-400" />
                  {task.owner}
                </p>
              </div>
            </div>
          )}
          {task.time_estimate && (
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider font-bold text-gray-400">Time Estimate</p>
                <p className="text-sm font-semibold text-gray-900">{task.time_estimate}</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Objective / description */}
      {task.objective && (
        <section className="bg-white border border-gray-200 rounded-2xl p-4">
          <p className="text-[10px] uppercase tracking-wider font-bold text-gray-400 mb-2">
            Description
          </p>
          <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
            {task.objective}
          </p>
          {task.owner_note && (
            <div className="mt-3 flex items-start gap-2 bg-amber-50 border border-amber-100 rounded-lg p-2.5">
              <Pencil className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-800">{task.owner_note}</p>
            </div>
          )}
        </section>
      )}

      {/* Tools */}
      {tools.length > 0 && (
        <section className="bg-white border border-gray-200 rounded-2xl p-4">
          <p className="text-[10px] uppercase tracking-wider font-bold text-gray-400 mb-2">
            Tools
          </p>
          <div className="flex flex-wrap gap-1.5">
            {tools.map((tool) => (
              <span
                key={tool}
                className="inline-flex items-center text-xs font-semibold px-2.5 py-1 rounded-md bg-gray-100 text-gray-700"
              >
                {tool}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Action steps checklist. State is in localStorage until we add a
          real subtasks table — doesn't change is_completed on the parent,
          which is still toggled by the big button up top. */}
      {steps.length > 0 && (
        <section className="bg-white border border-gray-200 rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-[10px] uppercase tracking-wider font-bold text-gray-400">
              Action Steps
            </p>
            <span className="text-[11px] text-gray-400 tabular-nums">{steps.length}</span>
          </div>
          <ActionSteps taskId={task.id} steps={steps} />
        </section>
      )}

      {/* Founder's notes */}
      {notes.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
          <p className="text-[10px] uppercase tracking-wider font-bold text-amber-700 mb-2 flex items-center gap-1">
            <Pencil className="w-3 h-3" />
            Founder's Notes
          </p>
          <ul className="space-y-1.5">
            {notes.map((note, i) => (
              <li key={i} className="text-xs text-amber-900 leading-relaxed">
                • {typeof note === 'string' ? note : note?.text || ''}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Cross-links */}
      {crossLinks.length > 0 && (
        <section className="bg-white border border-gray-200 rounded-2xl p-4">
          <p className="text-[10px] uppercase tracking-wider font-bold text-gray-400 mb-2">
            Files & Links
          </p>
          <div className="flex flex-wrap gap-1.5">
            {crossLinks.map((link) => (
              <button
                key={link.path || link.label}
                onClick={() => link.path && navigate(link.path)}
                className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100"
              >
                {link.path?.startsWith('http') ? <ExternalLink className="w-3 h-3" /> : <FileText className="w-3 h-3" />}
                {link.label}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

// ─── Sub-components ─────────────────────────────────────────────────────

function BackButton({ onClick }) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1 text-sm font-semibold text-gray-600 hover:text-gray-900"
    >
      <ArrowLeft className="w-4 h-4" />
      Back
    </button>
  )
}

function ActionSteps({ taskId, steps }) {
  const key = `tasks.steps.${taskId}`
  const [tick, setTick] = useState(0)
  // Re-read on every render triggered by `tick` so the checkbox state
  // reflects what was just written. localStorage avoids schema changes
  // until we add a real subtasks table.
  const stored = (() => {
    try { return JSON.parse(localStorage.getItem(key) || '{}') } catch { return {} }
  })()
  void tick

  function toggle(i) {
    const current = (() => {
      try { return JSON.parse(localStorage.getItem(key) || '{}') } catch { return {} }
    })()
    current[i] = !current[i]
    try { localStorage.setItem(key, JSON.stringify(current)) } catch { /* private mode */ }
    setTick((t) => t + 1)
  }

  return (
    <ul className="space-y-1.5">
      {steps.map((step, i) => {
        const text = typeof step === 'string' ? step : step?.text || JSON.stringify(step)
        const checked = !!stored[i]
        return (
          <li key={i}>
            <button
              onClick={() => toggle(i)}
              className="w-full flex items-start gap-2.5 text-left px-2 py-1.5 rounded-md hover:bg-gray-50"
            >
              {checked ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <Circle className="w-4 h-4 text-gray-300 shrink-0 mt-0.5" />
              )}
              <span className={`text-sm leading-snug ${checked ? 'line-through text-gray-400' : 'text-gray-800'}`}>
                {text}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function initialsOf(name) {
  if (!name) return '?'
  const parts = String(name).trim().split(/\s+/)
  return (parts[0]?.[0] || '') + (parts[1]?.[0] || '')
}
