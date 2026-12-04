-- ============================================================================
-- DevilMotion — Episode Star Rating System (Account-Based UUID, Zero IP Storage)
-- Migration: 20261202_create_episode_ratings.sql
--
-- Replaced IP hashing with authenticated Supabase auth.uid() uniqueness.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.episode_ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  anime_id VARCHAR(40) NOT NULL CHECK (char_length(btrim(anime_id)) >= 1 AND char_length(anime_id) <= 40),
  episode_id VARCHAR(80) NOT NULL CHECK (char_length(btrim(episode_id)) >= 3 AND char_length(episode_id) <= 80),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.episode_ratings DROP CONSTRAINT IF EXISTS episode_ratings_unique_episode_ip;
ALTER TABLE public.episode_ratings DROP COLUMN IF EXISTS ip_hash;
ALTER TABLE public.episode_ratings ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_episode_ratings_unique_ep_user
  ON public.episode_ratings (episode_id, user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_episode_ratings_episode_id
  ON public.episode_ratings (episode_id);

ALTER TABLE public.episode_ratings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.episode_ratings FROM PUBLIC;
GRANT SELECT ON TABLE public.episode_ratings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.episode_ratings TO authenticated;
GRANT ALL ON TABLE public.episode_ratings TO service_role;

DROP POLICY IF EXISTS "Episode ratings are readable for stats" ON public.episode_ratings;
CREATE POLICY "Episode ratings are readable for stats"
  ON public.episode_ratings FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can rate episodes" ON public.episode_ratings;
CREATE POLICY "Authenticated users can rate episodes"
  ON public.episode_ratings FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own episode rating" ON public.episode_ratings;
CREATE POLICY "Users can update own episode rating"
  ON public.episode_ratings FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can remove own episode rating" ON public.episode_ratings;
CREATE POLICY "Users can remove own episode rating"
  ON public.episode_ratings FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);
