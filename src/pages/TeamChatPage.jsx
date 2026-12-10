import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Hash, MessageCircle, Plus, Search, Send, Loader2, Users as UsersIcon,
  ChevronLeft, X, AlertCircle, AtSign, SmilePlus, Reply, Copy, Trash2,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useViewMode } from '../contexts/ViewModeContext'
import { useTeamChatRooms, useTeamChatMessages } from '../hooks/useTeamChat'
import { useKeyboardInsetSync } from '../hooks/useKeyboardInsetSync'
import { useChatSearch } from '../hooks/useChatSearch'
import { listChatableStaff, getOrCreateDm, createChannel } from '../lib/teamChat'

// Quick-reaction emojis shown in the long-press / tap action sheet.
// Six is the Slack default and fits comfortably on a 375px row.
const QUICK_REACTIONS = ['👍', '❤️', '😂', '🎉', '👀', '✅']

// Smile/plus icon in message rows (see MessageBubble) — kept short so
// consumers can swap without touching the lucide import block.

/**
 * Team Chat — internal staff-to-staff chat with channels + DMs.
 *
 * Layout mirrors Conversations (left list, right thread, mobile drill-
 * down), so the muscle memory carries over. Realtime does the heavy
 * lifting: Supabase Realtime subscribes to chat_messages INSERTs, the
 * list reorders, the active thread appends. No polling.
 *
 * Permission: any authenticated staff member with `nav_team_chat`.
 * Channel creation gates on whatever Roman wires to
 * `nav_team_chat_create_channel` later — for now any member can create.
 */
