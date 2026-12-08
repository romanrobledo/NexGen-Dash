-- ============================================================================
-- Team Chat — nuclear reset.
--
-- Drops everything team-chat-schema.sql created, so a re-run of the main
-- schema starts from a blank slate. Safe to run multiple times. Does NOT
-- touch role_permissions rows (those survive so permissions don't need
-- re-seeding manually).
--
-- Only run this if a partial team-chat-schema.sql run left you in an
-- inconsistent state. Otherwise the main schema is idempotent.
-- ============================================================================

-- ── 1. Drop publication memberships ──────────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication_tables
             WHERE pubname = 'supabase_realtime' AND tablename = 'team_chat_mentions') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.team_chat_mentions';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables
             WHERE pubname = 'supabase_realtime' AND tablename = 'team_chat_messages') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.team_chat_messages';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables
             WHERE pubname = 'supabase_realtime' AND tablename = 'team_chat_room_members') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.team_chat_room_members';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables
             WHERE pubname = 'supabase_realtime' AND tablename = 'team_chat_rooms') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.team_chat_rooms';
  END IF;
END$$;

-- ── 2. Drop RPCs ─────────────────────────────────────────────────────────────
DROP FUNCTION IF EXISTS public.send_chat_message(uuid, text);
DROP FUNCTION IF EXISTS public.mark_room_read(uuid);
DROP FUNCTION IF EXISTS public.create_channel(text, uuid[]);
DROP FUNCTION IF EXISTS public.get_or_create_dm(uuid);
DROP FUNCTION IF EXISTS public.is_chat_room_member(uuid);
DROP FUNCTION IF EXISTS public.dm_key_for(uuid, uuid);
DROP FUNCTION IF EXISTS public.current_staff_id();

-- ── 3. Drop tables (CASCADE handles policies + indexes + FKs) ───────────────
DROP TABLE IF EXISTS public.team_chat_mentions     CASCADE;
DROP TABLE IF EXISTS public.team_chat_messages     CASCADE;
DROP TABLE IF EXISTS public.team_chat_room_members CASCADE;
DROP TABLE IF EXISTS public.team_chat_rooms        CASCADE;

-- Verify (should return zero rows):
--   SELECT tablename FROM pg_tables WHERE tablename LIKE 'team_chat_%';
--   SELECT proname  FROM pg_proc   WHERE proname  IN ('current_staff_id','is_chat_room_member','dm_key_for','get_or_create_dm','create_channel','send_chat_message','mark_room_read');
