-- ============================================================================
-- Team Chat — internal staff-to-staff chat (channels + DMs).
--
-- Ships four tables, a membership helper, RLS, four RPCs, and the Realtime
-- publication wiring. Run this once in Supabase SQL editor; it's idempotent
-- (CREATE TABLE IF NOT EXISTS + the partial-run guard at the top), so a
-- safely-aborted earlier run can be re-executed without hand-editing.
--
-- Tables (all `team_chat_*` — NOT `chat_*` — because the AI Chat feature
-- already owns `chat_sessions` + `chat_messages` via
-- supabase/migrations/phase1_ai_operational.sql, and CREATE TABLE
-- IF NOT EXISTS silently skips when a name is taken. Kept the prefix
-- explicit so re-runs can never collide.)
--   team_chat_rooms         — one row per channel or DM
--   team_chat_room_members  — room ↔ staff membership + per-member last_read_at
--   team_chat_messages      — one row per sent message (soft delete, edit history)
--   team_chat_mentions      — @mention index: "which staff was mentioned in which
--                             message" → drives the global unread-mentions badge
--
-- Identity: everything keys on public.staff(id). RLS predicates look up the
-- current staff row via (SELECT id FROM staff WHERE auth_user_id = auth.uid()).
--
-- See src/lib/teamChat.js for the client-side API that wraps this schema.
-- ============================================================================

-- Guard: fail loudly if a prior partial run left tables without the columns
-- this file adds today. Same pattern as facility-incidents-schema.sql.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables
             WHERE table_schema = 'public' AND table_name = 'team_chat_rooms')
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'team_chat_rooms'
                       AND column_name = 'kind')
  THEN
    RAISE EXCEPTION 'team_chat_rooms exists without `kind` column — drop it first (DROP TABLE public.team_chat_rooms CASCADE;) if empty, or add the column manually, then re-run.';
  END IF;
END$$;

