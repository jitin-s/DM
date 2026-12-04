-- ============================================================================
-- DevilMotion — Google-Only Royal VIP & Admin Privilege Security Migration
-- Migration: 20261206_privileged_google_admin_premium.sql
--
-- Security Design:
--   1. Stores ONLY irreversible SHA-256 digests of the two authorized Google
--      email addresses (never plaintext emails).
--   2. Requires a verified Google OAuth identity (auth.identities provider='google',
--      email_verified = true, matching confirmed auth.users.email). Manual
--      email/password signups or non-Google providers CANNOT elevate to VIP/Admin.
--   3. Enforces role, is_premium, premium_tier, and VIP avatarFrame tamper
--      protection inside PostgreSQL triggers (protect_profile_role_and_validate).
--   4. Exposes ONLY non-sensitive flags (role, is_premium, avatar_frame) in
--      comment RPCs — zero email leakage.
-- ============================================================================

-- 1. Extend profiles cleanly with minimal premium flags
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_premium BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS premium_tier VARCHAR(24) NULL;

-- 2. Strictly locked Google OAuth identity verifier (SHA-256 digests only)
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
    INNER JOIN auth.identities i ON i.user_id = u.id
    WHERE u.id = p_user_id
      AND u.email_confirmed_at IS NOT NULL
      AND i.provider = 'google'
      AND COALESCE((i.identity_data->>'email_verified')::BOOLEAN, TRUE) = TRUE
      AND LOWER(btrim(COALESCE(u.email, ''))) = LOWER(btrim(COALESCE(i.identity_data->>'email', u.email, '')))
      AND encode(
        sha256(convert_to(LOWER(btrim(COALESCE(i.identity_data->>'email', u.email, ''))), 'UTF8')),
        'hex'
      ) IN (
        '429aba9735427d06353168a941a2b63996be7204cfa524a5da467f432eccb0d1',
        'ed413f209a92a72b9273ce4230072e94bca68c466c8985286a77cfc818f6e860'
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_privileged_google_identity(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_privileged_google_identity(UUID) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_privileged_google_identity(UUID) TO service_role;

-- 3. Harden profile validation trigger against role, premium & VIP frame spoofing
CREATE OR REPLACE FUNCTION public.protect_profile_role_and_validate()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_frame TEXT;
BEGIN
  NEW.username := LEFT(regexp_replace(btrim(COALESCE(NEW.username, '')), '[^a-zA-Z0-9_]', '_', 'g'), 20);
  IF char_length(NEW.username) < 3 THEN
    NEW.username := 'u_' || SUBSTRING(REPLACE(NEW.id::TEXT, '-', ''), 1, 14);
  END IF;

  IF NEW.display_name IS NOT NULL THEN
    NEW.display_name := NULLIF(LEFT(btrim(NEW.display_name), 40), '');
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.id := OLD.id;
    NEW.created_at := OLD.created_at;
  END IF;

  -- Authoritative Google-only Admin + Royal VIP enforcement
  IF public.is_privileged_google_identity(NEW.id) THEN
    NEW.role := 'admin';
    NEW.is_premium := TRUE;
    NEW.premium_tier := 'royal_vip';
  ELSIF current_setting('role', true) <> 'service_role' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.role := 'user';
      NEW.is_premium := FALSE;
      NEW.premium_tier := NULL;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NOT public.is_moderator_or_admin() THEN
        NEW.role := OLD.role;
      END IF;
      NEW.is_premium := FALSE;
      NEW.premium_tier := NULL;
    END IF;
  ELSE
    -- Even under service_role, keep is_premium restricted strictly to verified privileged Google accounts
    IF COALESCE(NEW.is_premium, FALSE) = TRUE AND NOT public.is_privileged_google_identity(NEW.id) THEN
      NEW.is_premium := FALSE;
      NEW.premium_tier := NULL;
    END IF;
  END IF;

  -- Enforce VIP-only avatarFrame inside settings JSONB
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

-- 4. Update handle_new_auth_user to immediately set admin + VIP when signed up via Google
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
  v_is_privileged BOOLEAN;
  v_role VARCHAR(16);
  v_tier VARCHAR(24);
BEGIN
  v_is_privileged := public.is_privileged_google_identity(NEW.id);
  v_role := CASE WHEN v_is_privileged THEN 'admin' ELSE 'user' END;
  v_tier := CASE WHEN v_is_privileged THEN 'royal_vip' ELSE NULL END;

  v_raw_name := COALESCE(
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'name',
    NEW.raw_user_meta_data->>'user_name',
    NEW.raw_user_meta_data->>'preferred_username',
    split_part(COALESCE(NEW.email, ''), '@', 1),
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

  v_avatar := COALESCE(
    NULLIF(NEW.raw_user_meta_data->>'avatar_url', ''),
    NULLIF(NEW.raw_user_meta_data->>'picture', ''),
    NULL
  );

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
      VALUES (NEW.id, v_candidate_username, v_raw_name, v_avatar, v_role, v_is_privileged, v_tier)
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
          v_is_privileged,
          v_tier
        )
        ON CONFLICT (id) DO NOTHING;
        EXIT;
      END IF;
    END;
  END LOOP;

  RETURN NEW;
END;
$$;

-- 5. Sync privileges whenever Google OAuth identity is inserted/confirmed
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
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_privileged_on_auth_user ON auth.users;
CREATE TRIGGER trg_sync_privileged_on_auth_user
  AFTER UPDATE OF email, email_confirmed_at ON auth.users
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
  RAISE NOTICE 'Skipped auth.identities trigger due to privilege restriction; server verification still enforces Google privileges.';
END $$;

-- 6. Backfill any existing Google-verified privileged accounts cleanly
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

-- 7. Update comment pagination RPCs to return is_premium & avatar_frame cleanly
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
