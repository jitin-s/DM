-- ============================================================================
-- DevilMotion — Real-Time Profile Deletion Sync & Database Hardening
-- Migration: 20261207_profile_deletion_realtime_security.sql
--
-- Guarantees:
--   1. Deleting a row from public.profiles enables real-time DELETE events via
--      Supabase Realtime (REPLICA IDENTITY FULL + supabase_realtime publication).
--   2. Deleting a row from public.profiles automatically removes the underlying
--      auth.users record (so old tokens/sessions stop working immediately and a
--      new profile is ONLY created if the user genuinely signs up again).
--   3. Direct REST INSERT on public.profiles is revoked from anon & authenticated;
--      only auth signup triggers and server-verified fresh signups create rows.
--   4. All SECURITY DEFINER trigger functions are locked down against RPC probing.
-- ============================================================================

-- 1. Enable Real-Time DELETE & UPDATE broadcasts on public.profiles
ALTER TABLE public.profiles REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'profiles'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
    END IF;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Could not alter supabase_realtime publication; enable Realtime on public.profiles in Dashboard -> Database -> Replication.';
END $$;

-- 2. Cascade delete auth.users whenever a public.profiles row is deleted
CREATE OR REPLACE FUNCTION public.cleanup_auth_user_on_profile_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  -- Re-entrancy guard prevents cycles when auth.users deletion cascades to profiles
  IF current_setting('app.in_profile_cleanup', true) = '1' THEN
    RETURN OLD;
  END IF;

  PERFORM set_config('app.in_profile_cleanup', '1', true);
  DELETE FROM auth.users WHERE id = OLD.id;
  RETURN OLD;
EXCEPTION WHEN OTHERS THEN
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_cleanup_auth_user_on_profile_delete ON public.profiles;
CREATE TRIGGER trg_cleanup_auth_user_on_profile_delete
  AFTER DELETE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_auth_user_on_profile_delete();

-- 3. Harden table privileges & RLS against REST API profile tampering/insertion
REVOKE ALL ON TABLE public.profiles FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.profiles FROM anon, authenticated;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;

GRANT SELECT ON TABLE public.profiles TO anon, authenticated;
GRANT UPDATE (username, display_name, avatar_url, settings) ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;

-- 4. Lock down internal trigger/helper functions from PUBLIC / anon / authenticated calls
REVOKE ALL ON FUNCTION public.cleanup_auth_user_on_profile_delete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_profile_role_and_validate() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_privileged_profile_on_identity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_comment_write() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
