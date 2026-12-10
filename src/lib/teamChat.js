// Team Chat — thin Supabase wrapper for the internal staff chat.
//
// All write-paths go through RPCs defined in sql/team-chat-schema.sql
// (get_or_create_dm, create_channel, send_chat_message, mark_room_read)
// so the server enforces membership + mention parsing in one transaction.
//
// Reads use ordinary selects + RLS to scope rows to the caller's rooms.
// Realtime subscription is in src/hooks/useTeamChat.js — this file is
// stateless request/response.

import { supabase } from './supabase'

// ── Rooms ────────────────────────────────────────────────────────────────────

/**
 * Every room the current staff member belongs to, with:
 *   - unread_count — messages since my last_read_at
 *   - last_message, last_message_at — preview for the list row
 *   - counterpart — for DMs, the other staff's { id, full_name, first_name,
 *     last_name }; null for channels
 *
 * Returned sorted by last_message_at desc (most-recent-active room first);
 * rooms with no messages fall to the bottom by created_at.
 */
export async function listMyRooms() {
  // Resolve my staff.id FIRST — the RLS SELECT policy on
  // team_chat_room_members returns ALL members of any room I'm in (so
  // DM counterpart lookups further down this function can work). Without
  // a `staff_id = me` filter the memberships query returns one row per
  // member, and a 2-person DM would then appear twice in the sidebar
  // (2026-12-09 bug).
  const { data: me, error: meErr } = await supabase
    .from('staff')
    .select('id')
    .eq('auth_user_id', (await supabase.auth.getUser()).data.user?.id)
    .single()
  if (meErr) throw meErr
  const myId = me?.id
  if (!myId) return []

  // Pull MY memberships + room metadata in one round-trip. Supabase's
  // embedded select follows the FK, so each row carries its room + my
  // last_read_at for that room.
  const { data: memberships, error } = await supabase
    .from('team_chat_room_members')
    .select(`
      last_read_at,
      muted,
      room:team_chat_rooms!inner (
        id, kind, name, dm_key, created_by, created_at, archived_at
      )
    `)
    .eq('staff_id', myId)
    .is('room.archived_at', null)
  if (error) throw error

  const rooms = (memberships || []).map(m => ({ ...m.room, last_read_at: m.last_read_at, muted: m.muted }))
  if (rooms.length === 0) return []

  const roomIds = rooms.map(r => r.id)

  // Last message per room (pulls one row per room via sorted window on
  // created_at). For small N of rooms a single select is fine; we sort +
  // dedupe client-side.
  const { data: recent } = await supabase
    .from('team_chat_messages')
    .select('id, room_id, body, created_at, sender_id')
    .in('room_id', roomIds)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(roomIds.length * 20) // enough to find the latest per room

  const lastByRoom = {}
  for (const msg of recent || []) {
    if (!lastByRoom[msg.room_id]) lastByRoom[msg.room_id] = msg
  }

  // Unread counts: for each room, count messages with created_at > my
  // last_read_at AND sender_id != me (my own messages don't count as unread).
  // myId was resolved at the top of this function.
  const unreadByRoom = {}
  await Promise.all(rooms.map(async r => {
    const { count } = await supabase
      .from('team_chat_messages')
      .select('id', { count: 'exact', head: true })
      .eq('room_id', r.id)
      .is('deleted_at', null)
      .gt('created_at', r.last_read_at)
      .neq('sender_id', myId)
    unreadByRoom[r.id] = count || 0
  }))

  // Counterpart lookup for DM rows — resolve the other staff member so the
  // UI can render their name/initials instead of the dm_key hash.
  const dmRooms = rooms.filter(r => r.kind === 'dm')
  const counterparts = {}
  if (dmRooms.length > 0) {
    const { data: otherMembers } = await supabase
      .from('team_chat_room_members')
      .select(`
        room_id,
        staff:staff!inner (id, first_name, last_name, full_name)
      `)
      .in('room_id', dmRooms.map(r => r.id))
      .neq('staff_id', myId)
    for (const row of otherMembers || []) {
      counterparts[row.room_id] = row.staff
    }
  }

  return rooms
    .map(r => ({
      ...r,
      display_name:    r.kind === 'channel' ? r.name : (counterparts[r.id]?.full_name || 'Direct message'),
      counterpart:     r.kind === 'dm' ? counterparts[r.id] || null : null,
      last_message:    lastByRoom[r.id]?.body || null,
      last_message_at: lastByRoom[r.id]?.created_at || r.created_at,
      unread_count:    unreadByRoom[r.id] || 0,
    }))
    .sort((a, b) => new Date(b.last_message_at) - new Date(a.last_message_at))
}

