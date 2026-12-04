-- ============================================================================
-- DevilMotion — Grant Admin + Royal VIP Privileges to 3rd Google Account
-- Migration: 20261209_promote_vip_to_admin.sql
--
-- Safe to run whether or not 20261208 was already executed.
-- Uses SHA-256 digests only and enforces verified Google OAuth login.
-- ============================================================================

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
        'ed413f209a92a72b9273ce4230072e94bca68c466c8985286a77cfc818f6e860',
        '7acad89c1c17bcb02934f7c979399a05c26b093db4422543b550adaeff326786'
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_privileged_google_identity(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_privileged_google_identity(UUID) TO service_role;

-- Backfill existing Google-verified account to admin + royal_vip
UPDATE public.profiles p
SET
  role = 'admin',
  is_premium = TRUE,
  premium_tier = 'royal_vip'
WHERE public.is_privileged_google_identity(p.id);

NOTIFY pgrst, 'reload schema';
