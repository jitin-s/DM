-- ============================================================================
-- DevilMotion — Permanent Episode-Specific Rating System (Supabase PostgreSQL)
-- Migration: 20261202_create_episode_ratings.sql
--
-- Privacy & Business Rules:
--   1. One IP address can rate a specific episode at most ONCE (UNIQUE(episode_id, ip_hash)).
--   2. Ratings are strictly integers between 1 and 5.
--   3. Raw IP addresses are NEVER stored; only server-side HMAC-SHA256 hashes (ip_hash).
--   4. Row Level Security blocks all direct anonymous/client table reads/writes/updates/deletes.
--   5. Public visitors only read aggregated statistics via SECURITY DEFINER RPC / backend API.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Core Table
CREATE TABLE IF NOT EXISTS public.episode_ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  anime_id TEXT NOT NULL CHECK (char_length(btrim(anime_id)) > 0 AND char_length(anime_id) <= 120),
  episode_id TEXT NOT NULL CHECK (char_length(btrim(episode_id)) >= 3 AND char_length(episode_id) <= 160),
  rating SMALLINT NOT NULL CHECK (rating >= 1 AND rating <= 5),
  ip_hash TEXT NOT NULL CHECK (char_length(btrim(ip_hash)) >= 32 AND char_length(ip_hash) <= 128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Final database authority enforcing One IP = One Rating = One Episode
  CONSTRAINT episode_ratings_unique_episode_ip UNIQUE (episode_id, ip_hash)
);

-- 2. Performance Indexes for Fast Episode Aggregation
CREATE INDEX IF NOT EXISTS idx_episode_ratings_episode_id
  ON public.episode_ratings (episode_id);

CREATE INDEX IF NOT EXISTS idx_episode_ratings_anime_episode
  ON public.episode_ratings (anime_id, episode_id);

-- 3. Row Level Security (Least-Privilege Configuration)
ALTER TABLE public.episode_ratings ENABLE ROW LEVEL SECURITY;

-- Revoke direct table privileges from public / anon / authenticated roles
REVOKE ALL ON TABLE public.episode_ratings FROM PUBLIC;
REVOKE ALL ON TABLE public.episode_ratings FROM anon;
REVOKE ALL ON TABLE public.episode_ratings FROM authenticated;
GRANT SELECT, INSERT ON TABLE public.episode_ratings TO service_role;

-- Explicit Deny Policies for anon and authenticated clients (Defense-in-Depth)
DROP POLICY IF EXISTS "Deny direct select on episode_ratings" ON public.episode_ratings;
CREATE POLICY "Deny direct select on episode_ratings"
  ON public.episode_ratings
  FOR SELECT
  TO anon, authenticated
  USING (false);

DROP POLICY IF EXISTS "Deny direct insert on episode_ratings" ON public.episode_ratings;
CREATE POLICY "Deny direct insert on episode_ratings"
  ON public.episode_ratings
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (false);

DROP POLICY IF EXISTS "Deny direct update on episode_ratings" ON public.episode_ratings;
CREATE POLICY "Deny direct update on episode_ratings"
  ON public.episode_ratings
  FOR UPDATE
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS "Deny direct delete on episode_ratings" ON public.episode_ratings;
CREATE POLICY "Deny direct delete on episode_ratings"
  ON public.episode_ratings
  FOR DELETE
  TO anon, authenticated
  USING (false);

-- 4. Safe Aggregated Statistics Function
-- Returns ONLY aggregated episode statistics; NEVER returns ip_hash or individual rows.
CREATE OR REPLACE FUNCTION public.get_episode_rating_stats(p_episode_id TEXT)
RETURNS TABLE (
  episode_id TEXT,
  average_rating NUMERIC,
  total_ratings BIGINT,
  has_ratings BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_id TEXT := btrim(p_episode_id);
BEGIN
  IF v_clean_id IS NULL OR char_length(v_clean_id) < 3 OR char_length(v_clean_id) > 160 THEN
    RAISE EXCEPTION 'Invalid episode_id parameter' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    v_clean_id AS episode_id,
    CASE
      WHEN COUNT(*) > 0 THEN ROUND(SUM(er.rating)::NUMERIC / COUNT(*), 1)
      ELSE NULL
    END AS average_rating,
    COUNT(*)::BIGINT AS total_ratings,
    (COUNT(*) > 0) AS has_ratings
  FROM public.episode_ratings AS er
  WHERE er.episode_id = v_clean_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_episode_rating_stats(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_episode_rating_stats(TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_episode_rating_stats(TEXT) TO anon;
GRANT EXECUTE ON FUNCTION public.get_episode_rating_stats(TEXT) TO authenticated;