export default function TeamChatPage() {
  const { staff } = useAuth()
  const { mobileMode } = useViewMode()
  const { rooms, loading, error, refetch } = useTeamChatRooms()

  const [selectedRoomId, setSelectedRoomId] = useState(null)
  const [filter, setFilter] = useState('all') // 'all' | 'channel' | 'dm'
  const [search, setSearch] = useState('')
  const [modal, setModal] = useState(null) // 'dm' | 'channel' | null

  // Auto-select the first room on first load so desktop isn't a blank pane.
  useEffect(() => {
    if (!selectedRoomId && rooms.length > 0 && window.innerWidth >= 768) {
      setSelectedRoomId(rooms[0].id)
    }
  }, [rooms, selectedRoomId])

  // On mobile, keep the layout in sync with the visualViewport so the
  // composer tracks the on-screen keyboard and the bottom nav gets out
  // of the way only while the keyboard is up. useKeyboardInsetSync
  // writes --vvh/--vvt/--kb-inset-bottom and toggles body.keyboard-open;
  // the chat container reads them, and index.css hides the bottom nav
  // whenever keyboard-open is set. Enabled across the whole mobile
  // chat page (both list + thread), so tapping the search bar also
  // hides the nav instead of leaving it sandwiched above the keyboard.
  useKeyboardInsetSync(mobileMode)

  const visibleRooms = useMemo(() => {
    let r = rooms
    if (filter === 'channel') r = r.filter(x => x.kind === 'channel')
    if (filter === 'dm')      r = r.filter(x => x.kind === 'dm')
    const q = search.trim().toLowerCase()
    if (q) r = r.filter(x => (x.display_name || '').toLowerCase().includes(q))
    return r
  }, [rooms, filter, search])

  // Lookup for the mobile search-results list so each message result can
  // show the room it came from. Rebuilt whenever rooms change.
  const roomsById = useMemo(
    () => new Map(rooms.map(r => [r.id, r])),
    [rooms]
  )

  const selected = rooms.find(r => r.id === selectedRoomId) || null

  async function handleNewDm(staffId) {
    const roomId = await getOrCreateDm(staffId)
    await refetch()
    setSelectedRoomId(roomId)
    setModal(null)
  }

  async function handleNewChannel(name, memberIds) {
    const roomId = await createChannel({ name, memberStaffIds: memberIds })
    await refetch()
    setSelectedRoomId(roomId)
    setModal(null)
  }

  // ─── Mobile layout ────────────────────────────────────────────────────────
  // Mobile gets a dedicated full-bleed treatment. Two states:
  //   - No room selected: compact header + room list, no nested card.
  //   - Room selected: thread fills the viewport from under the top
  //     toolbar to the on-screen keyboard. The bottom nav is hidden
  //     (see useEffect above) so the composer sits flush with the
  //     keyboard — no "composer sandwiched above the tabs" glitch.
  if (mobileMode) {
    if (selected) {
      return (
        <MobileThreadView
          room={selected}
          me={staff}
          onBack={() => setSelectedRoomId(null)}
        />
      )
    }
    return (
      <MobileRoomListView
        loading={loading}
        error={error}
        rooms={visibleRooms}
        totalRooms={rooms.length}
        search={search}
        setSearch={setSearch}
        filter={filter}
        setFilter={setFilter}
        onSelect={setSelectedRoomId}
        onNewDm={() => setModal('dm')}
        onNewChannel={() => setModal('channel')}
        modal={modal}
        setModal={setModal}
        handleNewDm={handleNewDm}
        handleNewChannel={handleNewChannel}
        allRoomsById={roomsById}
      />
    )
  }

  // ─── Desktop layout (unchanged) ───────────────────────────────────────────
  return (
    <div className="max-w-[1400px] mx-auto">
      <div className="mb-4">
        <h1 className="text-2xl font-bold text-gray-900 inline-flex items-center gap-2">
          <MessageCircle className="w-6 h-6 text-indigo-600" />
          Team Chat
        </h1>
        <p className="text-sm text-gray-600 mt-0.5">
          Internal staff-only chat. Channels for teams, DMs for one-on-ones. Mention someone with <code className="px-1 py-0.5 bg-indigo-50 text-indigo-700 rounded text-[11px] font-mono">@name</code>.
        </p>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden flex flex-col md:flex-row min-h-[640px]">
        {/* ── LEFT: room list ──────────────────────────────────────── */}
        <aside className={`
          ${selected ? 'hidden md:flex' : 'flex'}
          md:w-80 md:border-r border-gray-100 flex-col shrink-0
        `}>
          {/* Header + new buttons */}
          <div className="p-3 border-b border-gray-100 space-y-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search rooms…"
                  className="w-full pl-8 pr-3 py-2 text-sm rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <button
                onClick={() => setModal('dm')}
                title="New DM"
                className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-1">
              <FilterPill active={filter === 'all'}     onClick={() => setFilter('all')}>All</FilterPill>
              <FilterPill active={filter === 'channel'} onClick={() => setFilter('channel')}>Channels</FilterPill>
              <FilterPill active={filter === 'dm'}      onClick={() => setFilter('dm')}>DMs</FilterPill>
              <button
                onClick={() => setModal('channel')}
                className="ml-auto text-xs font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-0.5"
                title="New channel"
              >
                <Plus className="w-3 h-3" /> Channel
              </button>
            </div>
          </div>

          {/* Room list */}
          <div className="flex-1 overflow-y-auto">
            {loading && rooms.length === 0 && (
              <div className="text-center text-sm text-gray-500 inline-flex items-center justify-center gap-2 w-full py-10">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading rooms…
              </div>
            )}
            {error && (
              <div className="m-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 px-3 py-2 text-xs inline-flex items-start gap-1.5">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  Couldn't load rooms: {error}
                  <div className="text-rose-600 mt-0.5">
                    Make sure <code>sql/team-chat-schema.sql</code> has been run in Supabase.
                  </div>
                </div>
              </div>
            )}
            {!loading && !error && visibleRooms.length === 0 && (
              <div className="p-10 text-center">
                <MessageCircle className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                <div className="text-sm font-semibold text-gray-700">
                  {rooms.length === 0 ? 'No rooms yet' : 'No match'}
                </div>
                <div className="text-xs text-gray-500 mt-1 max-w-xs mx-auto">
                  {rooms.length === 0 ? 'Start a DM or create a channel to begin.' : 'Try a different search or filter.'}
                </div>
              </div>
            )}
            {visibleRooms.map(r => (
              <RoomRow
                key={r.id}
                room={r}
                active={selectedRoomId === r.id}
                onClick={() => setSelectedRoomId(r.id)}
              />
            ))}
          </div>
        </aside>

        {/* ── RIGHT: thread ───────────────────────────────────────── */}
        <section className={`
          ${selected ? 'flex' : 'hidden md:flex'}
          flex-1 flex-col min-h-[640px]
        `}>
          {!selected && (
            <div className="flex-1 flex items-center justify-center text-gray-400 p-10 text-center">
              <div>
                <MessageCircle className="w-10 h-10 mx-auto mb-2 text-gray-300" />
                <div className="text-sm font-semibold text-gray-600">Pick a room</div>
                <div className="text-xs text-gray-500 mt-0.5">Tap a channel or DM on the left.</div>
              </div>
            </div>
          )}
          {selected && (
            <Thread
              room={selected}
              me={staff}
              onBack={() => setSelectedRoomId(null)}
            />
          )}
        </section>
      </div>

      {modal === 'dm' && (
        <NewDmModal
          onClose={() => setModal(null)}
          onPick={handleNewDm}
          currentStaffId={staff?.id}
        />
      )}
      {modal === 'channel' && (
        <NewChannelModal
          onClose={() => setModal(null)}
          onCreate={handleNewChannel}
          currentStaffId={staff?.id}
        />
      )}
    </div>
  )
}

// ── RoomRow ──────────────────────────────────────────────────────────────────

