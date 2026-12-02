import crypto from 'crypto';
import net from 'net';
import { Request } from 'express';
import { SupabaseService } from './supabaseService';

export interface EpisodeRatingStats {
  episodeId: string;
  averageRating: number | null;
  totalRatings: number;
  hasRatings: boolean;
  userHasRated: boolean;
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
  };
}

const VALID_ID_REGEX = /^[a-zA-Z0-9:_-]+$/;

/**
 * Extract the client IP address strictly from trusted infrastructure headers / socket.
 * Never trusts arbitrary client-supplied fields or unverified multi-hop X-Forwarded-For chains.
 */
export function extractTrustedClientIp(req: Request): string {
  const isVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV || process.env.NOW_REGION);

  if (isVercel) {
    // Vercel edge injects x-vercel-forwarded-for & x-real-ip directly from the edge TCP socket
    const vercelForwarded = req.headers['x-vercel-forwarded-for'];
    if (typeof vercelForwarded === 'string' && vercelForwarded.trim()) {
      const candidate = vercelForwarded.split(',')[0].trim();
      if (candidate) return candidate;
    }

    const realIp = req.headers['x-real-ip'];
    if (typeof realIp === 'string' && realIp.trim()) {
      return realIp.trim();
    }
  }

  // Fallback to Express trusted hop / TCP socket remoteAddress (ignores forged headers locally)
  const raw = req.socket?.remoteAddress || req.ip || '';
  return String(raw).trim();
}

/**
 * Expand & canonicalize IPv6 addresses to a single invariant lowercase 8-hextet form
 * so compressed/expanded notations (e.g. `2001:db8::1` vs `2001:0db8:0:0:0:0:0:1`) hash identically.
 */
function canonicalizeIpv6(ip: string): string {
  const noZone = ip.split('%')[0].toLowerCase();
  const [left, right] = noZone.split('::');

  const leftParts = left ? left.split(':').filter(Boolean) : [];
  const rightParts = right ? right.split(':').filter(Boolean) : [];

  if (noZone.includes('::')) {
    const missing = 8 - (leftParts.length + rightParts.length);
    const mid = missing > 0 ? Array(missing).fill('0000') : [];
    const full = [...leftParts, ...mid, ...rightParts].map(h => h.padStart(4, '0'));
    return full.slice(0, 8).join(':');
  }

  return noZone
    .split(':')
    .map(h => h.padStart(4, '0'))
    .slice(0, 8)
    .join(':');
}

/**
 * Consistently normalize IPv4, IPv4-mapped IPv6 (`::ffff:x.x.x.x`), and IPv6 addresses.
 */
export function normalizeIpAddress(rawIp: string): string {
  let ip = String(rawIp || '').trim();
  if (!ip) return '';

  // Remove IPv6 URL brackets `[::1]:port`
  if (ip.startsWith('[')) {
    const endBracket = ip.indexOf(']');
    if (endBracket !== -1) {
      ip = ip.slice(1, endBracket);
    }
  } else if (ip.includes('.') && ip.includes(':') && !ip.toLowerCase().includes('::ffff:')) {
    // Strip IPv4 `:port` suffix (e.g. `203.0.113.5:51234`)
    const parts = ip.split(':');
    if (parts.length === 2 && net.isIPv4(parts[0])) {
      ip = parts[0];
    }
  }

  // Strip IPv4-mapped IPv6 prefix (`::ffff:192.0.2.1` -> `192.0.2.1`)
  if (ip.toLowerCase().startsWith('::ffff:')) {
    const v4Candidate = ip.slice(7);
    if (net.isIPv4(v4Candidate)) {
      return v4Candidate;
    }
  }

  if (net.isIPv4(ip)) {
    return ip;
  }

  if (net.isIPv6(ip)) {
    return canonicalizeIpv6(ip);
  }

  return ip.toLowerCase();
}

/**
 * Generate HMAC-SHA256 privacy-preserving hash exclusively on the server using RATING_IP_HASH_SECRET.
 * Never stores raw IP addresses or unsalted SHA-256 hashes.
 */
