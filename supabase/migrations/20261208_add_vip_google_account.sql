-- ============================================================================
-- DevilMotion — Add Authorized Google Royal VIP Account (Non-Admin Premium)
-- Migration: 20261208_add_vip_google_account.sql
--
-- Security Model:
--   - `is_privileged_google_identity(uid)` -> Authorized Google Admin + VIP accounts
--   - `is_premium_google_identity(uid)`    -> All authorized Google Royal VIP accounts
--     (Admin + VIP-only accounts, verified via Google OAuth & confirmed email)
--   - Zero plaintext emails in SQL; SHA-256 digests only.
-- ============================================================================

-- 1. All authorized Google Royal VIP identities (Admins + VIP-only accounts)
CREATE OR REPLACE FUNCTION public.is_premium_google_identity(p_user_id UUID)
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
        'ed413f209a92a72b9273ce4230072e94bca68c466c8985286a77cfc818f6e860',
        '7acad89c1c17bcb02934f7c979399a05c26b093db4422543b550adaeff326786'
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_premium_google_identity(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_premium_google_identity(UUID) TO service_role;

-- 2. Update profile validation trigger so VIP-only account keeps role='user' + is_premium=TRUE
CREATE OR REPLACE FUNCTION public.protect_profile_role_and_validate()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_frame TEXT;
  v_is_admin_google BOOLEAN;
  v_is_vip_google BOOLEAN;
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

  v_is_admin_google := public.is_privileged_google_identity(NEW.id);
  v_is_vip_google := v_is_admin_google OR public.is_premium_google_identity(NEW.id);

  -- Role protection
  IF v_is_admin_google THEN
    NEW.role := 'admin';
  ELSIF current_setting('role', true) <> 'service_role' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.role := 'user';
    ELSIF TG_OP = 'UPDATE' AND NOT public.is_moderator_or_admin() THEN
      NEW.role := OLD.role;
    END IF;
  END IF;

  -- Strictly lock is_premium to verified Google VIP allowlist
  IF v_is_vip_google THEN
    NEW.is_premium := TRUE;
    NEW.premium_tier := 'royal_vip';
  ELSE
    NEW.is_premium := FALSE;
    NEW.premium_tier := NULL;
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

REVOKE ALL ON FUNCTION public.protect_profile_role_and_validate() FROM PUBLIC, anon, authenticated;

-- 3. Update new auth signup trigger for both Admin+VIP and VIP-only Google accounts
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
  v_is_admin BOOLEAN;
  v_is_vip BOOLEAN;
  v_role VARCHAR(16);
  v_tier VARCHAR(24);
BEGIN
  v_is_admin := public.is_privileged_google_identity(NEW.id);
  v_is_vip := v_is_admin OR public.is_premium_google_identity(NEW.id);
  v_role := CASE WHEN v_is_admin THEN 'admin' ELSE 'user' END;
  v_tier := CASE WHEN v_is_vip THEN 'royal_vip' ELSE NULL END;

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
      VALUES (NEW.id, v_candidate_username, v_raw_name, v_avatar, v_role, v_is_vip, v_tier)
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
          v_is_vip,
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

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

-- 4. Update identity sync trigger for Google OAuth sign-in / linking
CREATE OR REPLACE FUNCTION public.sync_privileged_profile_on_identity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_is_admin BOOLEAN;
  v_is_vip BOOLEAN;
BEGIN
  v_uid := CASE WHEN TG_TABLE_NAME = 'identities' THEN NEW.user_id ELSE NEW.id END;
  v_is_admin := public.is_privileged_google_identity(v_uid);
  v_is_vip := v_is_admin OR public.is_premium_google_identity(v_uid);

  IF v_is_admin THEN
    UPDATE public.profiles
    SET role = 'admin',
        is_premium = TRUE,
        premium_tier = 'royal_vip'
    WHERE id = v_uid
      AND (role <> 'admin' OR is_premium IS DISTINCT FROM TRUE OR premium_tier IS DISTINCT FROM 'royal_vip');
  ELSIF v_is_vip THEN
    UPDATE public.profiles
    SET is_premium = TRUE,
        premium_tier = 'royal_vip'
    WHERE id = v_uid
      AND (is_premium IS DISTINCT FROM TRUE OR premium_tier IS DISTINCT FROM 'royal_vip');
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_privileged_profile_on_identity() FROM PUBLIC, anon, authenticated;

-- 5. Backfill existing Google VIP accounts cleanly
UPDATE public.profiles p
SET
  role = 'admin',
  is_premium = TRUE,
  premium_tier = 'royal_vip'
WHERE public.is_privileged_google_identity(p.id);

UPDATE public.profiles p
SET
  is_premium = TRUE,
  premium_tier = 'royal_vip'
WHERE public.is_premium_google_identity(p.id)
  AND NOT public.is_privileged_google_identity(p.id);

UPDATE public.profiles p
SET
  is_premium = FALSE,
  premium_tier = NULL
WHERE p.is_premium = TRUE
  AND NOT public.is_premium_google_identity(p.id);

NOTIFY pgrst, 'reload schema';