/**
 * Messages in one room, newest-last so the UI can append + auto-scroll
 * without sorting. Caller passes `before` to paginate backwards through
 * history (older messages).
 */
export async function listMessages(roomId, { limit = 100, before = null } = {}) {
  let q = supabase
    .from('team_chat_messages')
    .select(`
      id, room_id, sender_id, body, attachments, reply_to_id,
      created_at, edited_at, deleted_at,
      sender:staff!team_chat_messages_sender_id_fkey (id, first_name, last_name, full_name),
      reply_to:team_chat_messages!reply_to_id (
        id, body, sender_id, deleted_at,
        sender:staff!team_chat_messages_sender_id_fkey (id, first_name, last_name, full_name)
      )
    `)
    .eq('room_id', roomId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (before) q = q.lt('created_at', before)
  const { data, error } = await q
  if (error) throw error
  return (data || []).reverse() // oldest-first for UI append
}

export async function sendMessage(roomId, body, { replyToId = null } = {}) {
  const { data, error } = await supabase.rpc('send_chat_message', {
    p_room_id:     roomId,
    p_body:        body,
    p_reply_to_id: replyToId,
  })
  if (error) throw error
  return data // the new message id
}

/**
 * Fetch one message by id with the same embed shape listMessages uses.
 * Called right after sendMessage so the Thread can append the newly-sent
 * row optimistically instead of waiting for the realtime echo (which can
 * lag or, on a flaky connection, never arrive — that's what was causing
 * sent messages not to appear until a manual refresh).
 */
export async function getMessageById(messageId) {
  const { data, error } = await supabase
    .from('team_chat_messages')
    .select(`
      id, room_id, sender_id, body, attachments, reply_to_id,
      created_at, edited_at, deleted_at,
      sender:staff!team_chat_messages_sender_id_fkey (id, first_name, last_name, full_name),
      reply_to:team_chat_messages!reply_to_id (
        id, body, sender_id, deleted_at,
        sender:staff!team_chat_messages_sender_id_fkey (id, first_name, last_name, full_name)
      )
    `)
    .eq('id', messageId)
    .single()
  if (error) throw error
  return data
}

// ── Reactions ────────────────────────────────────────────────────────────────

export async function listReactionsForMessages(messageIds) {
  if (!messageIds || messageIds.length === 0) return []
  const { data, error } = await supabase
    .from('team_chat_reactions')
    .select('id, message_id, user_id, emoji, created_at')
    .in('message_id', messageIds)
  if (error) throw error
  return data || []
}

// ── Search ───────────────────────────────────────────────────────────────────

/**
 * Full-text search across every message in rooms the current user is a
 * member of. Powered by the generated body_tsv column + GIN index on
 * team_chat_messages (see migration team_chat_search). Ordered by
 * rank then recency. The RPC enforces room membership — do not try
 * to filter client-side.
 */
export async function searchMessages(query, { limit = 30 } = {}) {
  const q = (query || '').trim()
  if (!q) return []
  const { data, error } = await supabase.rpc('search_my_chat_messages', {
    p_query: q,
    p_limit: limit,
  })
  if (error) throw error
  return data || []
}

export async function toggleReaction(messageId, emoji, userId) {
  // One row per (message, user, emoji) — tap the same emoji twice to
  // remove it. We look up any existing row first to pick insert vs
  // delete; the DB UNIQUE guarantees correctness either way.
  const { data: existing, error: selErr } = await supabase
    .from('team_chat_reactions')
    .select('id')
    .eq('message_id', messageId)
    .eq('user_id', userId)
    .eq('emoji', emoji)
    .maybeSingle()
  if (selErr) throw selErr
  if (existing) {
    const { error } = await supabase
      .from('team_chat_reactions')
      .delete()
      .eq('id', existing.id)
    if (error) throw error
    return { removed: true }
  }
  const { error } = await supabase
    .from('team_chat_reactions')
    .insert({ message_id: messageId, user_id: userId, emoji })
  if (error) throw error
  return { added: true }
}

export async function markRoomRead(roomId) {
  const { error } = await supabase.rpc('mark_room_read', { p_room_id: roomId })
  if (error) console.warn('[teamChat] mark_room_read failed:', error.message)
}

export async function getOrCreateDm(otherStaffId) {
  const { data, error } = await supabase.rpc('get_or_create_dm', { other_staff_id: otherStaffId })
  if (error) throw error
  return data
}

export async function createChannel({ name, memberStaffIds = [] }) {
  const { data, error } = await supabase.rpc('create_channel', {
    channel_name:     name,
    member_staff_ids: memberStaffIds,
  })
  if (error) throw error
  return data
}

/**
 * Active staff available to DM or add to a channel. Used by the "new DM"
 * picker and the member-picker inside the channel-create modal.
 *
 * We DON'T filter on auth_user_id — staff without a login account still
 * appear so Roman can seed channels / set up DMs in advance. Those
 * messages just wait unread until the staff gets a login, at which
 * point RLS lets them see the thread.
 */
export async function listChatableStaff() {
  const { data, error } = await supabase
    .from('staff')
    .select('id, first_name, last_name, full_name, auth_user_id, status')
    .eq('status', 'Active')
    .order('first_name')
  if (error) throw error
  return data || []
}

/**
 * Members of one room — rendered in the channel header as "N members"
 * plus an avatar strip.
 */
export async function listRoomMembers(roomId) {
  const { data, error } = await supabase
    .from('team_chat_room_members')
    .select(`
      staff:staff!inner (id, first_name, last_name, full_name)
    `)
    .eq('room_id', roomId)
  if (error) throw error
  return (data || []).map(r => r.staff)
}

/**
 * Total unread mentions across every room for the current user — drives
 * the sidebar badge on the Team Chat nav item.
 */
export async function getUnreadMentionCount() {
  // "Unread" = mention whose message was sent after my last_read_at in
  // that room. Needs a join — one select against team_chat_mentions with
  // team_chat_messages embedded, then client-side filter.
  const { data: me } = await supabase
    .from('staff')
    .select('id')
    .eq('auth_user_id', (await supabase.auth.getUser()).data.user?.id)
    .single()
  if (!me) return 0

  const { data, error } = await supabase
    .from('team_chat_mentions')
    .select(`
      message:team_chat_messages!inner (room_id, created_at, sender_id)
    `)
    .eq('mentioned_staff_id', me.id)
    .limit(100)
  if (error) return 0

  const rows = (data || []).filter(r => r.message?.sender_id !== me.id)
  if (rows.length === 0) return 0

  // Map room_id → my last_read_at for those rooms.
  const roomIds = Array.from(new Set(rows.map(r => r.message.room_id)))
  const { data: memberships } = await supabase
    .from('team_chat_room_members')
    .select('room_id, last_read_at')
    .eq('staff_id', me.id)
    .in('room_id', roomIds)
  const readByRoom = Object.fromEntries((memberships || []).map(m => [m.room_id, m.last_read_at]))

  return rows.filter(r => {
    const readAt = readByRoom[r.message.room_id]
    return !readAt || new Date(r.message.created_at) > new Date(readAt)
  }).length
}
