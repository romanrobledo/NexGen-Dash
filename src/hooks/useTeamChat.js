import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  listMyRooms, listMessages, listRoomMembers,
  sendMessage, markRoomRead,
} from '../lib/teamChat'

/**
 * Hooks for the Team Chat page.
 *
 * Both hooks subscribe to Supabase Realtime on team_chat_messages. The RLS
 * policies on that table filter the stream to only rooms the current
 * user belongs to, so there's no extra client-side scoping needed.
 */

// ── Rooms list ───────────────────────────────────────────────────────────────
/**
 * Every room the current user is in, polled on mount and refreshed by a
 * Realtime subscription on team_chat_messages (new INSERT anywhere → refetch
 * so last_message + unread_count stay current). Refetch is debounced to
 * 500ms so a burst of inserts doesn't thrash the list.
 */
export function useTeamChatRooms() {
  const [rooms, setRooms]     = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)
  const debounceRef = useRef(null)

  const refetch = useCallback(async () => {
    try {
      setError(null)
      const r = await listMyRooms()
      setRooms(r)
    } catch (e) {
      setError(e.message)
    } finally { setLoading(false) }
  }, [])

  const debouncedRefetch = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(refetch, 500)
  }, [refetch])

  useEffect(() => { refetch() }, [refetch])

  // Subscribe to INSERTs on team_chat_messages so the list reorders + unread
  // badges update in real time. Any INSERT the client receives has
  // already passed RLS, so no extra filter is needed.
  useEffect(() => {
    const ch = supabase
      .channel('team-chat-rooms-feed')
      .on('postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'team_chat_messages' },
          debouncedRefetch)
      .on('postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'team_chat_rooms' },
          debouncedRefetch)
      .on('postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'team_chat_room_members' },
          debouncedRefetch)
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [debouncedRefetch])

  return { rooms, loading, error, refetch }
}

// ── Messages in one room ─────────────────────────────────────────────────────
/**
 * Messages in the active room, oldest-first. Realtime subscription
 * appends new messages as they arrive. Sends go through the RPC which
 * parses mentions server-side; the Realtime event closes the loop so no
 * optimistic patching is needed.
 */
export function useTeamChatMessages(roomId) {
  const [messages, setMessages] = useState([])
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState(null)
  const [sending, setSending]   = useState(false)
  const [members, setMembers]   = useState([])

  const fetchAll = useCallback(async () => {
    if (!roomId) { setMessages([]); setMembers([]); return }
    try {
      setError(null); setLoading(true)
      const [msgs, mems] = await Promise.all([
        listMessages(roomId, { limit: 100 }),
        listRoomMembers(roomId),
      ])
      setMessages(msgs)
      setMembers(mems)
      // Mark read AFTER the fetch so the server's last_read_at bump
      // reflects the newest message we just displayed.
      markRoomRead(roomId)
    } catch (e) {
      setError(e.message)
    } finally { setLoading(false) }
  }, [roomId])

  useEffect(() => { fetchAll() }, [fetchAll])

  // Realtime: append new messages for THIS room only. Subscribing with a
  // filter at the channel level means we don't get hit by sibling-room
  // traffic in the handler.
  useEffect(() => {
    if (!roomId) return
    const ch = supabase
      .channel(`team-chat-room-${roomId}`)
      .on('postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'team_chat_messages', filter: `room_id=eq.${roomId}` },
          async (payload) => {
            // Fetch the full row with sender join — the raw payload lacks
            // the embedded staff row. Cheaper than re-fetching all
            // messages when a single row arrives.
            const { data } = await supabase
              .from('team_chat_messages')
              .select(`
                id, room_id, sender_id, body, attachments, created_at, edited_at, deleted_at,
                sender:staff!team_chat_messages_sender_id_fkey (id, first_name, last_name, full_name)
              `)
              .eq('id', payload.new.id)
              .single()
            if (data) {
              setMessages(prev => [...prev, data])
              markRoomRead(roomId)
            }
          })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [roomId])

  const send = useCallback(async (body) => {
    if (!roomId || !body?.trim()) return { ok: false, error: 'body required' }
    setSending(true)
    try {
      await sendMessage(roomId, body)
      // Realtime will append — no local patch needed.
      return { ok: true }
    } catch (e) {
      return { ok: false, error: e.message }
    } finally { setSending(false) }
  }, [roomId])

  return { messages, members, loading, error, sending, send, refetch: fetchAll }
}
