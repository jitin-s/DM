-- ============================================================================
-- DevilMotion — Complete All-In-One Auth, Admin, Royal VIP, Realtime & Grants Fix
-- Migration: 20261210_complete_fix_admins_vip_realtime.sql
--
-- Safe to run on ANY existing DevilMotion Supabase database:
--   1. Ensures profiles columns (role, is_premium, premium_tier, settings) exist.
--   2. Grants all required table, column, sequence, and RPC permissions cleanly.
--   3. Fixes Google OAuth signup triggers so new Google users NEVER fail with
--      "Database error saving new user" (handles raw_app_meta_data + identities,
--      safe username generation, avatar truncation, and unique fallbacks).
--   4. Elevates ALL 3 verified Google Admin + Royal VIP accounts (SHA-256 digests)
--      both on signup/login AND immediately via safe backfill of existing auth.users.
--   5. Enables Supabase Realtime DELETE/UPDATE sync + deletes auth.users whenever
--      a profiles row is deleted (so deleted users log out in real time and must
--      sign up again).
-- ============================================================================

-- 1. Ensure schema columns exist on public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role VARCHAR(16) NOT NULL DEFAULT 'user',
  ADD COLUMN IF NOT EXISTS is_premium BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS premium_tier VARCHAR(24) NULL,
  ADD COLUMN IF NOT EXISTS settings JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. Google-only Admin + Royal VIP verifier (SHA-256 digests only; zero plaintext emails)