-- ── team_chat_rooms ───────────────────────────────────────────────────────────────
-- Both channels and DMs live here. `kind` distinguishes them so one set of
-- RLS policies + one message table covers both.
--
-- DM uniqueness: `dm_key` is `LEAST(a,b)||'-'||GREATEST(a,b)` so a pair of
-- staff only ever gets ONE DM room. Enforced by a partial UNIQUE index below.
-- Channels keep dm_key NULL and are identified by name + creator.
CREATE TABLE IF NOT EXISTS public.team_chat_rooms (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  kind        text        NOT NULL CHECK (kind IN ('dm', 'channel')),
  name        text,                             -- null for DMs
  dm_key      text,                             -- see below; null for channels
  created_by  uuid        REFERENCES public.staff(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CHECK ((kind = 'channel' AND name IS NOT NULL) OR
         (kind = 'dm'      AND dm_key IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS team_chat_rooms_dm_key_unique
  ON public.team_chat_rooms (dm_key)
  WHERE kind = 'dm';

CREATE INDEX IF NOT EXISTS team_chat_rooms_created_at_idx
  ON public.team_chat_rooms (created_at DESC)
  WHERE archived_at IS NULL;

-- ── team_chat_room_members ────────────────────────────────────────────────────────
-- One row per (room, staff) pair. last_read_at drives the per-member unread
-- count; muted silences notifications without leaving the room.
CREATE TABLE IF NOT EXISTS public.team_chat_room_members (
  room_id      uuid        NOT NULL REFERENCES public.team_chat_rooms(id) ON DELETE CASCADE,
  staff_id     uuid        NOT NULL REFERENCES public.staff(id)      ON DELETE CASCADE,
  joined_at    timestamptz NOT NULL DEFAULT now(),
  last_read_at timestamptz NOT NULL DEFAULT now(),
  muted        boolean     NOT NULL DEFAULT false,
  PRIMARY KEY (room_id, staff_id)
);

CREATE INDEX IF NOT EXISTS team_chat_room_members_staff_idx
  ON public.team_chat_room_members (staff_id);

-- ── team_chat_messages ────────────────────────────────────────────────────────────
-- Soft-delete via deleted_at + a `[deleted]` placeholder body so threads don't
-- renumber or shift when someone redacts. `attachments` is forward-compat for
-- Phase D (file uploads via Supabase Storage) — unused by the first-pass UI.
CREATE TABLE IF NOT EXISTS public.team_chat_messages (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id     uuid        NOT NULL REFERENCES public.team_chat_rooms(id) ON DELETE CASCADE,
  sender_id   uuid        NOT NULL REFERENCES public.staff(id)      ON DELETE SET NULL,
  body        text        NOT NULL,
  attachments jsonb       NOT NULL DEFAULT '[]'::jsonb,
  edited_at   timestamptz,
  deleted_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS team_chat_messages_room_created_idx
  ON public.team_chat_messages (room_id, created_at DESC);

-- ── team_chat_mentions ────────────────────────────────────────────────────────────
-- Populated by send_chat_message RPC when the body contains @mentions that
-- resolve to a room member. Separate from team_chat_messages because a message can
-- mention multiple people and we want cheap "any unread mentions for me?"
-- queries without parsing bodies at read time.
CREATE TABLE IF NOT EXISTS public.team_chat_mentions (
  message_id          uuid        NOT NULL REFERENCES public.team_chat_messages(id) ON DELETE CASCADE,
  mentioned_staff_id  uuid        NOT NULL REFERENCES public.staff(id)         ON DELETE CASCADE,
  created_at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, mentioned_staff_id)
);

CREATE INDEX IF NOT EXISTS team_chat_mentions_staff_idx
  ON public.team_chat_mentions (mentioned_staff_id, created_at DESC);

-- ── Helpers ──────────────────────────────────────────────────────────────────

-- The current session's staff id. Null if the auth user has no staff row —
-- which is a hard-stop for every RLS policy below (no staff row = no access).
CREATE OR REPLACE FUNCTION public.current_staff_id()
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT id FROM public.staff WHERE auth_user_id = auth.uid() LIMIT 1
$$;

-- Membership check — the one predicate every chat_* policy reuses. SECURITY
-- DEFINER so it bypasses team_chat_room_members' own RLS (which would otherwise
-- recurse through this function).
CREATE OR REPLACE FUNCTION public.is_chat_room_member(p_room_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.team_chat_room_members
    WHERE room_id  = p_room_id
      AND staff_id = public.current_staff_id()
  )
$$;

-- Canonical DM key for a pair of staff ids — same ordering regardless of
-- which side calls, so the UNIQUE index catches duplicates.
CREATE OR REPLACE FUNCTION public.dm_key_for(a uuid, b uuid)
RETURNS text
LANGUAGE sql IMMUTABLE
AS $$ SELECT LEAST(a::text, b::text) || '|' || GREATEST(a::text, b::text) $$;

-- ── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.team_chat_rooms        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_chat_room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_chat_messages     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_chat_mentions     ENABLE ROW LEVEL SECURITY;

-- team_chat_rooms — members see rooms they belong to; any authenticated staff can
-- create a room (channel creation UI gates on `nav_team_chat_create_channel`
-- in the frontend); creators can update their own rooms (rename/archive).
DROP POLICY IF EXISTS team_chat_rooms_select ON public.team_chat_rooms;
CREATE POLICY team_chat_rooms_select ON public.team_chat_rooms
  FOR SELECT USING (public.is_chat_room_member(id));

DROP POLICY IF EXISTS team_chat_rooms_insert ON public.team_chat_rooms;
CREATE POLICY team_chat_rooms_insert ON public.team_chat_rooms
  FOR INSERT WITH CHECK (public.current_staff_id() IS NOT NULL);

DROP POLICY IF EXISTS team_chat_rooms_update ON public.team_chat_rooms;
CREATE POLICY team_chat_rooms_update ON public.team_chat_rooms
  FOR UPDATE USING (created_by = public.current_staff_id())
             WITH CHECK (created_by = public.current_staff_id());

-- team_chat_room_members — members see other members of the SAME room (not every
-- member row in the DB). Inserts handled by the RPCs (SECURITY DEFINER), so
-- the only user-facing write-path is UPDATE last_read_at on my own row.
DROP POLICY IF EXISTS team_chat_room_members_select ON public.team_chat_room_members;
CREATE POLICY team_chat_room_members_select ON public.team_chat_room_members
  FOR SELECT USING (public.is_chat_room_member(room_id));

DROP POLICY IF EXISTS team_chat_room_members_update_self ON public.team_chat_room_members;
CREATE POLICY team_chat_room_members_update_self ON public.team_chat_room_members
  FOR UPDATE USING (staff_id = public.current_staff_id())
             WITH CHECK (staff_id = public.current_staff_id());

-- team_chat_messages — members see; sender writes; sender can edit/soft-delete
-- their own. Soft delete writes deleted_at + replaces body in the UI.
DROP POLICY IF EXISTS team_chat_messages_select ON public.team_chat_messages;
CREATE POLICY team_chat_messages_select ON public.team_chat_messages
  FOR SELECT USING (public.is_chat_room_member(room_id));

DROP POLICY IF EXISTS team_chat_messages_insert ON public.team_chat_messages;
CREATE POLICY team_chat_messages_insert ON public.team_chat_messages
  FOR INSERT WITH CHECK (
    sender_id = public.current_staff_id()
    AND public.is_chat_room_member(room_id)
  );

DROP POLICY IF EXISTS team_chat_messages_update_self ON public.team_chat_messages;
CREATE POLICY team_chat_messages_update_self ON public.team_chat_messages
  FOR UPDATE USING (sender_id = public.current_staff_id())
             WITH CHECK (sender_id = public.current_staff_id());

-- team_chat_mentions — mentioned user sees their own mentions; message sender
-- sees all mentions they created.
DROP POLICY IF EXISTS team_chat_mentions_select ON public.team_chat_mentions;
CREATE POLICY team_chat_mentions_select ON public.team_chat_mentions
  FOR SELECT USING (
    mentioned_staff_id = public.current_staff_id()
    OR EXISTS (
      SELECT 1 FROM public.team_chat_messages m
      WHERE m.id = team_chat_mentions.message_id
        AND m.sender_id = public.current_staff_id()
    )
  );

-- ── RPCs ─────────────────────────────────────────────────────────────────────

-- get_or_create_dm — idempotent. Returns the DM room between current staff
-- and other_staff_id. Creates both member rows on first call.
CREATE OR REPLACE FUNCTION public.get_or_create_dm(other_staff_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  me_id      uuid := public.current_staff_id();
  dm_key_val text;
  found_id   uuid;
BEGIN
  IF me_id IS NULL THEN RAISE EXCEPTION 'no staff row for current user'; END IF;
  IF other_staff_id IS NULL OR other_staff_id = me_id THEN
    RAISE EXCEPTION 'cannot DM self or null';
  END IF;

  dm_key_val := public.dm_key_for(me_id, other_staff_id);

  SELECT id INTO found_id FROM public.team_chat_rooms
    WHERE kind = 'dm' AND dm_key = dm_key_val LIMIT 1;
  IF found_id IS NOT NULL THEN RETURN found_id; END IF;

  INSERT INTO public.team_chat_rooms (kind, dm_key, created_by)
    VALUES ('dm', dm_key_val, me_id)
    RETURNING id INTO found_id;

  INSERT INTO public.team_chat_room_members (room_id, staff_id)
    VALUES (found_id, me_id), (found_id, other_staff_id)
    ON CONFLICT DO NOTHING;

  RETURN found_id;
END$$;

-- create_channel — creates a channel and adds the caller + every id in
-- member_staff_ids as members. De-dups member_staff_ids against the caller.
--
-- NOTE: the local variable is `v_room_id` (not `room_id`) because a plain
-- `room_id` would shadow the column of team_chat_room_members and plpgsql's
-- default variable_conflict=error would reject the embedded SELECT.
CREATE OR REPLACE FUNCTION public.create_channel(
  channel_name text,
  member_staff_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  me_id      uuid := public.current_staff_id();
  v_room_id  uuid;
BEGIN
  IF me_id IS NULL THEN RAISE EXCEPTION 'no staff row for current user'; END IF;
  IF channel_name IS NULL OR length(trim(channel_name)) = 0 THEN
    RAISE EXCEPTION 'channel name required';
  END IF;

  INSERT INTO public.team_chat_rooms (kind, name, created_by)
    VALUES ('channel', trim(channel_name), me_id)
    RETURNING id INTO v_room_id;

  -- Add the creator + every requested member. ARRAY-append caller, DISTINCT
  -- unnests, ON CONFLICT handles the overlap with the caller cleanly.
  INSERT INTO public.team_chat_room_members (room_id, staff_id)
  SELECT v_room_id, member_id
    FROM unnest(ARRAY[me_id] || COALESCE(member_staff_ids, ARRAY[]::uuid[])) AS member_id
    WHERE member_id IS NOT NULL
  ON CONFLICT DO NOTHING;

  RETURN v_room_id;
END$$;

-- send_chat_message — insert message + parse body for @mentions against
-- room members in a single transaction. Returns the new message id.
--
-- Mention parsing is intentionally simple: every token matching
-- `@[A-Za-z0-9_-]+` is looked up against first-name / last-name / full-name
-- of the room's members (case-insensitive, first exact match wins). Fancy
-- disambiguation lands if Roman ever hits a name collision he cares about.
CREATE OR REPLACE FUNCTION public.send_chat_message(
  p_room_id uuid,
  p_body    text
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  me_id   uuid := public.current_staff_id();
  msg_id  uuid;
  tok     text;
BEGIN
  IF me_id IS NULL THEN RAISE EXCEPTION 'no staff row for current user'; END IF;
  IF NOT public.is_chat_room_member(p_room_id) THEN
    RAISE EXCEPTION 'not a member of room %', p_room_id;
  END IF;
  IF p_body IS NULL OR length(trim(p_body)) = 0 THEN
    RAISE EXCEPTION 'body required';
  END IF;

  INSERT INTO public.team_chat_messages (room_id, sender_id, body)
    VALUES (p_room_id, me_id, trim(p_body))
    RETURNING id INTO msg_id;

  -- Mentions: every regexp_match hit resolves against room members by name.
  -- Explicit column alias `t(arr)` so arr[1] (the capture group) is read
  -- unambiguously — a bare `AS m` would conflate the row alias with the
  -- single-column access form.
  FOR tok IN
    SELECT DISTINCT lower(arr[1])
    FROM regexp_matches(p_body, '@([A-Za-z0-9_\-]+)', 'g') AS t(arr)
  LOOP
    INSERT INTO public.team_chat_mentions (message_id, mentioned_staff_id)
    SELECT msg_id, s.id
      FROM public.staff s
      JOIN public.team_chat_room_members rm ON rm.staff_id = s.id AND rm.room_id = p_room_id
     WHERE lower(s.first_name) = tok
        OR lower(s.last_name)  = tok
        OR lower(replace(s.full_name, ' ', '')) = tok
     LIMIT 1
    ON CONFLICT DO NOTHING;
  END LOOP;

  RETURN msg_id;
END$$;

-- mark_room_read — bump the caller's last_read_at for this room to now().
-- No-op if the caller isn't a member (returns false).
CREATE OR REPLACE FUNCTION public.mark_room_read(p_room_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  me_id uuid := public.current_staff_id();
BEGIN
  IF me_id IS NULL THEN RETURN false; END IF;
  UPDATE public.team_chat_room_members
     SET last_read_at = now()
   WHERE room_id = p_room_id AND staff_id = me_id;
  RETURN FOUND;
END$$;

-- ── Realtime publication ─────────────────────────────────────────────────────
-- Subscribe the client to INSERTs on team_chat_messages (and metadata changes on
-- team_chat_rooms / team_chat_room_members) via Supabase Realtime. RLS still applies
-- on the stream, so clients only see rows for their own rooms.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'team_chat_messages'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.team_chat_messages';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'team_chat_rooms'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.team_chat_rooms';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'team_chat_room_members'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.team_chat_room_members';
  END IF;
END$$;

-- ── role_permissions seed ────────────────────────────────────────────────────
-- Team Chat is a staff-wide surface — grant nav_team_chat to EVERY role that
-- already has any nav_* permission row. Opt-out is explicit (toggle to false
-- in /admin/permissions) rather than the usual CLOSED default, because
-- excluding a role from this one by accident would leave people stranded off
-- the internal chat for no good reason.
INSERT INTO public.role_permissions (role, permission_key, enabled)
SELECT DISTINCT role, 'nav_team_chat', true
  FROM public.role_permissions
 WHERE permission_key LIKE 'nav_%'
ON CONFLICT (role, permission_key) DO NOTHING;

-- Done. Verify with:
--   SELECT policyname FROM pg_policies WHERE tablename LIKE 'team_chat_%';
--   SELECT tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename LIKE 'team_chat_%';
--   SELECT role, enabled FROM public.role_permissions WHERE permission_key = 'nav_team_chat';
