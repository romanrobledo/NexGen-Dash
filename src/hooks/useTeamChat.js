import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  listMyRooms, listMessages, listRoomMembers,
  sendMessage, markRoomRead, getMessageById,
  listReactionsForMessages, toggleReaction,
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
export function useTeamChatMessages(roomId, currentUserId) {
  const [messages, setMessages] = useState([])
  const [reactions, setReactions] = useState([])
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState(null)
  const [sending, setSending]   = useState(false)
  const [members, setMembers]   = useState([])

  const fetchAll = useCallback(async () => {
    if (!roomId) { setMessages([]); setMembers([]); setReactions([]); return }
    try {
      setError(null); setLoading(true)
      const [msgs, mems] = await Promise.all([
        listMessages(roomId, { limit: 100 }),
        listRoomMembers(roomId),
      ])
      setMessages(msgs)
      setMembers(mems)
      const rxns = msgs.length > 0
        ? await listReactionsForMessages(msgs.map(m => m.id))
        : []
      setReactions(rxns)
      // Mark read AFTER the fetch so the server's last_read_at bump
      // reflects the newest message we just displayed.
      markRoomRead(roomId)
    } catch (e) {
      setError(e.message)
    } finally { setLoading(false) }
  }, [roomId])

  useEffect(() => { fetchAll() }, [fetchAll])

  // Realtime: append new messages + reaction updates for THIS room.
  useEffect(() => {
    if (!roomId) return
    const ch = supabase
      .channel(`team-chat-room-${roomId}`)
      .on('postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'team_chat_messages', filter: `room_id=eq.${roomId}` },
          async (payload) => {
            // Skip the refetch if we've already appended this message
            // optimistically from send() — realtime shouldn't double it.
            const data = await getMessageById(payload.new.id).catch(() => null)
            if (data) {
              setMessages(prev =>
                prev.some(m => m.id === data.id) ? prev : [...prev, data]
              )
              markRoomRead(roomId)
            }
          })
      // Reactions: INSERT and DELETE both need to patch the local
      // reaction list. We can't filter server-side on room_id for
      // reactions (the table has no room_id column), so we accept all
      // INSERT/DELETE events and let the client scope by message_id.
      .on('postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'team_chat_reactions' },
          (payload) => {
            setReactions(prev =>
              prev.some(r => r.id === payload.new.id) ? prev : [...prev, payload.new]
            )
          })
      .on('postgres_changes',
          { event: 'DELETE', schema: 'public', table: 'team_chat_reactions' },
          (payload) => {
            setReactions(prev => prev.filter(r => r.id !== payload.old.id))
          })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [roomId])

  const send = useCallback(async (body, { replyToId = null } = {}) => {
    if (!roomId || !body?.trim()) return { ok: false, error: 'body required' }
    setSending(true)
    try {
      const newId = await sendMessage(roomId, body, { replyToId })
      // Fetch + append immediately so the UI doesn't depend on realtime
      // to echo the message back (realtime can lag or silently fail on a
      // flaky connection — that was causing sent messages not to appear
      // until a manual refresh). Realtime still fires but is deduped by
      // id in the INSERT handler above.
      if (newId) {
        try {
          const row = await getMessageById(newId)
          if (row) {
            setMessages(prev =>
              prev.some(m => m.id === row.id) ? prev : [...prev, row]
            )
          }
        } catch { /* realtime will deliver it eventually if this fails */ }
      }
      return { ok: true }
    } catch (e) {
      return { ok: false, error: e.message }
    } finally { setSending(false) }
  }, [roomId])

  const react = useCallback(async (messageId, emoji) => {
    if (!currentUserId) return { ok: false, error: 'no user' }
    try {
      // Optimistic flip — realtime delivers the authoritative state.
      const existing = reactions.find(r =>
        r.message_id === messageId && r.user_id === currentUserId && r.emoji === emoji
      )
      if (existing) {
        setReactions(prev => prev.filter(r => r.id !== existing.id))
      } else {
        setReactions(prev => [...prev, {
          id: `optimistic-${Date.now()}`,
          message_id: messageId, user_id: currentUserId, emoji,
        }])
      }
      await toggleReaction(messageId, emoji, currentUserId)
      return { ok: true }
    } catch (e) {
      // Realtime will reconcile; still surface the error to the caller.
      return { ok: false, error: e.message }
    }
  }, [reactions, currentUserId])

  // Group reactions by message_id for O(1) lookup in render.
  const reactionsByMessage = useMemo(() => {
    const m = new Map()
    for (const r of reactions) {
      const arr = m.get(r.message_id) || []
      arr.push(r)
      m.set(r.message_id, arr)
    }
    return m
  }, [reactions])

  return {
    messages, members, loading, error, sending,
    send, react, reactionsByMessage,
    refetch: fetchAll,
  }
}