function RoomRow({ room, active, onClick }) {
  const hasUnread = room.unread_count > 0
  const Icon = room.kind === 'channel' ? Hash : MessageCircle
  return (
    <button
      onClick={onClick}
      className={`
        w-full text-left px-3 py-2.5 border-b border-gray-50 flex items-start gap-2.5 transition-colors
        ${active ? 'bg-indigo-50' : 'bg-white hover:bg-gray-50'}
      `}
    >
      <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${hasUnread ? 'bg-indigo-600 text-white' : 'bg-indigo-100 text-indigo-700'}`}>
        {room.kind === 'channel' ? <Hash className="w-4 h-4" /> : initialsOf(room.display_name)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <div className={`text-sm truncate inline-flex items-center gap-1 ${hasUnread ? 'font-bold text-gray-900' : 'font-semibold text-gray-800'}`}>
            {room.kind === 'channel' && <span className="text-gray-400">#</span>}
            {room.display_name}
          </div>
          <div className="ml-auto text-[10px] text-gray-400 shrink-0">
            {fmtRelative(room.last_message_at)}
          </div>
        </div>
        <div className={`text-xs mt-0.5 line-clamp-2 ${hasUnread ? 'text-gray-800' : 'text-gray-500'}`}>
          {room.last_message || <span className="italic text-gray-400">(no messages yet)</span>}
        </div>
      </div>
      {hasUnread && (
        <span className="shrink-0 ml-1 mt-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 text-[10px] font-bold rounded-full bg-indigo-600 text-white">
          {room.unread_count > 9 ? '9+' : room.unread_count}
        </span>
      )}
    </button>
  )
}

// ── Mobile — room list ───────────────────────────────────────────────────────
// Full-bleed room list. No nested card, no page heading block. Matches the
// iMessage inbox feel: search on top, filter chips, then a scrollable list
// of rows. Uses a negative margin to escape the main container's p-4.

function MobileRoomListView({
  loading, error, rooms, totalRooms,
  search, setSearch, filter, setFilter,
  onSelect, onNewDm, onNewChannel,
  modal, setModal, handleNewDm, handleNewChannel,
  allRoomsById,
}) {
  // When the user types a query, also search message bodies across all
  // their rooms (full-text, GIN-indexed, ranked). Results render as a
  // second section below the room matches. useChatSearch debounces and
  // de-stales internally.
  const { results: messageMatches, loading: searching } = useChatSearch(search)
  const hasSearch = search.trim().length > 0

  return (
    <div className="-m-4">
      {/* Compact header */}
      <div className="px-4 pt-3 pb-2 bg-white sticky top-0 z-10 border-b border-gray-100">
        <div className="flex items-center justify-between mb-2">
          <h1 className="text-lg font-bold text-gray-900 inline-flex items-center gap-1.5">
            <MessageCircle className="w-5 h-5 text-indigo-600" />
            Team Chat
          </h1>
          <button
            onClick={onNewDm}
            className="w-9 h-9 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center justify-center shadow-sm"
            aria-label="New DM"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
        <div className="relative mb-2">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search rooms…"
            className="w-full h-10 pl-9 pr-3 text-base rounded-lg bg-gray-100 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        {/* Filter row — flex-nowrap + min-w-0 on the pills keeps the
            "+ Channel" button safe from clipping on narrow phones. The
            Channel button also truncates its label if space is tight. */}
        <div className="flex items-center gap-1.5 min-w-0">
          <FilterPill active={filter === 'all'}     onClick={() => setFilter('all')}>All</FilterPill>
          <FilterPill active={filter === 'channel'} onClick={() => setFilter('channel')}>Channels</FilterPill>
          <FilterPill active={filter === 'dm'}      onClick={() => setFilter('dm')}>DMs</FilterPill>
          <button
            onClick={onNewChannel}
            className="ml-auto shrink-0 text-xs font-semibold text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-0.5 whitespace-nowrap"
          >
            <Plus className="w-3 h-3" /> Channel
          </button>
        </div>
      </div>

      {/* Scrollable list body */}
      <div className="bg-white">
        {loading && rooms.length === 0 && (
          <div className="py-10 text-center text-sm text-gray-500 inline-flex items-center justify-center gap-2 w-full">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading rooms…
          </div>
        )}
        {error && (
          <div className="m-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 px-3 py-2 text-xs inline-flex items-start gap-1.5">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <div>Couldn't load rooms: {error}</div>
          </div>
        )}
        {!loading && !error && rooms.length === 0 && (
          <div className="py-16 text-center">
            <MessageCircle className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <div className="text-sm font-semibold text-gray-700">
              {totalRooms === 0 ? 'No rooms yet' : 'No match'}
            </div>
            <div className="text-xs text-gray-500 mt-1 max-w-xs mx-auto">
              {totalRooms === 0 ? 'Tap + to start a DM or create a channel.' : 'Try a different search or filter.'}
            </div>
          </div>
        )}
        {rooms.map(r => (
          <RoomRow
            key={r.id}
            room={r}
            active={false}
            onClick={() => onSelect(r.id)}
          />
        ))}

        {/* Message search results — only when the user is typing a query.
            Each row shows the match + which room it's from. Tapping
            opens the room. */}
        {hasSearch && (
          <div className="border-t border-gray-100">
            <div className="px-4 pt-3 pb-1 text-[10px] font-bold text-gray-400 uppercase tracking-wider inline-flex items-center gap-2">
              Messages
              {searching && <Loader2 className="w-3 h-3 animate-spin text-gray-300" />}
              {!searching && (
                <span className="text-gray-300">
                  · {messageMatches.length} {messageMatches.length === 1 ? 'match' : 'matches'}
                </span>
              )}
            </div>
            {!searching && messageMatches.length === 0 && (
              <div className="px-4 py-3 text-xs text-gray-400">
                No messages match "{search}".
              </div>
            )}
            {messageMatches.map((r) => (
              <SearchHitRow
                key={r.message_id}
                hit={r}
                room={allRoomsById?.get(r.room_id)}
                query={search}
                onClick={() => onSelect(r.room_id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Modals */}
      {modal === 'dm' && (
        <NewDmModal onClose={() => setModal(null)} onPick={handleNewDm} />
      )}
      {modal === 'channel' && (
        <NewChannelModal onClose={() => setModal(null)} onCreate={handleNewChannel} />
      )}
    </div>
  )
}

// Single search-result row for the mobile message-search section.
function SearchHitRow({ hit, room, query, onClick }) {
  const dateLabel = fmtRelative(hit.created_at)
  const roomLabel = room?.display_name || hit.room_name || 'Room'
  const roomIcon  = (hit.room_kind || room?.kind) === 'channel' ? '#' : '@'
  return (
    <button
      onClick={onClick}
      className="w-full text-left px-4 py-2.5 border-b border-gray-50 hover:bg-gray-50 flex items-start gap-2.5"
    >
      <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold flex items-center justify-center shrink-0">
        {initialsOf(hit.sender_name)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[11px]">
          <span className="font-semibold text-gray-800 truncate">{hit.sender_name || 'Unknown'}</span>
          <span className="text-gray-300">·</span>
          <span className="text-gray-500 truncate">{roomIcon}{roomLabel}</span>
          <span className="ml-auto text-[10px] text-gray-400 shrink-0">{dateLabel}</span>
        </div>
        <div className="text-xs text-gray-700 mt-0.5 line-clamp-2">
          {highlightMatch(hit.body, query)}
        </div>
      </div>
    </button>
  )
}

// Highlight every case-insensitive substring match of `q` in `text` with a
// soft yellow background. Keeps the surrounding text intact.
function highlightMatch(text, q) {
  if (!text || !q) return text
  const needle = q.trim()
  if (!needle) return text
  const parts = text.split(new RegExp(`(${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'))
  return parts.map((p, i) =>
    p.toLowerCase() === needle.toLowerCase()
      ? <mark key={i} className="bg-yellow-100 text-gray-900 rounded px-0.5">{p}</mark>
      : <span key={i}>{p}</span>
  )
}

// ── Mobile — thread (full viewport) ─────────────────────────────────────────
// When a thread is active on mobile, this takes over the viewport. The
// MobileBottomNav is hidden via a body class (see TeamChatPage's effect)
// so the composer sits directly above the on-screen keyboard — no tabs
// sandwiched between them.
//
// Height uses 100dvh minus the TopToolbar so the layout respects the
// on-screen keyboard. The Thread component itself is a flex column whose
// scroll region stretches and composer anchors at the bottom.

function MobileThreadView({ room, me, onBack }) {
  // FULL-BLEED chat — covers the TopToolbar ("Good Evening, Robyn")
  // entirely like iMessage / Slack / WhatsApp. The thread's own back
  // button (ChevronLeft) is how the user gets back to the room list.
  //
  // With interactive-widget=resizes-content in the viewport meta,
  // 100dvh and position:fixed already respect the on-screen keyboard
  // on iOS 16.4+ / Chrome / Android, so the composer anchors to the
  // keyboard top with no visualViewport math — no composer drift, no
  // gap below.
  //
  // Scroll lock: `overflow: hidden` on the body is enough to kill the
  // background rubber-band without also pinning body position.
  // body.style.position='fixed' broke taps inside the composer when
  // the app ran in iOS standalone mode (home-screen PWA) because the
  // reflow interacted badly with iOS's keyboard-capture layer.
  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [])

  return (
    <div
      className="fixed inset-x-0 z-50 flex flex-col bg-white"
      style={{
        // Belt-and-suspenders. `interactive-widget=resizes-content` makes
        // modern iOS/Chrome shrink 100dvh when the keyboard opens; --vvh
        // / --vvt (from useKeyboardInsetSync) cover older iOS where the
        // layout viewport doesn't resize and iOS can also scroll the
        // page to center the focused input, offsetting the visual
        // viewport. Using both means the container always sits at the
        // true top of the visible area with the true visible height.
        top: 'var(--vvt, 0px)',
        height: 'var(--vvh, 100dvh)',
        // Safe-area insets: in iOS standalone (home-screen PWA) mode
        // with viewport-fit=cover, the viewport extends behind the
        // status bar at the top and the home indicator at the bottom.
        // Padding the container keeps the header + composer inside the
        // visible area. In Safari (non-standalone), these insets are
        // 0, so no visible change there.
        paddingTop: 'env(safe-area-inset-top)',
      }}
    >
      <Thread room={room} me={me} onBack={onBack} />
    </div>
  )
}

// ── Thread ───────────────────────────────────────────────────────────────────

function Thread({ room, me, onBack }) {
  const {
    messages, members, loading, error, sending,
    send, react, reactionsByMessage,
  } = useTeamChatMessages(room.id, me?.id)
  const scrollRef = useRef(null)
  const [draft, setDraft] = useState('')
  const [mentionQuery, setMentionQuery] = useState(null) // null = no popup; string = partial after '@'
  const textareaRef = useRef(null)
  // When set, composer sends with `reply_to_id` = this message. Cleared
  // on send or by tapping the X in the reply banner.
  const [replyingTo, setReplyingTo] = useState(null)
  // When set, bottom-sheet action menu is open for this message.
  const [actionSheetFor, setActionSheetFor] = useState(null)
  // Flip to true once we've forced a jump-to-bottom on the first batch
  // of messages. Prevents "stuck halfway up the thread" when opening a
  // DM with history — user always lands at the newest message.
  const didInitialScrollRef = useRef(false)

  // Auto-scroll logic.
  //   1. First render of a non-empty thread → jump to the bottom
  //      (opening a chat should land on the newest message, like
  //      iMessage / Slack).
  //   2. Subsequent message updates → jump only if the user is already
  //      near the bottom, so we don't yank them away mid-read of
  //      history.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || messages.length === 0) return
    if (!didInitialScrollRef.current) {
      el.scrollTop = el.scrollHeight
      didInitialScrollRef.current = true
      return
    }
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 200
    if (nearBottom) el.scrollTop = el.scrollHeight
  }, [messages])

  // Reset the "initial scroll" flag when the room changes so switching
  // rooms also drops us at the newest message.
  useEffect(() => {
    didInitialScrollRef.current = false
  }, [room.id])

  // When the scroll region itself resizes smaller — which is what
  // happens when the iOS keyboard opens (viewport shrinks, flex row
  // shrinks) — re-pin the scroll to the bottom. Without this, focusing
  // the composer leaves the newest message hidden behind the composer:
  // the list didn't move, but the visible area did.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let prevH = el.clientHeight
    const ro = new ResizeObserver(() => {
      const h = el.clientHeight
      if (h < prevH) {
        // Shrink → scroll to bottom so the newest message stays
        // visible. We leave growth alone so the user's scroll
        // position is preserved if the keyboard dismisses.
        el.scrollTop = el.scrollHeight
      }
      prevH = h
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  async function handleSend(e) {
    e?.preventDefault()
    if (!draft.trim() || sending) return
    const body = draft
    const replyToId = replyingTo?.id || null
    setDraft('')
    setMentionQuery(null)
    setReplyingTo(null)
    const r = await send(body, { replyToId })
    if (!r.ok) {
      setDraft(body) // restore so user can retry
      setReplyingTo(replyingTo)
      alert(`Send failed: ${r.error}`)
    }
  }

  async function handleQuickReaction(messageId, emoji) {
    setActionSheetFor(null)
    await react(messageId, emoji)
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend(e)
    }
  }

  function handleDraftChange(e) {
    const v = e.target.value
    setDraft(v)
    // Watch for an open @-token at or near the cursor. If present, show
    // the autocomplete popup.
    const caret = e.target.selectionStart || v.length
    const slice = v.slice(0, caret)
    const m = slice.match(/@([A-Za-z0-9_\-]*)$/)
    setMentionQuery(m ? m[1] : null)
  }

  function insertMention(staffRow) {
    const el = textareaRef.current
    if (!el) return
    const caret = el.selectionStart || draft.length
    const before = draft.slice(0, caret).replace(/@([A-Za-z0-9_\-]*)$/, `@${staffRow.first_name} `)
    const after = draft.slice(caret)
    const next = before + after
    setDraft(next)
    setMentionQuery(null)
    setTimeout(() => {
      el.focus()
      const pos = before.length
      el.setSelectionRange(pos, pos)
    }, 0)
  }

  const mentionMatches = useMemo(() => {
    if (mentionQuery === null) return []
    const q = mentionQuery.toLowerCase()
    return members
      .filter(m => m.id !== me?.id)
      .filter(m => !q ||
        (m.first_name || '').toLowerCase().startsWith(q) ||
        (m.last_name  || '').toLowerCase().startsWith(q))
      .slice(0, 6)
  }, [mentionQuery, members, me?.id])

  const title = room.kind === 'channel' ? room.name : room.display_name

  return (
    <>
      {/* Header. Bumped vertical padding and the gap between the title
          row and the "N members" sub-row so the two don't crowd each
          other on mobile — Roman specifically called this out.
          shrink-0 so the header can't be squeezed by the flex-1 scroll
          region when the viewport shrinks (keyboard open on a short
          device). */}
      <div className="shrink-0 px-4 py-3 border-b border-gray-100 flex items-center gap-3 bg-gray-50">
        <button onClick={onBack} className="md:hidden p-1 rounded hover:bg-gray-200 text-gray-600">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-base font-semibold text-gray-900 truncate inline-flex items-center gap-2">
            {room.kind === 'channel' ? <Hash className="w-4 h-4 text-gray-400" /> : <MessageCircle className="w-4 h-4 text-gray-400" />}
            {title}
          </div>
          <div className="text-xs text-gray-500 inline-flex items-center gap-1.5 mt-1">
            <UsersIcon className="w-3.5 h-3.5" /> {members.length} {members.length === 1 ? 'member' : 'members'}
          </div>
        </div>
      </div>

      {/* Scroll region. `overscroll-contain` tells iOS Safari to stop
          the scroll at the list boundary instead of bubbling it up to
          the (fixed) body — without this, swiping inside a list that's
          already at the top/bottom scrolls the page behind the thread,
          which reads as "scrolling backwards" to the user. `touch-pan-y`
          declares vertical-only panning so iOS stops guessing. */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 space-y-3 bg-white"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {loading && (
          <div className="text-center text-sm text-gray-500 inline-flex items-center justify-center gap-2 w-full py-10">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading…
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 text-rose-800 px-3 py-2 text-xs">
            {error}
          </div>
        )}
        {!loading && messages.length === 0 && !error && (
          <div className="text-center text-xs text-gray-400 py-8">
            {room.kind === 'channel' ? 'No messages in this channel yet. Start the thread.' : 'Say hi 👋'}
          </div>
        )}
        {messages.map((m, i) => (
          <MessageBubble
            key={m.id}
            msg={m}
            mine={m.sender_id === me?.id}
            showSender={i === 0 || messages[i - 1].sender_id !== m.sender_id}
            reactions={reactionsByMessage.get(m.id) || []}
            meId={me?.id}
            onReact={(emoji) => react(m.id, emoji)}
            onOpenActions={() => setActionSheetFor(m)}
          />
        ))}
      </div>

      {/* Composer. shrink-0 so it stays visible no matter how small
          the viewport gets (keyboard open). Bottom padding max()'s the
          usual p-3 with the iOS home-indicator safe-area inset so the
          send button isn't clipped on devices with a bottom indicator. */}
      <div
        className="shrink-0 border-t border-gray-100 bg-white px-3 pt-3 relative"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        {/* Reply banner — shown when the user picks "Reply" from the
            action sheet. Send includes reply_to_id until cleared. */}
        {replyingTo && (
          <div className="mb-2 flex items-start gap-2 bg-indigo-50 border border-indigo-100 rounded-lg px-2.5 py-1.5">
            <Reply className="w-3.5 h-3.5 text-indigo-500 mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1 text-[11px] leading-tight">
              <div className="font-bold text-indigo-700">
                Replying to {replyingTo.sender?.full_name || 'message'}
              </div>
              <div className="text-gray-600 truncate">{replyingTo.body}</div>
            </div>
            <button
              type="button"
              onClick={() => setReplyingTo(null)}
              className="shrink-0 p-1 rounded hover:bg-indigo-100 text-indigo-500"
              aria-label="Cancel reply"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {mentionMatches.length > 0 && (
          <div className="absolute bottom-full left-3 right-3 mb-1 rounded-lg border border-gray-200 bg-white shadow-lg overflow-hidden z-10">
            <div className="px-3 py-1.5 text-[10px] font-semibold text-gray-500 uppercase tracking-wide bg-gray-50 border-b border-gray-100 inline-flex items-center gap-1">
              <AtSign className="w-3 h-3" /> Mention
            </div>
            {mentionMatches.map(m => (
              <button
                key={m.id}
                type="button"
                onMouseDown={e => e.preventDefault()} // keep focus on textarea
                onClick={() => insertMention(m)}
                className="w-full text-left px-3 py-2 text-sm hover:bg-indigo-50 flex items-center gap-2"
              >
                <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold inline-flex items-center justify-center">
                  {initialsOf(m.full_name)}
                </div>
                <span className="font-medium text-gray-900">{m.full_name}</span>
              </button>
            ))}
          </div>
        )}
        <form onSubmit={handleSend} className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={handleDraftChange}
            onKeyDown={handleKeyDown}
            placeholder={`Message ${room.kind === 'channel' ? '#' + title : title}…`}
            rows={1}
            className="flex-1 resize-none px-3 py-2 text-base rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 max-h-32"
          />
          <button
            type="submit"
            disabled={!draft.trim() || sending}
            // Prevent the textarea from blurring when the user taps
            // the button. On iOS Safari, blur-before-click causes the
            // keyboard-dismiss animation to shift the button between
            // touchstart and touchend — iOS then decides the tap
            // missed, the click never fires, and the user has to tap
            // AGAIN to actually send. onPointerDown + preventDefault
            // keeps focus in the textarea so the keyboard stays open,
            // the button doesn't move, and the first tap sends.
            onPointerDown={e => e.preventDefault()}
            onClick={handleSend}
            className="shrink-0 p-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </form>
      </div>

      {/* Message action sheet — Slack/iMessage style. Opens when the user
          taps a message. Row of quick emoji reactions on top; Reply / Copy
          / Delete beneath. */}
      {actionSheetFor && (
        <MessageActionSheet
          msg={actionSheetFor}
          mine={actionSheetFor.sender_id === me?.id}
          onClose={() => setActionSheetFor(null)}
          onReact={(emoji) => handleQuickReaction(actionSheetFor.id, emoji)}
          onReply={() => { setReplyingTo(actionSheetFor); setActionSheetFor(null); textareaRef.current?.focus() }}
          onCopy={() => { navigator.clipboard?.writeText(actionSheetFor.body || ''); setActionSheetFor(null) }}
        />
      )}
    </>
  )
}

// ── MessageActionSheet ──────────────────────────────────────────────────────

function MessageActionSheet({ msg, mine, onClose, onReact, onReply, onCopy }) {
  // Anchor the sheet to the *visible* bottom edge, not the layout
  // bottom. On iOS Safari, `bottom: 0` sits behind the keyboard; we
  // offset by --kb-inset-bottom so the sheet rises above it.
  //
  // We also cap the height to the visualViewport minus 60px of top
  // breathing room and make the body scroll internally — that way the
  // Reply / Copy / Delete / Cancel row can never clip off-screen when
  // the viewport is short (Safari with URL bar + keyboard up).
  return (
    <>
      <div className="fixed inset-0 bg-black/40 z-40" onClick={onClose} />
      <div
        className="fixed left-0 right-0 z-50 bg-white rounded-t-2xl shadow-2xl p-3 flex flex-col"
        style={{
          bottom: 'var(--kb-inset-bottom, 0px)',
          maxHeight: 'calc(var(--vvh, 100dvh) - 60px)',
          paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        }}
      >
        {/* Quick-reactions row — grid-cols-6 gives each emoji an exact
            1/6 slot so the last one (✅) can't get clipped off, no
            matter the screen width. */}
        <div className="grid grid-cols-6 gap-1 py-2 mb-2 px-1 bg-gray-50 rounded-xl">
          {QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              onClick={() => onReact(emoji)}
              className="h-11 rounded-full hover:bg-white active:bg-white active:scale-95 text-2xl inline-flex items-center justify-center transition-transform"
            >
              {emoji}
            </button>
          ))}
        </div>

        {/* Scrollable body — preview + actions. Flex-1 so the Cancel
            button below stays pinned at the bottom of the sheet. */}
        <div className="flex-1 overflow-y-auto min-h-0">
          <div className="mb-2 px-2 py-1.5 bg-gray-50 rounded-lg">
            <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
              {msg.sender?.full_name || 'Message'}
            </div>
            <div className="text-xs text-gray-700 line-clamp-2">{msg.body}</div>
          </div>
          <SheetAction icon={Reply} label="Reply" onClick={onReply} />
          <SheetAction icon={Copy}  label="Copy"  onClick={onCopy} />
          {mine && (
            <SheetAction
              icon={Trash2} label="Delete" tone="danger"
              onClick={onClose} disabled note="coming soon"
            />
          )}
        </div>

        <button
          onClick={onClose}
          className="shrink-0 w-full mt-2 h-11 rounded-xl bg-gray-100 hover:bg-gray-200 text-sm font-bold text-gray-700"
        >
          Cancel
        </button>
      </div>
    </>
  )
}