export function computeIpHash(normalizedIp: string): string {
  const secret = String(process.env.RATING_IP_HASH_SECRET || '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim();
  if (!secret || secret.length < 16) {
    throw new Error('RATING_IP_HASH_SECRET is not configured securely.');
  }
  if (!normalizedIp) {
    throw new Error('Unable to resolve valid client IP.');
  }

  return crypto
    .createHmac('sha256', secret)
    .update(`devilmotion:ep-rating:v1:${normalizedIp}`)
    .digest('hex');
}

export function validateAnimeId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  if (cleaned.length < 1 || cleaned.length > 120 || !VALID_ID_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function validateEpisodeId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  if (cleaned.length < 3 || cleaned.length > 160 || !VALID_ID_REGEX.test(cleaned)) {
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

export class RatingService {
  private static aggregateCache = new Map<string, AggregateCacheEntry>();
  private static readonly AGGREGATE_TTL_MS = 30 * 1000; // 30s cache, invalidated immediately on POST

  static isReady(): boolean {
    const secret = String(process.env.RATING_IP_HASH_SECRET || '')
      .trim()
      .replace(/^['"]|['"]$/g, '')
      .trim();
    return SupabaseService.isConfigured() && secret.length >= 16;
  }

  static getStatusFlags() {
    const secret = String(process.env.RATING_IP_HASH_SECRET || '')
      .trim()
      .replace(/^['"]|['"]$/g, '')
      .trim();
    return {
      supabaseConfigured: SupabaseService.isConfigured(),
      hashSecretConfigured: secret.length >= 16,
      ready: SupabaseService.isConfigured() && secret.length >= 16,
    };
  }

  /**
   * Fetch aggregated public episode statistics via parameterized RPC (never reads raw rows publicly)
   */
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
      // Fallback safely to server-side service_role aggregation if PostgREST RPC schema cache isn't reloaded yet
      const { data: rows, error: rowsErr } = await supabase
        .from('episode_ratings')
        .select('rating')
        .eq('episode_id', episodeId);

      if (rowsErr) {
        throw rowsErr;
      }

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

  /**
   * Check safely if this visitor's server-computed HMAC ip_hash has already rated `episodeId`
   */
  private static async checkIpAlreadyRated(episodeId: string, ipHash: string): Promise<boolean> {
    const supabase = SupabaseService.getAdminClient();
    const { data, error } = await supabase
      .from('episode_ratings')
      .select('id')
      .eq('episode_id', episodeId)
      .eq('ip_hash', ipHash)
      .limit(1)
      .maybeSingle();

    if (error) {
      throw error;
    }
    return Boolean(data?.id);
  }

  /**
   * Public GET statistics handler
   */
  static async getEpisodeStats(episodeIdRaw: unknown, req: Request): Promise<{ status: number; body: EpisodeRatingStats | { error: string; code: string } }> {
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
          unavailable: true,
        },
      };
    }

    try {
      let ipHash: string | null = null;
      const secret = String(process.env.RATING_IP_HASH_SECRET || '')
        .trim()
        .replace(/^['"]|['"]$/g, '')
        .trim();
      if (secret.length >= 16) {
        const normalizedIp = normalizeIpAddress(extractTrustedClientIp(req));
        if (normalizedIp) {
          ipHash = computeIpHash(normalizedIp);
        }
      }

      const [agg, userHasRated] = await Promise.all([
        this.fetchAggregates(episodeId, false),
        ipHash ? this.checkIpAlreadyRated(episodeId, ipHash) : Promise.resolve(false),
      ]);

      return {
        status: 200,
        body: {
          episodeId,
          averageRating: agg.averageRating,
          totalRatings: agg.totalRatings,
          hasRatings: agg.hasRatings,
          userHasRated,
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
          unavailable: true,
        },
      };
    }
  }

  /**
   * Server-side atomic episode rating submission
   */
  static async submitRating(payload: unknown, req: Request): Promise<SubmitRatingResult> {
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

    let ipHash: string;
    try {
      const trustedIp = extractTrustedClientIp(req);
      const normalizedIp = normalizeIpAddress(trustedIp);
      ipHash = computeIpHash(normalizedIp);
    } catch {
      return {
        status: 400,
        body: {
          success: false,
          code: 'IP_RESOLUTION_FAILED',
          message: 'Unable to verify visitor network identity for rating submission.',
        },
      };
    }

    try {
      const supabase = SupabaseService.getAdminClient();

      // 1. Pre-check existing rating before insert
      const alreadyRated = await this.checkIpAlreadyRated(episodeId, ipHash);
      if (alreadyRated) {
        const stats = await this.fetchAggregates(episodeId, true).catch(() => ({
          averageRating: null,
          totalRatings: 0,
          hasRatings: false,
        }));
        return {
          status: 409,
          body: {
            success: false,
            code: 'ALREADY_RATED',
            message: 'You have already rated this episode',
            episodeId,
            ...stats,
            userHasRated: true,
          },
        };
      }

      // 2. Insert rating; DB UNIQUE(episode_id, ip_hash) enforces atomic race safety
      const { error: insertError } = await supabase
        .from('episode_ratings')
        .insert({
          anime_id: animeId,
          episode_id: episodeId,
          rating,
          ip_hash: ipHash,
        });

      if (insertError) {
        // Postgres 23505 = unique_violation (simultaneous duplicate race request)
        if (insertError.code === '23505') {
          this.aggregateCache.delete(episodeId);
          const stats = await this.fetchAggregates(episodeId, true).catch(() => ({
            averageRating: null,
            totalRatings: 0,
            hasRatings: false,
          }));
          return {
            status: 409,
            body: {
              success: false,
              code: 'ALREADY_RATED',
              message: 'You have already rated this episode',
              episodeId,
              ...stats,
              userHasRated: true,
            },
          };
        }

        console.error('[RatingService] Insert failed cleanly:', insertError.code || 'DB_ERROR');
        return {
          status: 500,
          body: {
            success: false,
            code: 'SERVER_ERROR',
            message: 'Unable to submit rating right now. Please try again later.',
          },
        };
      }

      // 3. Invalidate aggregate cache and return fresh aggregated episode stats immediately
      this.aggregateCache.delete(episodeId);
      const updatedStats = await this.fetchAggregates(episodeId, true);

      return {
        status: 201,
        body: {
          success: true,
          message: 'Rating submitted successfully',
          episodeId,
          averageRating: updatedStats.averageRating,
          totalRatings: updatedStats.totalRatings,
          hasRatings: updatedStats.hasRatings,
          userHasRated: true,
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
