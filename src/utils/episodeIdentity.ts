/**
 * Deterministic canonical anime & episode identifier helpers.
 * Ensures the same underlying episode resolves to an identical database ID
 * across all streaming servers, mirrors, audio tracks (SUB/DUB/Hindi), and refreshes.
 */

export function getCanonicalAnimeId(anime: any, fallbackRouteId?: string): string {
  const raw = String(anime?.anilistId || anime?.id || fallbackRouteId || '').trim();
  return raw.replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 40);
}

export function getCanonicalEpisodeId(
  canonicalAnimeId: string,
  episodeNumber: number,
  episodeObj?: { canonicalId?: string; number?: number } | null
): string {
  if (episodeObj?.canonicalId) {
    return String(episodeObj.canonicalId)
      .trim()
      .replace(/[^a-zA-Z0-9:_-]/g, '')
      .slice(0, 80);
  }

  const safeEp =
    Number.isFinite(episodeNumber) && episodeNumber > 0 ? Math.floor(episodeNumber) : 1;
  const safeAnime = String(canonicalAnimeId || '')
    .trim()
    .replace(/[^a-zA-Z0-9:_-]/g, '')
    .slice(0, 60);

  return `${safeAnime}:ep:${safeEp}`.slice(0, 80);
}