function SheetAction({ icon: Icon, label, onClick, tone = 'default', disabled, note }) {
  const color = tone === 'danger' ? 'text-rose-600' : 'text-gray-900'
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`w-full flex items-center gap-3 px-3 h-11 rounded-xl text-sm font-semibold ${color} hover:bg-gray-50 disabled:opacity-40`}
    >
      <Icon className="w-4 h-4" />
      {label}
      {note && <span className="ml-auto text-[10px] font-normal text-gray-400">{note}</span>}
    </button>
  )
}

// ── MessageBubble ────────────────────────────────────────────────────────────

function MessageBubble({ msg, mine, showSender, reactions, meId, onReact, onOpenActions }) {
  const senderName = msg.sender?.full_name || 'Unknown'
  const deleted    = !!msg.deleted_at
  // Group reactions by emoji → count + whether I'm in it
  const grouped = useMemo(() => {
    const m = new Map()
    for (const r of reactions || []) {
      const e = m.get(r.emoji) || { count: 0, mine: false }
      e.count += 1
      if (r.user_id === meId) e.mine = true
      m.set(r.emoji, e)
    }
    return [...m.entries()]
  }, [reactions, meId])

  return (
    <div className={`flex items-start gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
      {showSender ? (
        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${mine ? 'bg-indigo-600 text-white' : 'bg-indigo-100 text-indigo-700'}`}>
          {initialsOf(senderName)}
        </div>
      ) : (
        <div className="w-8 shrink-0" />
      )}
      <div className={`max-w-[75%] ${mine ? 'items-end' : 'items-start'} flex flex-col`}>
        {showSender && (
          <div className={`text-[11px] mb-0.5 ${mine ? 'text-right text-indigo-600' : 'text-gray-500'}`}>
            <span className="font-semibold">{mine ? 'You' : senderName}</span>
            <span className="ml-1.5 text-gray-400">{fmtTime(msg.created_at)}</span>
          </div>
        )}
        {/* If this message is itself a reply, show a tiny quote block
            above the bubble — Slack-style. Faded when the parent was
            deleted. We also guard on reply_to_id because PostgREST's
            embedded join returns an empty-looking object (not null) for
            rows with a NULL FK, which would otherwise render the chip. */}
        {msg.reply_to_id && msg.reply_to && (
          <div className={`mb-1 max-w-full ${mine ? 'self-end' : 'self-start'}`}>
            <div className={`
              rounded-lg border-l-2 pl-2 pr-2 py-1 text-[11px] leading-tight
              ${mine ? 'border-indigo-300 bg-indigo-50/60 text-indigo-900'
                     : 'border-gray-300 bg-gray-50 text-gray-700'}
            `}>
              <div className="font-bold">
                {msg.reply_to.sender?.full_name || 'Message'}
              </div>
              <div className={`truncate ${msg.reply_to.deleted_at ? 'italic opacity-60' : ''}`}>
                {msg.reply_to.deleted_at ? '(deleted)' : (msg.reply_to.body || '').slice(0, 140)}
              </div>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={onOpenActions}
          className={`text-left px-3 py-2 rounded-2xl text-sm whitespace-pre-wrap break-words
            ${mine
              ? 'bg-indigo-600 text-white rounded-br-sm'
              : 'bg-gray-100 text-gray-900 rounded-bl-sm'}
            ${deleted ? 'italic opacity-60' : ''}
            active:brightness-95 transition
          `}
        >
          {deleted ? '(message deleted)' : renderBodyWithMentions(msg.body)}
        </button>

        {/* Reaction chips. Tapping one toggles my participation; the row
            of chips sits flush under the bubble on the sender's side. */}
        {grouped.length > 0 && (
          <div className={`mt-1 flex flex-wrap gap-1 ${mine ? 'justify-end' : 'justify-start'}`}>
            {grouped.map(([emoji, { count, mine: iReacted }]) => (
              <button
                key={emoji}
                onClick={() => onReact(emoji)}
                className={`
                  inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11px] font-bold
                  border transition-colors
                  ${iReacted
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                    : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'}
                `}
              >
                <span className="text-sm leading-none">{emoji}</span>
                <span className="tabular-nums">{count}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function renderBodyWithMentions(body) {
  if (!body) return null
  const parts = body.split(/(@[A-Za-z0-9_\-]+)/g)
  return parts.map((p, i) =>
    p.startsWith('@')
      ? <span key={i} className="bg-indigo-200/60 text-indigo-900 px-0.5 rounded font-medium">{p}</span>
      : <span key={i}>{p}</span>
  )
}

// ── Modals ───────────────────────────────────────────────────────────────────

function NewDmModal({ onClose, onPick, currentStaffId }) {
  const [staff, setStaff]     = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)
  const [q, setQ] = useState('')

  useEffect(() => {
    listChatableStaff()
      .then(r => { setStaff(r); setLoading(false) })
      .catch(e => { setError(e.message); setLoading(false) })
  }, [])

  const matches = useMemo(() => {
    const query = q.trim().toLowerCase()
    return staff
      .filter(s => s.id !== currentStaffId)
      .filter(s => !query || (s.full_name || '').toLowerCase().includes(query))
  }, [staff, q, currentStaffId])

  return (
    <Overlay onClose={onClose} title="New direct message">
      <div className="relative mb-3">
        <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          autoFocus
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Search staff…"
          className="w-full pl-8 pr-3 py-2 text-sm rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>
      <div className="max-h-80 overflow-y-auto -mx-2">
        {loading && <div className="text-center text-xs text-gray-400 py-6">Loading…</div>}
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 text-rose-800 px-3 py-2 text-xs mx-2">
            Can't load staff: {error}
          </div>
        )}
        {!loading && !error && matches.length === 0 && (
          <div className="text-center text-xs text-gray-500 py-6 px-4">
            {q.trim()
              ? 'No match'
              : staff.length === 0
                ? 'No active staff in the roster. Add some under Staff → Profile Database.'
                : 'Only you are in the roster right now.'}
          </div>
        )}
        {matches.map(s => (
          <button
            key={s.id}
            onClick={() => onPick(s.id)}
            className="w-full text-left px-2 py-2 rounded hover:bg-indigo-50 flex items-center gap-2"
          >
            <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center justify-center">
              {initialsOf(s.full_name)}
            </div>
            <span className="text-sm font-medium text-gray-900 flex-1">{s.full_name}</span>
            {!s.auth_user_id && (
              <span className="text-[10px] text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                no login yet
              </span>
            )}
          </button>
        ))}
      </div>
    </Overlay>
  )
}

function NewChannelModal({ onClose, onCreate, currentStaffId }) {
  const [name, setName]       = useState('')
  const [picked, setPicked]   = useState(new Set())
  const [staff, setStaff]     = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [q, setQ] = useState('')

  useEffect(() => {
    listChatableStaff()
      .then(r => { setStaff(r); setLoading(false) })
      .catch(e => { setError(e.message); setLoading(false) })
  }, [])

  function toggle(id) {
    setPicked(prev => {
      const n = new Set(prev)
      if (n.has(id)) n.delete(id); else n.add(id)
      return n
    })
  }

  async function handleCreate() {
    if (!name.trim() || submitting) return
    setSubmitting(true)
    try {
      await onCreate(name.trim(), Array.from(picked))
    } catch (e) {
      alert(`Create failed: ${e.message}`)
    } finally { setSubmitting(false) }
  }

  const matches = useMemo(() => {
    const query = q.trim().toLowerCase()
    return staff
      .filter(s => s.id !== currentStaffId)
      .filter(s => !query || (s.full_name || '').toLowerCase().includes(query))
  }, [staff, q, currentStaffId])

  return (
    <Overlay onClose={onClose} title="New channel">
      <input
        autoFocus
        value={name}
        onChange={e => setName(e.target.value)}
        placeholder="Channel name (e.g. room-7, admin, kudos)…"
        className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 mb-3"
      />
      <div className="text-xs font-semibold text-gray-700 mb-1">Add members</div>
      <div className="relative mb-2">
        <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Search staff…"
          className="w-full pl-8 pr-3 py-2 text-sm rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>
      <div className="max-h-60 overflow-y-auto -mx-2 mb-3">
        {loading && <div className="text-center text-xs text-gray-400 py-6">Loading…</div>}
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 text-rose-800 px-3 py-2 text-xs mx-2">
            Can't load staff: {error}
          </div>
        )}
        {!loading && !error && matches.length === 0 && (
          <div className="text-center text-xs text-gray-500 py-6 px-4">
            {q.trim() ? 'No match' : 'No other active staff in the roster yet.'}
          </div>
        )}
        {!loading && !error && matches.map(s => (
          <label key={s.id} className="w-full text-left px-2 py-2 rounded hover:bg-indigo-50 flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={picked.has(s.id)}
              onChange={() => toggle(s.id)}
              className="rounded border-gray-300"
            />
            <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold inline-flex items-center justify-center">
              {initialsOf(s.full_name)}
            </div>
            <span className="text-sm text-gray-900 flex-1">{s.full_name}</span>
            {!s.auth_user_id && (
              <span className="text-[10px] text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                no login yet
              </span>
            )}
          </label>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={handleCreate}
          disabled={!name.trim() || submitting}
          className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Hash className="w-4 h-4" />}
          Create channel
        </button>
      </div>
    </Overlay>
  )
}

function Overlay({ title, children, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-gray-200 p-4"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <div className="text-sm font-bold text-gray-900">{title}</div>
          <button onClick={onClose} className="p-1 rounded hover:bg-gray-100 text-gray-500">
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

// ── small helpers ────────────────────────────────────────────────────────────

function FilterPill({ active, children, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`
        px-2.5 py-1 text-xs font-medium rounded-full border transition-colors
        ${active
          ? 'bg-indigo-600 border-indigo-600 text-white'
          : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'}
      `}
    >
      {children}
    </button>
  )
}

function initialsOf(name) {
  if (!name) return '·'
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase() || '·'
}

function fmtRelative(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const diffMs = Date.now() - d.getTime()
  const mins = Math.floor(diffMs / 60_000)
  if (mins < 1)   return 'now'
  if (mins < 60)  return `${mins}m`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24)   return `${hrs}h`
  const days = Math.floor(hrs / 24)
  if (days < 7)   return `${days}d`
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function fmtTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}
