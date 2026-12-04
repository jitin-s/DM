import { Router, Request, Response, NextFunction } from 'express';
import { RatingService } from '../services/ratingService';
import { SupabaseService } from '../services/supabaseService';

export const ratingRouter = Router();

// Account-based sliding-window rate limiter keyed strictly on authenticated Supabase UUID (zero IP usage)
const submitWindowMs = 10 * 60 * 1000;
const submitMaxRequests = 30;
const submitRateStore = new Map<string, { count: number; resetTime: number }>();

const ratingGc = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of submitRateStore.entries()) {
    if (now > v.resetTime) submitRateStore.delete(k);
  }
}, 60000);
if (ratingGc.unref) ratingGc.unref();

async function extractUserId(req: Request): Promise<string | null> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const user = await SupabaseService.verifyUserToken(header.slice(7).trim());
  return user?.id || null;
}

async function requireAuthenticatedUser(req: Request, res: Response, next: NextFunction) {
  const userId = await extractUserId(req);
  if (!userId) {
    return res.status(401).json({
      success: false,
      code: 'AUTH_REQUIRED',
      message: 'Please sign in to rate this episode.',
    });
  }
  (req as any).supabaseUserId = userId;
  next();
}

function userRatingRateLimiter(req: Request, res: Response, next: NextFunction) {
  const userId = String((req as any).supabaseUserId || '');
  if (!userId) {
    return res.status(401).json({ success: false, code: 'AUTH_REQUIRED', message: 'Authentication required.' });
  }

  const now = Date.now();
  let rec = submitRateStore.get(userId);

  if (!rec || now > rec.resetTime) {
    rec = { count: 1, resetTime: now + submitWindowMs };
    submitRateStore.set(userId, rec);
  } else {
    rec.count += 1;
  }

  const remaining = Math.max(0, submitMaxRequests - rec.count);
  const resetSeconds = Math.ceil((rec.resetTime - now) / 1000);
  res.setHeader('X-RateLimit-Limit', submitMaxRequests);
  res.setHeader('X-RateLimit-Remaining', remaining);
  res.setHeader('X-RateLimit-Reset', resetSeconds);

  if (rec.count > submitMaxRequests) {
    res.setHeader('Retry-After', resetSeconds);
    return res.status(429).json({
      success: false,
      code: 'RATE_LIMITED',
      message: 'You are submitting ratings too quickly. Please wait a moment.',
    });
  }

  next();
}

/**
 * GET /api/episode-ratings?episodeId=EPISODE_ID
 * Returns aggregated episode rating statistics + user's own rating when signed in.
 */
ratingRouter.get('/', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  const userId = await extractUserId(req);
  const result = await RatingService.getEpisodeStats(req.query.episodeId, userId);
  return res.status(result.status).json(result.body);
});

/**
 * POST /api/episode-ratings
 * Submits or updates a 1-5 rating for a specific episode strictly under the authenticated Supabase user UUID.
 */
ratingRouter.post('/', requireAuthenticatedUser, userRatingRateLimiter, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  const userId = String((req as any).supabaseUserId || '');
  const result = await RatingService.submitRating(req.body, userId);
  return res.status(result.status).json(result.body);
});
