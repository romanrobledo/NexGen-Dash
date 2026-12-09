import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'

/**
 * useStaffSchedule — pulls positions, shifts, and time-off for a date range,
 * exposes CRUD mutations, and re-fetches after writes. The window is passed
 * as [startISODate, endISODate] in local time and widened to full-day UTC
 * bounds on the server fetch so partial-day shifts at the edges still land.
 */
export function useStaffSchedule({ startDate, endDate }) {
  const [positions, setPositions] = useState([])
  const [shifts, setShifts] = useState([])
  const [timeOff, setTimeOff] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const fetchAll = useCallback(async () => {
    if (!supabase || !startDate || !endDate) {
      setLoading(false)
      return
    }
    try {
      setLoading(true)
      const [posResp, shiftsResp, toResp] = await Promise.all([
        supabase
          .from('staff_positions')
          .select('*')
          .eq('is_archived', false)
          .order('sort_order', { ascending: true }),
        supabase
          .from('staff_shifts')
          .select('*')
          .gte('start_at', new Date(startDate + 'T00:00:00').toISOString())
          .lt('start_at', new Date(endDate + 'T23:59:59').toISOString())
          .order('start_at', { ascending: true }),
        supabase
          .from('staff_time_off')
          .select('*')
          .lte('start_date', endDate)
          .gte('end_date', startDate)
          .order('start_date', { ascending: true }),
      ])
      if (posResp.error) throw posResp.error
      if (shiftsResp.error) throw shiftsResp.error
      if (toResp.error) throw toResp.error
      setPositions(posResp.data || [])
      setShifts(shiftsResp.data || [])
      setTimeOff(toResp.data || [])
      setError(null)
    } catch (err) {
      console.error('useStaffSchedule error:', err)
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [startDate, endDate])

  useEffect(() => { fetchAll() }, [fetchAll])

  const createShift = useCallback(async (payload) => {
    const { data, error } = await supabase
      .from('staff_shifts')
      .insert(payload)
      .select('*')
      .single()
    if (!error) await fetchAll()
    return { data, error }
  }, [fetchAll])

  const updateShift = useCallback(async (id, patch) => {
    const { data, error } = await supabase
      .from('staff_shifts')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single()
    if (!error) await fetchAll()
    return { data, error }
  }, [fetchAll])

  const deleteShift = useCallback(async (id) => {
    const { error } = await supabase
      .from('staff_shifts')
      .delete()
      .eq('id', id)
    if (!error) await fetchAll()
    return { error }
  }, [fetchAll])

  // Shifts bucketed by `${staffId}:${YYYY-MM-DD}` for O(1) cell lookup
  const shiftsByCell = useMemo(() => {
    const map = new Map()
    for (const s of shifts) {
      const day = new Date(s.start_at).toISOString().slice(0, 10)
      const key = `${s.staff_id || 'open'}:${day}`
      const arr = map.get(key) || []
      arr.push(s)
      map.set(key, arr)
    }
    return map
  }, [shifts])

  const positionsById = useMemo(() => {
    const m = new Map()
    for (const p of positions) m.set(p.id, p)
    return m
  }, [positions])

  return {
    positions,
    positionsById,
    shifts,
    shiftsByCell,
    timeOff,
    loading,
    error,
    refetch: fetchAll,
    createShift,
    updateShift,
    deleteShift,
  }
}