-- Checks confirmed Google identity in auth.identities OR GoTrue raw_app_meta_data on signup
CREATE OR REPLACE FUNCTION public.is_privileged_google_identity(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    LEFT JOIN auth.identities i
      ON i.user_id = u.id
     AND i.provider = 'google'
    WHERE u.id = p_user_id
      AND (u.email_confirmed_at IS NOT NULL OR u.confirmed_at IS NOT NULL)
      AND encode(
        sha256(convert_to(LOWER(btrim(COALESCE(i.identity_data->>'email', u.email, ''))), 'UTF8')),
        'hex'
      ) IN (
        '429aba9735427d06353168a941a2b63996be7204cfa524a5da467f432eccb0d1',
        'ed413f209a92a72b9273ce4230072e94bca68c466c8985286a77cfc818f6e860',
        '7acad89c1c17bcb02934f7c979399a05c26b093db4422543b550adaeff326786'
      )
      AND (
        (
          i.id IS NOT NULL
          AND COALESCE((i.identity_data->>'email_verified')::BOOLEAN, TRUE) = TRUE
          AND LOWER(btrim(COALESCE(u.email, ''))) = LOWER(btrim(COALESCE(i.identity_data->>'email', u.email, '')))
        )
        OR (
          COALESCE(u.raw_app_meta_data->>'provider', '') = 'google'
          OR COALESCE(u.raw_app_meta_data->'providers', '[]'::jsonb) ? 'google'
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_privileged_google_identity(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_privileged_google_identity(UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.is_premium_google_identity(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT public.is_privileged_google_identity(p_user_id);
$$;

REVOKE ALL ON FUNCTION public.is_premium_google_identity(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_premium_google_identity(UUID) TO service_role;

-- 3. Trigger: Protect role, is_premium, premium_tier & VIP avatar frames from tampering
CREATE OR REPLACE FUNCTION public.protect_profile_role_and_validate()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_frame TEXT;
  v_is_admin_vip BOOLEAN;
BEGIN
  NEW.username := LEFT(regexp_replace(btrim(COALESCE(NEW.username, '')), '[^a-zA-Z0-9_]', '_', 'g'), 20);
  IF char_length(NEW.username) < 3 THEN
    NEW.username := 'u_' || SUBSTRING(REPLACE(NEW.id::TEXT, '-', ''), 1, 14);
  END IF;

  IF NEW.display_name IS NOT NULL THEN
    NEW.display_name := NULLIF(LEFT(btrim(NEW.display_name), 40), '');
  END IF;

  IF NEW.avatar_url IS NOT NULL THEN
    NEW.avatar_url := NULLIF(LEFT(btrim(NEW.avatar_url), 500), '');
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.id := OLD.id;
    NEW.created_at := OLD.created_at;
  END IF;

  v_is_admin_vip := public.is_privileged_google_identity(NEW.id);

  IF v_is_admin_vip THEN
    NEW.role := 'admin';
    NEW.is_premium := TRUE;
    NEW.premium_tier := 'royal_vip';
  ELSE
    IF current_setting('role', true) <> 'service_role' THEN
      IF TG_OP = 'INSERT' THEN
        NEW.role := 'user';
      ELSIF TG_OP = 'UPDATE' AND NOT public.is_moderator_or_admin() THEN
        NEW.role := OLD.role;
      END IF;
    END IF;
    NEW.is_premium := FALSE;
    NEW.premium_tier := NULL;
  END IF;

  IF COALESCE(NEW.is_premium, FALSE) = FALSE THEN
    NEW.settings := COALESCE(NEW.settings, '{}'::jsonb) || '{"avatarFrame":"none"}'::jsonb;
  ELSE
    v_frame := NEW.settings->>'avatarFrame';
    IF v_frame IS NULL OR v_frame NOT IN ('none', 'royal_gold', 'crimson_oni', 'celestial_aura', 'obsidian_crown') THEN
      NEW.settings := COALESCE(NEW.settings, '{}'::jsonb) || '{"avatarFrame":"royal_gold"}'::jsonb;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_role ON public.profiles;
CREATE TRIGGER trg_protect_profile_role
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_role_and_validate();

REVOKE ALL ON FUNCTION public.protect_profile_role_and_validate() FROM PUBLIC, anon, authenticated;

-- 4. Bulletproof auth.users signup trigger (never fails OAuth creation)
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_raw_name TEXT;
  v_base_username TEXT;
  v_candidate_username TEXT;
  v_avatar TEXT;
  v_suffix TEXT;
  v_attempt INT := 0;
  v_is_admin_vip BOOLEAN;
  v_role VARCHAR(16);
  v_tier VARCHAR(24);
BEGIN
  v_is_admin_vip := public.is_privileged_google_identity(NEW.id);
  v_role := CASE WHEN v_is_admin_vip THEN 'admin' ELSE 'user' END;
  v_tier := CASE WHEN v_is_admin_vip THEN 'royal_vip' ELSE NULL END;

  v_raw_name := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data->>'full_name'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data->>'name'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data->>'user_name'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data->>'preferred_username'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'Slayer'
  );
  v_raw_name := NULLIF(LEFT(btrim(v_raw_name), 40), '');

  v_base_username := LOWER(regexp_replace(
    COALESCE(
      NEW.raw_user_meta_data->>'preferred_username',
      NEW.raw_user_meta_data->>'user_name',
      NEW.raw_user_meta_data->>'username',
      split_part(COALESCE(NEW.email, ''), '@', 1),
      'slayer'
    ),
    '[^a-zA-Z0-9_]',
    '',
    'g'
  ));
  IF char_length(v_base_username) < 3 THEN
    v_base_username := 'u_' || SUBSTRING(REPLACE(NEW.id::TEXT, '-', ''), 1, 8);
  END IF;
  v_base_username := LEFT(v_base_username, 14);

  v_avatar := LEFT(
    COALESCE(
      NULLIF(btrim(NEW.raw_user_meta_data->>'avatar_url'), ''),
      NULLIF(btrim(NEW.raw_user_meta_data->>'picture'), ''),
      ''
    ),
    500
  );
  IF v_avatar = '' THEN
    v_avatar := NULL;
  END IF;

  LOOP
    v_attempt := v_attempt + 1;
    IF v_attempt = 1 THEN
      v_candidate_username := LEFT(v_base_username, 20);
    ELSE
      v_suffix := SUBSTRING(md5(NEW.id::TEXT || ':' || v_attempt::TEXT), 1, 5);
      v_candidate_username := LEFT(v_base_username, 14) || '_' || v_suffix;
    END IF;

    BEGIN
      INSERT INTO public.profiles (id, username, display_name, avatar_url, role, is_premium, premium_tier)
      VALUES (NEW.id, v_candidate_username, v_raw_name, v_avatar, v_role, v_is_admin_vip, v_tier)
      ON CONFLICT (id) DO NOTHING;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempt >= 8 THEN
        INSERT INTO public.profiles (id, username, display_name, avatar_url, role, is_premium, premium_tier)
        VALUES (
          NEW.id,
          'u_' || SUBSTRING(REPLACE(NEW.id::TEXT, '-', ''), 1, 16),
          v_raw_name,
          v_avatar,
          v_role,
          v_is_admin_vip,
          v_tier
        )
        ON CONFLICT (id) DO NOTHING;
        EXIT;
      END IF;
    END;
  END LOOP;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Never block auth.users creation; backend ensures profile on callback if needed
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

-- 5. Sync privileges when Google identity or email confirmation updates
CREATE OR REPLACE FUNCTION public.sync_privileged_profile_on_identity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
BEGIN
  v_uid := CASE WHEN TG_TABLE_NAME = 'identities' THEN NEW.user_id ELSE NEW.id END;
  IF public.is_privileged_google_identity(v_uid) THEN
    UPDATE public.profiles
    SET role = 'admin',
        is_premium = TRUE,
        premium_tier = 'royal_vip'
    WHERE id = v_uid
      AND (role <> 'admin' OR is_premium IS DISTINCT FROM TRUE OR premium_tier IS DISTINCT FROM 'royal_vip');
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_privileged_on_auth_user ON auth.users;
CREATE TRIGGER trg_sync_privileged_on_auth_user
  AFTER UPDATE OF email, email_confirmed_at, raw_app_meta_data ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_privileged_profile_on_identity();

DO $$
BEGIN
  DROP TRIGGER IF EXISTS trg_sync_privileged_on_identity ON auth.identities;
  CREATE TRIGGER trg_sync_privileged_on_identity
    AFTER INSERT OR UPDATE ON auth.identities
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_privileged_profile_on_identity();
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Skipped auth.identities trigger; auth.users trigger + server sync enforce privileges.';
END $$;

REVOKE ALL ON FUNCTION public.sync_privileged_profile_on_identity() FROM PUBLIC, anon, authenticated;

-- 6. Real-Time profile deletion sync & cascading cleanup of auth.users
ALTER TABLE public.profiles REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'profiles'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
    END IF;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Enable Realtime on public.profiles in Dashboard -> Database -> Replication.';
END $$;

CREATE OR REPLACE FUNCTION public.cleanup_auth_user_on_profile_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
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

REVOKE ALL ON FUNCTION public.cleanup_auth_user_on_profile_delete() FROM PUBLIC, anon, authenticated;

-- 7. Backfill missing profiles for any existing auth.users and promote all 3 verified Google Admins/VIPs
DO $$
DECLARE
  rec RECORD;
  v_name TEXT;
  v_uname TEXT;
  v_avatar TEXT;
BEGIN
  FOR rec IN
    SELECT u.id, u.email, u.raw_user_meta_data
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
    WHERE p.id IS NULL
  LOOP
    v_name := LEFT(btrim(COALESCE(
      NULLIF(rec.raw_user_meta_data->>'full_name', ''),
      NULLIF(rec.raw_user_meta_data->>'name', ''),
      NULLIF(split_part(COALESCE(rec.email, ''), '@', 1), ''),
      'Slayer'
    )), 40);
    v_uname := LOWER(regexp_replace(
      COALESCE(
        rec.raw_user_meta_data->>'preferred_username',
        rec.raw_user_meta_data->>'user_name',
        split_part(COALESCE(rec.email, ''), '@', 1),
        'u'
      ),
      '[^a-zA-Z0-9_]',
      '',
      'g'
    ));
    v_uname := LEFT(COALESCE(NULLIF(v_uname, ''), 'u'), 12) || '_' || SUBSTRING(REPLACE(rec.id::TEXT, '-', ''), 1, 6);
    v_avatar := NULLIF(LEFT(btrim(COALESCE(rec.raw_user_meta_data->>'avatar_url', rec.raw_user_meta_data->>'picture', '')), 500), '');

    INSERT INTO public.profiles (id, username, display_name, avatar_url)
    VALUES (rec.id, v_uname, v_name, v_avatar)
    ON CONFLICT (id) DO NOTHING;
  END LOOP;
END $$;

UPDATE public.profiles p
SET
  role = 'admin',
  is_premium = TRUE,
  premium_tier = 'royal_vip'
WHERE public.is_privileged_google_identity(p.id);

UPDATE public.profiles p
SET
  is_premium = FALSE,
  premium_tier = NULL
WHERE p.is_premium = TRUE
  AND NOT public.is_privileged_google_identity(p.id);

-- 8. Explicit table, column, and sequence GRANTs (prevents 42501 permission denied errors)
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

REVOKE ALL ON TABLE public.profiles FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.profiles FROM anon, authenticated;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
GRANT SELECT ON TABLE public.profiles TO anon, authenticated;
GRANT UPDATE (username, display_name, avatar_url, settings) ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;

REVOKE ALL ON TABLE public.comments FROM PUBLIC;
GRANT SELECT ON TABLE public.comments TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.comments TO authenticated;
GRANT ALL ON TABLE public.comments TO service_role;

REVOKE ALL ON TABLE public.comment_votes FROM PUBLIC;
GRANT SELECT ON TABLE public.comment_votes TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.comment_votes TO authenticated;
GRANT ALL ON TABLE public.comment_votes TO service_role;

REVOKE ALL ON TABLE public.anime_reactions FROM PUBLIC;
GRANT SELECT ON TABLE public.anime_reactions TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.anime_reactions TO authenticated;
GRANT ALL ON TABLE public.anime_reactions TO service_role;

REVOKE ALL ON TABLE public.episode_reactions FROM PUBLIC;
GRANT SELECT ON TABLE public.episode_reactions TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.episode_reactions TO authenticated;
GRANT ALL ON TABLE public.episode_reactions TO service_role;

REVOKE ALL ON TABLE public.episode_ratings FROM PUBLIC;
GRANT SELECT ON TABLE public.episode_ratings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.episode_ratings TO authenticated;
GRANT ALL ON TABLE public.episode_ratings TO service_role;

REVOKE ALL ON TABLE public.comment_reports FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.comment_reports TO authenticated;
GRANT ALL ON TABLE public.comment_reports TO service_role;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;

-- 9. Update comment RPCs cleanly with TEXT casts + is_premium + avatar_frame
DROP FUNCTION IF EXISTS public.get_anime_comments_page(TEXT, TEXT, INT, INT, BIGINT, UUID);
DROP FUNCTION IF EXISTS public.get_anime_comments_page(TEXT, TEXT, TEXT, INT, INT, BIGINT, UUID);
CREATE OR REPLACE FUNCTION public.get_anime_comments_page(
  p_anime_id TEXT,
  p_episode_id TEXT DEFAULT NULL,
  p_sort TEXT DEFAULT 'newest',
  p_limit INT DEFAULT 20,
  p_offset INT DEFAULT 0,
  p_parent_id BIGINT DEFAULT NULL,
  p_viewer_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id BIGINT,
  anime_id TEXT,
  episode_id TEXT,
  user_id UUID,
  parent_id BIGINT,
  content TEXT,
  is_edited BOOLEAN,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  username TEXT,
  display_name TEXT,
  avatar_url TEXT,
  user_role TEXT,
  is_premium BOOLEAN,
  avatar_frame TEXT,
  like_count BIGINT,
  dislike_count BIGINT,
  reply_count BIGINT,
  user_vote SMALLINT,
  user_reported BOOLEAN,
  total_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_anime TEXT := btrim(p_anime_id);
  v_episode TEXT := NULLIF(btrim(COALESCE(p_episode_id, '')), '');
  v_sort TEXT := LOWER(COALESCE(p_sort, 'newest'));
  v_limit INT := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
  v_offset INT := GREATEST(COALESCE(p_offset, 0), 0);
  v_viewer UUID := CASE
    WHEN current_setting('role', true) = 'service_role' THEN COALESCE(p_viewer_id, auth.uid())
    ELSE auth.uid()
  END;
BEGIN
  RETURN QUERY
  WITH base_comments AS (
    SELECT c.*
    FROM public.comments c
    WHERE (
      (p_parent_id IS NOT NULL AND c.parent_id = p_parent_id AND c.anime_id = v_anime AND c.episode_id IS NOT DISTINCT FROM v_episode)
      OR (p_parent_id IS NULL AND c.parent_id IS NULL AND v_episode IS NULL AND c.anime_id = v_anime AND c.episode_id IS NULL)
      OR (p_parent_id IS NULL AND c.parent_id IS NULL AND v_episode IS NOT NULL AND c.episode_id = v_episode)
    )
  ),
  vote_agg AS (
    SELECT
      cv.comment_id,
      COUNT(*) FILTER (WHERE cv.vote = 1) AS likes,
      COUNT(*) FILTER (WHERE cv.vote = -1) AS dislikes,
      COALESCE(MAX(CASE WHEN cv.user_id = v_viewer THEN cv.vote ELSE NULL END), 0)::SMALLINT AS my_vote
    FROM public.comment_votes cv
    WHERE cv.comment_id IN (SELECT bc.id FROM base_comments bc)
    GROUP BY cv.comment_id
  ),
  reply_agg AS (
    SELECT
      rc.parent_id AS cid,
      COUNT(*) AS replies
    FROM public.comments rc
    WHERE rc.parent_id IN (SELECT bc.id FROM base_comments bc)
    GROUP BY rc.parent_id
  ),
  report_agg AS (
    SELECT
      cr.comment_id,
      TRUE AS reported
    FROM public.comment_reports cr
    WHERE v_viewer IS NOT NULL
      AND cr.reporter_id = v_viewer
      AND cr.comment_id IN (SELECT bc.id FROM base_comments bc)
  )
  SELECT
    bc.id::BIGINT,
    bc.anime_id::TEXT,
    bc.episode_id::TEXT,
    bc.user_id::UUID,
    bc.parent_id::BIGINT,
    bc.content::TEXT,
    (bc.updated_at > bc.created_at + INTERVAL '1 second') AS is_edited,
    bc.created_at::TIMESTAMPTZ,
    bc.updated_at::TIMESTAMPTZ,
    p.username::TEXT,
    COALESCE(p.display_name, p.username)::TEXT AS display_name,
    p.avatar_url::TEXT,
    p.role::TEXT AS user_role,
    COALESCE(p.is_premium, FALSE)::BOOLEAN AS is_premium,
    CASE
      WHEN COALESCE(p.is_premium, FALSE) THEN COALESCE(NULLIF(p.settings->>'avatarFrame', ''), 'royal_gold')::TEXT
      ELSE 'none'::TEXT
    END AS avatar_frame,
    COALESCE(va.likes, 0)::BIGINT AS like_count,
    COALESCE(va.dislikes, 0)::BIGINT AS dislike_count,
    COALESCE(ra.replies, 0)::BIGINT AS reply_count,
    COALESCE(va.my_vote, 0)::SMALLINT AS user_vote,
    COALESCE(rep.reported, FALSE) AS user_reported,
    COUNT(*) OVER()::BIGINT AS total_count
  FROM base_comments bc
  INNER JOIN public.profiles p ON p.id = bc.user_id
  LEFT JOIN vote_agg va ON va.comment_id = bc.id
  LEFT JOIN reply_agg ra ON ra.cid = bc.id
  LEFT JOIN report_agg rep ON rep.comment_id = bc.id
  ORDER BY
    CASE WHEN p_parent_id IS NOT NULL THEN bc.created_at END ASC,
    CASE WHEN p_parent_id IS NULL AND v_sort = 'most_liked' THEN COALESCE(va.likes, 0) - COALESCE(va.dislikes, 0) END DESC,
    CASE WHEN p_parent_id IS NULL AND v_sort = 'most_liked' THEN COALESCE(va.likes, 0) END DESC,
    CASE WHEN p_parent_id IS NULL THEN bc.created_at END DESC,
    bc.id DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.get_anime_comments_page(TEXT, TEXT, TEXT, INT, INT, BIGINT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_anime_comments_page(TEXT, TEXT, TEXT, INT, INT, BIGINT, UUID) TO anon, authenticated, service_role;

DROP FUNCTION IF EXISTS public.get_recent_public_comments(INT);
CREATE OR REPLACE FUNCTION public.get_recent_public_comments(
  p_limit INT DEFAULT 8
)
RETURNS TABLE (
  id BIGINT,
  anime_id TEXT,
  episode_id TEXT,
  content TEXT,
  created_at TIMESTAMPTZ,
  username TEXT,
  display_name TEXT,
  avatar_url TEXT,
  user_role TEXT,
  is_premium BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limit INT := LEAST(GREATEST(COALESCE(p_limit, 8), 1), 20);
BEGIN
  RETURN QUERY
  SELECT
    c.id::BIGINT,
    c.anime_id::TEXT,
    c.episode_id::TEXT,
    c.content::TEXT,
    c.created_at::TIMESTAMPTZ,
    p.username::TEXT,
    COALESCE(p.display_name, p.username)::TEXT AS display_name,
    p.avatar_url::TEXT,
    p.role::TEXT AS user_role,
    COALESCE(p.is_premium, FALSE)::BOOLEAN AS is_premium
  FROM public.comments c
  INNER JOIN public.profiles p ON p.id = c.user_id
  WHERE COALESCE((p.settings->>'publicActivities')::BOOLEAN, TRUE) = TRUE
  ORDER BY c.created_at DESC, c.id DESC
  LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.get_recent_public_comments(INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_recent_public_comments(INT) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
