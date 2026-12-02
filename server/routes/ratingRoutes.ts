import { Router, Request, Response, NextFunction } from 'express';
import {
  RatingService,
  extractTrustedClientIp,
  normalizeIpAddress,
} from '../services/ratingService';

export const ratingRouter = Router();

// Dedicated anti-abuse sliding-window rate limiter keyed on trusted normalized IP
const submitWindowMs = 15 * 60 * 1000; // 15 minutes
const submitMaxRequests = 25;
const submitRateStore = new Map<string, { count: number; resetTime: number }>();

const ratingGc = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of submitRateStore.entries()) {
    if (now > v.resetTime) submitRateStore.delete(k);
  }
}, 60000);
if (ratingGc.unref) ratingGc.unref();

function ratingSubmitRateLimiter(req: Request, res: Response, next: NextFunction) {
  const ip = normalizeIpAddress(extractTrustedClientIp(req)) || 'unknown';
  const now = Date.now();
  let rec = submitRateStore.get(ip);

  if (!rec || now > rec.resetTime) {
    rec = { count: 1, resetTime: now + submitWindowMs };
    submitRateStore.set(ip, rec);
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
      message: 'Too many rating requests from your network. Please wait a moment and try again.',
    });
  }

  next();
}

/**
 * GET /api/episode-ratings?episodeId=EPISODE_ID
 * Returns aggregated episode rating statistics (never exposes ip_hash or individual submissions)
 */
ratingRouter.get('/', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  const result = await RatingService.getEpisodeStats(req.query.episodeId, req);
  return res.status(result.status).json(result.body);
});

/**
 * POST /api/episode-ratings
 * Submits a permanent 1-5 rating for a specific episode enforced by One IP = One Rating = One Episode
 */
ratingRouter.post('/', ratingSubmitRateLimiter, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  const result = await RatingService.submitRating(req.body, req);
  return res.status(result.status).json(result.body);
});
