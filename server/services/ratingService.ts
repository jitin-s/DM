import { SupabaseService } from './supabaseService';

export interface EpisodeRatingStats {
  episodeId: string;
  averageRating: number | null;
  totalRatings: number;
  hasRatings: boolean;
  userHasRated: boolean;
  userRating?: number | null;
  unavailable?: boolean;
}

export interface SubmitRatingResult {
  status: number;
  body: {
    success: boolean;
    code?: string;
    message: string;
    episodeId?: string;
    averageRating?: number | null;
    totalRatings?: number;
    hasRatings?: boolean;
    userHasRated?: boolean;
    userRating?: number | null;
  };
}

const VALID_ID_REGEX = /^[a-zA-Z0-9:_-]+$/;

export function validateAnimeId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  if (cleaned.length < 1 || cleaned.length > 40 || !VALID_ID_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function validateEpisodeId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  if (cleaned.length < 3 || cleaned.length > 80 || !VALID_ID_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function validateRatingValue(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > 5) {
    return null;
  }
  return raw;
}

interface AggregateCacheEntry {
  averageRating: number | null;
  totalRatings: number;
  hasRatings: boolean;
  expiresAt: number;
}

/**
 * Episode star rating service strictly using authenticated Supabase UUIDs (user_id).
 * ZERO IP addresses, IP hashes, or browser fingerprints are computed or stored.
 */
export class RatingService {
  private static aggregateCache = new Map<string, AggregateCacheEntry>();
  private static readonly AGGREGATE_TTL_MS = 30 * 1000;

  static isReady(): boolean {
    return SupabaseService.isConfigured();
  }

  static getStatusFlags() {
    const configured = SupabaseService.isConfigured();
    return {
      supabaseConfigured: configured,
      authMode: 'supabase-uuid',
      ready: configured,
    };
  }

  private static async fetchAggregates(
    episodeId: string,
    bypassCache = false
  ): Promise<{ averageRating: number | null; totalRatings: number; hasRatings: boolean }> {
    if (!bypassCache) {
      const cached = this.aggregateCache.get(episodeId);
      if (cached && cached.expiresAt > Date.now()) {
        return {
          averageRating: cached.averageRating,
          totalRatings: cached.totalRatings,
          hasRatings: cached.hasRatings,
        };
      }
    }

    const supabase = SupabaseService.getAdminClient();
    const { data, error } = await supabase.rpc('get_episode_rating_stats', {
      p_episode_id: episodeId,
    });

    let totalRatings = 0;
    let hasRatings = false;
    let averageRating: number | null = null;

    if (error) {
      const { data: rows, error: rowsErr } = await supabase
        .from('episode_ratings')
        .select('rating')
        .eq('episode_id', episodeId);

      if (rowsErr) throw rowsErr;

      const validRows = Array.isArray(rows) ? rows : [];
      totalRatings = validRows.length;
      hasRatings = totalRatings > 0;
      if (hasRatings) {
        const sum = validRows.reduce((acc, r: any) => acc + Number(r.rating || 0), 0);
        averageRating = Math.round((sum / totalRatings) * 10) / 10;
      }
    } else {
      const row = Array.isArray(data) ? data[0] : data;
      totalRatings = Number(row?.total_ratings || 0);
      hasRatings = totalRatings > 0;
      const avgRaw = row?.average_rating;
      averageRating =
        hasRatings && avgRaw !== null && avgRaw !== undefined
          ? Math.round(Number(avgRaw) * 10) / 10
          : null;
    }

    this.aggregateCache.set(episodeId, {
      averageRating,
      totalRatings,
      hasRatings,
      expiresAt: Date.now() + this.AGGREGATE_TTL_MS,
    });

    return { averageRating, totalRatings, hasRatings };
  }

  private static async getUserEpisodeRating(
    episodeId: string,
    userId: string
  ): Promise<number | null> {
    const supabase = SupabaseService.getAdminClient();
    const { data, error } = await supabase
      .from('episode_ratings')
      .select('rating')
      .eq('episode_id', episodeId)
      .eq('user_id', userId)
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return data?.rating ? Number(data.rating) : null;
  }

  /**
   * Public GET statistics handler (returns viewer's own selection only if authenticated via UUID)
   */
  static async getEpisodeStats(
    episodeIdRaw: unknown,
    userId: string | null = null
  ): Promise<{ status: number; body: EpisodeRatingStats | { error: string; code: string } }> {
    const episodeId = validateEpisodeId(episodeIdRaw);
    if (!episodeId) {
      return {
        status: 400,
        body: { error: 'Valid episodeId query parameter is required.', code: 'INVALID_EPISODE_ID' },
      };
    }

    if (!SupabaseService.isConfigured()) {
      return {
        status: 200,
        body: {
          episodeId,
          averageRating: null,
          totalRatings: 0,
          hasRatings: false,
          userHasRated: false,
          userRating: null,
          unavailable: true,
        },
      };
    }

    try {
      const [agg, userRating] = await Promise.all([
        this.fetchAggregates(episodeId, false),
        userId ? this.getUserEpisodeRating(episodeId, userId) : Promise.resolve(null),
      ]);

      return {
        status: 200,
        body: {
          episodeId,
          averageRating: agg.averageRating,
          totalRatings: agg.totalRatings,
          hasRatings: agg.hasRatings,
          userHasRated: userRating !== null,
          userRating,
        },
      };
    } catch (err: any) {
      console.warn('[RatingService] Failed to load episode stats:', err?.message || 'Supabase error');
      return {
        status: 200,
        body: {
          episodeId,
          averageRating: null,
          totalRatings: 0,
          hasRatings: false,
          userHasRated: false,
          userRating: null,
          unavailable: true,
        },
      };
    }
  }

  /**
   * Authenticated user-UUID atomic episode rating submission
   */
  static async submitRating(payload: unknown, userId: string): Promise<SubmitRatingResult> {
    if (!userId) {
      return {
        status: 401,
        body: { success: false, code: 'AUTH_REQUIRED', message: 'Sign in required to rate this episode.' },
      };
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return {
        status: 400,
        body: { success: false, code: 'INVALID_PAYLOAD', message: 'Invalid JSON request body.' },
      };
    }

    const body = payload as Record<string, unknown>;
    const animeId = validateAnimeId(body.animeId);
    if (!animeId) {
      return {
        status: 400,
        body: { success: false, code: 'INVALID_ANIME_ID', message: 'Valid animeId is required.' },
      };
    }

    const episodeId = validateEpisodeId(body.episodeId);
    if (!episodeId) {
      return {
        status: 400,
        body: { success: false, code: 'INVALID_EPISODE_ID', message: 'Valid episodeId is required.' },
      };
    }

    const rating = validateRatingValue(body.rating);
    if (rating === null) {
      return {
        status: 400,
        body: { success: false, code: 'INVALID_RATING', message: 'Rating must be an integer between 1 and 5.' },
      };
    }

    if (!this.isReady()) {
      return {
        status: 503,
        body: {
          success: false,
          code: 'SERVICE_UNAVAILABLE',
          message: 'Episode rating service is temporarily unavailable.',
        },
      };
    }

    try {
      const supabase = SupabaseService.getAdminClient();
      const existingRating = await this.getUserEpisodeRating(episodeId, userId);

      if (existingRating !== null) {
        // Allow user to update their existing account-based rating cleanly
        const { error: updateErr } = await supabase
          .from('episode_ratings')
          .update({ rating })
          .eq('episode_id', episodeId)
          .eq('user_id', userId);

        if (updateErr) throw updateErr;
      } else {
        const { error: insertError } = await supabase.from('episode_ratings').insert({
          anime_id: animeId,
          episode_id: episodeId,
          user_id: userId,
          rating,
        });

        if (insertError) {
          if (insertError.code === '23505') {
            await supabase
              .from('episode_ratings')
              .update({ rating })
              .eq('episode_id', episodeId)
              .eq('user_id', userId);
          } else {
            throw insertError;
          }
        }
      }

      this.aggregateCache.delete(episodeId);
      const updatedStats = await this.fetchAggregates(episodeId, true);

      return {
        status: existingRating !== null ? 200 : 201,
        body: {
          success: true,
          message: existingRating !== null ? 'Episode rating updated' : 'Rating submitted successfully',
          episodeId,
          averageRating: updatedStats.averageRating,
          totalRatings: updatedStats.totalRatings,
          hasRatings: updatedStats.hasRatings,
          userHasRated: true,
          userRating: rating,
        },
      };
    } catch (err: any) {
      console.error('[RatingService] Unexpected error:', err?.message || 'Unknown error');
      return {
        status: 500,
        body: {
          success: false,
          code: 'SERVER_ERROR',
          message: 'Unable to submit rating right now. Please try again later.',
        },
      };
    }
  }
}
