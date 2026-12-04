import { Router, Request, Response, NextFunction } from 'express';
import { SupabaseService } from '../services/supabaseService';
import { sanitizeString } from '../middleware/security';
import {
  isVerifiedPrivilegedGoogleUser,
  isVerifiedPremiumGoogleUser,
  PRIVILEGED_PREMIUM_TIER,
  VALID_AVATAR_FRAMES,
} from '../services/privilegedAccessService';

export const communityRouter = Router();

const VALID_ANIME_ID = /^[a-zA-Z0-9:_-]{1,40}$/;
const VALID_EPISODE_ID = /^[a-zA-Z0-9:_-]{3,80}$/;
const VALID_USERNAME = /^[a-zA-Z0-9_]{3,20}$/;
const FRESH_SIGNUP_WINDOW_MS = 90 * 1000;

class ProfileDeletedError extends Error {
  status = 401;
  code = 'PROFILE_DELETED';
  constructor() {
    super('Your account profile was removed. Please sign up again to continue.');
  }
}

function sendCommunityError(res: Response, err: any, fallbackStatus: number, fallbackMessage: string) {
  if (err instanceof ProfileDeletedError) {
    return res.status(401).json({
      success: false,
      code: err.code,
      error: err.message,
    });
  }
  return res.status(fallbackStatus).json({ success: false, error: fallbackMessage });
}

export type AvatarFrameId = 'none' | 'royal_gold' | 'crimson_oni' | 'celestial_aura' | 'obsidian_crown';

export interface ProfileSettings {
  autoNext: boolean;
  autoPlay: boolean;
  autoSkipIntro: boolean;
  enableDub: boolean;
  playOriginalAudio: boolean;
  titleLanguage: 'en' | 'jp';
  showCommentsAtHome: boolean;
  publicWatchlist: boolean;
  publicActivities: boolean;
  publicFriendsList: boolean;
  publicFrames: boolean;
  avatarFrame: AvatarFrameId;
}

const DEFAULT_PROFILE_SETTINGS: ProfileSettings = {
  autoNext: true,
  autoPlay: true,
  autoSkipIntro: true,
  enableDub: true,
  playOriginalAudio: true,
  titleLanguage: 'en',
  showCommentsAtHome: false,
  publicWatchlist: true,
  publicActivities: true,
  publicFriendsList: true,
  publicFrames: true,
  avatarFrame: 'none',
};

function resolveAvatarFrame(rawFrame: unknown, isPremium: boolean, fallback: AvatarFrameId = 'none'): AvatarFrameId {
  if (!isPremium) return 'none';
  if (typeof rawFrame === 'string' && VALID_AVATAR_FRAMES.has(rawFrame)) {
    return rawFrame as AvatarFrameId;
  }
  return fallback !== 'none' ? fallback : 'royal_gold';
}

function sanitizeProfileSettings(
  raw: unknown,
  base: ProfileSettings = DEFAULT_PROFILE_SETTINGS,
  isPremium = false
): ProfileSettings {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    autoNext: typeof src.autoNext === 'boolean' ? src.autoNext : base.autoNext,
    autoPlay: typeof src.autoPlay === 'boolean' ? src.autoPlay : base.autoPlay,
    autoSkipIntro: typeof src.autoSkipIntro === 'boolean' ? src.autoSkipIntro : base.autoSkipIntro,
    enableDub: typeof src.enableDub === 'boolean' ? src.enableDub : base.enableDub,
    playOriginalAudio: typeof src.playOriginalAudio === 'boolean' ? src.playOriginalAudio : base.playOriginalAudio,
    titleLanguage: src.titleLanguage === 'jp' ? 'jp' : src.titleLanguage === 'en' ? 'en' : base.titleLanguage,
    showCommentsAtHome: typeof src.showCommentsAtHome === 'boolean' ? src.showCommentsAtHome : base.showCommentsAtHome,
    publicWatchlist: typeof src.publicWatchlist === 'boolean' ? src.publicWatchlist : base.publicWatchlist,
    publicActivities: typeof src.publicActivities === 'boolean' ? src.publicActivities : base.publicActivities,
    publicFriendsList: typeof src.publicFriendsList === 'boolean' ? src.publicFriendsList : base.publicFriendsList,
    publicFrames: typeof src.publicFrames === 'boolean' ? src.publicFrames : base.publicFrames,
    avatarFrame: resolveAvatarFrame(src.avatarFrame, isPremium, base.avatarFrame),
  };
}

// ============================================================================
// Account-Based (UUID) Anti-Spam Rate Limiting — ZERO IP usage anywhere
// ============================================================================
interface UserRateEntry {
  count: number;
  resetAt: number;
  lastActionAt: number;
}

const userRateBuckets = {
  comment: new Map<string, UserRateEntry>(),
  voteOrReaction: new Map<string, UserRateEntry>(),
  report: new Map<string, UserRateEntry>(),
};

const communityGc = setInterval(() => {
  const now = Date.now();
  for (const store of Object.values(userRateBuckets)) {
    for (const [k, v] of store.entries()) {
      if (now > v.resetAt) store.delete(k);
    }
  }
}, 60000);
if (communityGc.unref) communityGc.unref();

function createUserRateLimiter(options: {
  bucket: 'comment' | 'voteOrReaction' | 'report';
  windowMs: number;
  max: number;
  minIntervalMs?: number;
  message: string;
}) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).supabaseUser;
    if (!user?.id) {
      return res.status(401).json({ success: false, code: 'AUTH_REQUIRED', error: 'Sign in required.' });
    }

    const store = userRateBuckets[options.bucket];
    const now = Date.now();
    let entry = store.get(user.id);

    if (entry && options.minIntervalMs && now - entry.lastActionAt < options.minIntervalMs) {
      return res.status(429).json({
        success: false,
        code: 'SPAM_COOLDOWN',
        error: 'You are acting too quickly. Please wait a few seconds before posting again.',
      });
    }

    if (!entry || now > entry.resetAt) {
      entry = { count: 1, resetAt: now + options.windowMs, lastActionAt: now };
      store.set(user.id, entry);
    } else {
      entry.count += 1;
      entry.lastActionAt = now;
    }

    if (entry.count > options.max) {
      return res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        error: options.message,
      });
    }

    next();
  };
}

const commentWriteLimiter = createUserRateLimiter({
  bucket: 'comment',
  windowMs: 5 * 60 * 1000,
  max: 20,
  minIntervalMs: 2500,
  message: 'Comment limit reached temporarily. Please wait a few minutes.',
});

const interactionLimiter = createUserRateLimiter({
  bucket: 'voteOrReaction',
  windowMs: 2 * 60 * 1000,
  max: 80,
  message: 'Too many rapid reactions. Please slow down briefly.',
});

const reportLimiter = createUserRateLimiter({
  bucket: 'report',
  windowMs: 10 * 60 * 1000,
  max: 12,
  message: 'Report rate limit reached. Please wait before submitting more reports.',
});

// ============================================================================
// Authentication & Authorization Middleware
// ============================================================================
async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, code: 'AUTH_REQUIRED', error: 'Authentication required.' });
  }

  const token = header.slice(7).trim();
  const user = await SupabaseService.verifyUserToken(token);
  if (!user) {
    return res.status(401).json({ success: false, code: 'SESSION_EXPIRED', error: 'Session expired. Please sign in again.' });
  }

  (req as any).supabaseUser = user;
  next();
}

async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    const user = await SupabaseService.verifyUserToken(token);
    if (user) {
      (req as any).supabaseUser = user;
    }
  }
  next();
}

async function requireModerator(req: Request, res: Response, next: NextFunction) {
  const user = (req as any).supabaseUser;
  if (!user?.id) {
    return res.status(401).json({ success: false, code: 'AUTH_REQUIRED', error: 'Authentication required.' });
  }

  try {
    if (isVerifiedPrivilegedGoogleUser(user)) {
      await ensureProfileExists(user);
      (req as any).moderatorRole = 'admin';
      return next();
    }

    const admin = SupabaseService.getAdminClient();
    const { data: profile, error } = await admin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();

    if (error || !profile || !['admin', 'moderator'].includes(profile.role)) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        error: 'Moderator or Administrator privileges required.',
      });
    }

    (req as any).moderatorRole = profile.role;
    next();
  } catch {
    return res.status(500).json({ success: false, error: 'Failed to verify moderation privileges.' });
  }
}

async function ensureProfileExists(user: any) {
  const admin = SupabaseService.getAdminClient();
  const isAdminGoogle = isVerifiedPrivilegedGoogleUser(user);
  const isPremiumGoogle = isVerifiedPremiumGoogleUser(user);

  let existingRes = await admin
    .from('profiles')
    .select('id, username, display_name, avatar_url, role, is_premium, premium_tier, settings, created_at')
    .eq('id', user.id)
    .maybeSingle();

  if (existingRes.error && (existingRes.error.message?.includes('is_premium') || existingRes.error.message?.includes('settings'))) {
    existingRes = await admin
      .from('profiles')
      .select('id, username, display_name, avatar_url, role, created_at')
      .eq('id', user.id)
      .maybeSingle() as any;
  }

  if (existingRes.data) {
    const row = existingRes.data as any;
    const expectedRole = isAdminGoogle ? 'admin' : row.role;
    const expectedPremium = isPremiumGoogle;
    const expectedTier = isPremiumGoogle ? PRIVILEGED_PREMIUM_TIER : null;

    if (
      (isAdminGoogle && row.role !== 'admin') ||
      row.is_premium !== expectedPremium ||
      row.premium_tier !== expectedTier
    ) {
      await admin
        .from('profiles')
        .update({
          role: expectedRole,
          is_premium: expectedPremium,
          premium_tier: expectedTier,
        })
        .eq('id', user.id)
        .then(
          () => {},
          () => {}
        );
    }

    const sanitizedSettings = sanitizeProfileSettings(row.settings, DEFAULT_PROFILE_SETTINGS, isPremiumGoogle);
    return {
      id: row.id,
      username: row.username,
      display_name: row.display_name,
      avatar_url: row.avatar_url,
      role: expectedRole,
      is_premium: isPremiumGoogle,
      premium_tier: expectedTier,
      settings: sanitizedSettings,
      created_at: row.created_at,
    };
  }

  const createdMs = new Date(user.created_at || 0).getTime();
  const lastSignInMs = new Date(user.last_sign_in_at || 0).getTime();
  const isFreshAuthSession =
    (Number.isFinite(createdMs) && Date.now() - createdMs < FRESH_SIGNUP_WINDOW_MS) ||
    (Number.isFinite(lastSignInMs) && Date.now() - lastSignInMs < FRESH_SIGNUP_WINDOW_MS);

  // Never resurrect a deleted profile for stale sessions — only allow initial provisioning on active signup/sign-in
  if (!isFreshAuthSession) {
    await admin.auth.admin.deleteUser(user.id).catch(() => {});
    throw new ProfileDeletedError();
  }

  const meta = user.user_metadata || {};
  const rawDisplay =
    String(
      meta.full_name || meta.name || meta.user_name || meta.preferred_username || user.email?.split('@')[0] || 'Slayer'
    )
      .trim()
      .slice(0, 40) || 'DevilSlayer';

  const baseSlug = String(
    meta.preferred_username || meta.user_name || user.email?.split('@')[0] || 'slayer'
  )
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 12);

  const safeSlug = baseSlug.length >= 3 ? baseSlug : 'slayer';
  const uniqueSuffix = String(user.id).replace(/-/g, '').slice(0, 6);
  const candidateUsername = `${safeSlug}_${uniqueSuffix}`.slice(0, 20);
  const avatarUrl = meta.avatar_url || meta.picture || null;
  const initialRole = isAdminGoogle ? 'admin' : 'user';
  const initialTier = isPremiumGoogle ? PRIVILEGED_PREMIUM_TIER : null;

  let createdRes = await admin
    .from('profiles')
    .upsert(
      {
        id: user.id,
        username: candidateUsername,
        display_name: rawDisplay,
        avatar_url: avatarUrl,
        role: initialRole,
        is_premium: isPremiumGoogle,
        premium_tier: initialTier,
      },
      { onConflict: 'id' }
    )
    .select('id, username, display_name, avatar_url, role, is_premium, premium_tier, settings, created_at')
    .single();

  if (createdRes.error && (createdRes.error.message?.includes('is_premium') || createdRes.error.message?.includes('settings'))) {
    createdRes = await admin
      .from('profiles')
      .upsert(
        {
          id: user.id,
          username: candidateUsername,
          display_name: rawDisplay,
          avatar_url: avatarUrl,
          role: initialRole,
        },
        { onConflict: 'id' }
      )
      .select('id, username, display_name, avatar_url, role, created_at')
      .single() as any;
  }

  if (!createdRes.data) return null;
  const row = createdRes.data as any;
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    role: isAdminGoogle ? 'admin' : row.role,
    is_premium: isPremiumGoogle,
    premium_tier: initialTier,
    settings: sanitizeProfileSettings(row.settings, DEFAULT_PROFILE_SETTINGS, isPremiumGoogle),
    created_at: row.created_at,
  };
}

// ============================================================================
// Public Config Endpoint (Safe URL + Publishable Key Only)
// ============================================================================
communityRouter.get('/config', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  const cfg = SupabaseService.getPublicConfig();
  return res.json(cfg);
});

// ============================================================================
// Authenticated User Profile Endpoints
// ============================================================================
communityRouter.get('/profile', requireAuth, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!SupabaseService.isConfigured()) {
    return res.status(503).json({ success: false, error: 'Supabase not configured.' });
  }
  try {
    const profile = await ensureProfileExists((req as any).supabaseUser);
    return res.json({ success: true, profile });
  } catch (err: any) {
    console.warn('[Community] Profile fetch error:', err?.message);
    return sendCommunityError(res, err, 500, 'Failed to load profile.');
  }
});

communityRouter.patch('/profile', requireAuth, async (req: Request, res: Response) => {
  if (!SupabaseService.isConfigured()) {
    return res.status(503).json({ success: false, error: 'Supabase not configured.' });
  }
  try {
    const user = (req as any).supabaseUser;
    const currentProfile = await ensureProfileExists(user);

    const updates: Record<string, any> = {};
    if (req.body.username !== undefined) {
      const username = sanitizeString(req.body.username, 20);
      if (!VALID_USERNAME.test(username)) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_USERNAME',
          error: 'Username must be 3-20 characters (letters, numbers, and underscores only).',
        });
      }
      updates.username = username;
    }

    if (req.body.displayName !== undefined) {
      const displayName = sanitizeString(req.body.displayName, 40);
      updates.display_name = displayName || null;
    }

    if (req.body.avatarUrl !== undefined) {
      const avatarRaw = req.body.avatarUrl === null ? '' : sanitizeString(req.body.avatarUrl, 500);
      if (avatarRaw && !/^https:\/\/.+/i.test(avatarRaw)) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_AVATAR_URL',
          error: 'Avatar URL must start with https:// or be empty.',
        });
      }
      updates.avatar_url = avatarRaw || null;
    }

    const isAdminGoogle = isVerifiedPrivilegedGoogleUser(user);
    const isPremiumGoogle = isVerifiedPremiumGoogleUser(user);
    if (req.body.settings !== undefined && typeof req.body.settings === 'object' && req.body.settings !== null) {
      updates.settings = sanitizeProfileSettings(
        req.body.settings,
        currentProfile?.settings || DEFAULT_PROFILE_SETTINGS,
        isPremiumGoogle
      );
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ success: false, error: 'No valid profile fields provided.' });
    }

    const admin = SupabaseService.getAdminClient();
    let updateRes = await admin
      .from('profiles')
      .update(updates)
      .eq('id', user.id)
      .select('id, username, display_name, avatar_url, role, is_premium, premium_tier, settings, created_at')
      .single();

    if (updateRes.error && (updateRes.error.message?.includes('is_premium') || updateRes.error.message?.includes('settings'))) {
      const fallbackUpdates = { ...updates };
      if (updateRes.error.message?.includes('settings')) {
        delete fallbackUpdates.settings;
      }
      if (Object.keys(fallbackUpdates).length > 0) {
        updateRes = await admin
          .from('profiles')
          .update(fallbackUpdates)
          .eq('id', user.id)
          .select('id, username, display_name, avatar_url, role, created_at')
          .single() as any;
      } else {
        return res.json({
          success: true,
          profile: {
            ...currentProfile,
            is_premium: isPremiumGoogle,
            premium_tier: isPremiumGoogle ? PRIVILEGED_PREMIUM_TIER : null,
            settings: updates.settings || DEFAULT_PROFILE_SETTINGS,
          },
        });
      }
    }

    if (updateRes.error) {
      if (updateRes.error.code === '23505') {
        return res.status(409).json({
          success: false,
          code: 'USERNAME_TAKEN',
          error: 'This username is already taken. Please choose another.',
        });
      }
      return res.status(400).json({ success: false, error: 'Could not update profile.' });
    }

    return res.json({
      success: true,
      profile: {
        ...updateRes.data,
        role: isAdminGoogle ? 'admin' : (updateRes.data as any)?.role,
        is_premium: isPremiumGoogle,
        premium_tier: isPremiumGoogle ? PRIVILEGED_PREMIUM_TIER : null,
        settings: sanitizeProfileSettings(
          (updateRes.data as any)?.settings || updates.settings,
          DEFAULT_PROFILE_SETTINGS,
          isPremiumGoogle
        ),
      },
    });
  } catch (err: any) {
    console.warn('[Community] Profile update error:', err?.message);
    return sendCommunityError(res, err, 500, 'Profile update failed.');
  }
});

// ============================================================================
// Account-Based Reactions Helpers (Anime + Episode Scoped)
// 1=Love, 2=Amazing, 3=Funny, 4=Sad, 5=Angry
// ============================================================================
async function buildReactionSummary(
  scope: 'anime' | 'episode',
  targetId: string,
  viewerId?: string | null
) {
  const admin = SupabaseService.getAdminClient();
  const rpcName = scope === 'episode' ? 'get_episode_reaction_summary' : 'get_anime_reaction_summary';
  const rpcArgs =
    scope === 'episode'
      ? { p_episode_id: targetId, p_viewer_id: viewerId || null }
      : { p_anime_id: targetId, p_viewer_id: viewerId || null };

  const { data, error } = await admin.rpc(rpcName, rpcArgs);
  if (error) throw error;

  const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let userReaction: number | null = null;
  let total = 0;

  for (const row of Array.isArray(data) ? data : []) {
    const code = Number(row.reaction);
    const cnt = Number(row.total || 0);
    if (code >= 1 && code <= 5) {
      counts[code] = cnt;
      total += cnt;
      if (row.user_selected) userReaction = code;
    }
  }

  return scope === 'episode'
    ? { episodeId: targetId, counts, userReaction, total }
    : { animeId: targetId, counts, userReaction, total };
}

async function handleToggleReaction(
  scope: 'anime' | 'episode',
  targetId: string,
  rawReaction: unknown,
  user: any
) {
  await ensureProfileExists(user);
  const admin = SupabaseService.getAdminClient();
  const table = scope === 'episode' ? 'episode_reactions' : 'anime_reactions';
  const idColumn = scope === 'episode' ? 'episode_id' : 'anime_id';
  const conflictTarget = scope === 'episode' ? 'episode_id,user_id' : 'anime_id,user_id';

  const { data: existing } = await admin
    .from(table)
    .select('reaction')
    .eq('user_id', user.id)
    .eq(idColumn, targetId)
    .maybeSingle();

  const wantRemove = rawReaction === null || rawReaction === 0;
  const code = Number(rawReaction);

  if (!wantRemove && (!Number.isInteger(code) || code < 1 || code > 5)) {
    return { status: 400, body: { success: false, error: 'Reaction must be an integer from 1 to 5.' } };
  }

  if (wantRemove || (existing && Number(existing.reaction) === code)) {
    await admin.from(table).delete().eq('user_id', user.id).eq(idColumn, targetId);
  } else {
    const { error } = await admin
      .from(table)
      .upsert({ [idColumn]: targetId, user_id: user.id, reaction: code }, { onConflict: conflictTarget });
    if (error) throw error;
  }

  const summary = await buildReactionSummary(scope, targetId, user.id);
  return { status: 200, body: { success: true, ...summary } };
}

// Anime-Level Reactions
communityRouter.get('/anime/:animeId/reactions', optionalAuth, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const animeId = sanitizeString(req.params.animeId, 40);
  if (!VALID_ANIME_ID.test(animeId)) {
    return res.status(400).json({ error: 'Invalid anime identifier.' });
  }
  if (!SupabaseService.isConfigured()) {
    return res.json({
      animeId,
      counts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      userReaction: null,
      total: 0,
      unavailable: true,
    });
  }

  try {
    const viewerId = (req as any).supabaseUser?.id || null;
    const summary = await buildReactionSummary('anime', animeId, viewerId);
    return res.json(summary);
  } catch (err: any) {
    console.warn('[Community] Anime reaction summary error:', err?.message);
    return res.json({
      animeId,
      counts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      userReaction: null,
      total: 0,
      unavailable: true,
    });
  }
});

communityRouter.post('/anime/:animeId/reactions', requireAuth, interactionLimiter, async (req: Request, res: Response) => {
  const animeId = sanitizeString(req.params.animeId, 40);
  if (!VALID_ANIME_ID.test(animeId)) {
    return res.status(400).json({ success: false, error: 'Invalid anime identifier.' });
  }
  if (!SupabaseService.isConfigured()) {
    return res.status(503).json({ success: false, error: 'Community service unavailable.' });
  }

  try {
    const result = await handleToggleReaction('anime', animeId, req.body?.reaction, (req as any).supabaseUser);
    return res.status(result.status).json(result.body);
  } catch (err: any) {
    console.warn('[Community] Anime reaction write error:', err?.message);
    return sendCommunityError(res, err, 500, 'Failed to update anime reaction.');
  }
});

// Episode-Level Reactions
communityRouter.get('/episodes/:episodeId/reactions', optionalAuth, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const episodeId = sanitizeString(req.params.episodeId, 80);
  if (!VALID_EPISODE_ID.test(episodeId)) {
    return res.status(400).json({ error: 'Invalid episode identifier.' });
  }
  if (!SupabaseService.isConfigured()) {
    return res.json({
      episodeId,
      counts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      userReaction: null,
      total: 0,
      unavailable: true,
    });
  }

  try {
    const viewerId = (req as any).supabaseUser?.id || null;
    const summary = await buildReactionSummary('episode', episodeId, viewerId);
    return res.json(summary);
  } catch (err: any) {
    console.warn('[Community] Episode reaction summary error:', err?.message);
    return res.json({
      episodeId,
      counts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      userReaction: null,
      total: 0,
      unavailable: true,
    });
  }
});

communityRouter.post('/episodes/:episodeId/reactions', requireAuth, interactionLimiter, async (req: Request, res: Response) => {
  const episodeId = sanitizeString(req.params.episodeId, 80);
  if (!VALID_EPISODE_ID.test(episodeId)) {
    return res.status(400).json({ success: false, error: 'Invalid episode identifier.' });
  }
  if (!SupabaseService.isConfigured()) {
    return res.status(503).json({ success: false, error: 'Community service unavailable.' });
  }

  try {
    const result = await handleToggleReaction('episode', episodeId, req.body?.reaction, (req as any).supabaseUser);
    return res.status(result.status).json(result.body);
  } catch (err: any) {
    console.warn('[Community] Episode reaction write error:', err?.message);
    return sendCommunityError(res, err, 500, 'Failed to update episode reaction.');
  }
});

// ============================================================================
// Comments & Replies Helpers (Strictly Isolated Anime vs Episode Scopes)
// ============================================================================
async function fetchCommentsPageFallback(params: {
  animeId: string;
  episodeId: string | null;
  sort: 'newest' | 'most_liked';
  limit: number;
  offset: number;
  parentId: number | null;
  viewerId: string | null;
}) {
  const admin = SupabaseService.getAdminClient();
  let query = admin
    .from('comments')
    .select('id, anime_id, episode_id, user_id, parent_id, content, created_at, updated_at', { count: 'exact' });

  if (params.parentId !== null) {
    query = query.eq('parent_id', params.parentId).eq('anime_id', params.animeId);
    query = params.episodeId === null ? query.is('episode_id', null) : query.eq('episode_id', params.episodeId);
    query = query.order('created_at', { ascending: true }).order('id', { ascending: true });
    query = query.range(params.offset, params.offset + params.limit - 1);
  } else {
    query = query.is('parent_id', null);
    if (params.episodeId === null) {
      query = query.eq('anime_id', params.animeId).is('episode_id', null);
    } else {
      query = query.eq('episode_id', params.episodeId);
    }
    query = query.order('created_at', { ascending: false }).order('id', { ascending: false });
    if (params.sort === 'newest') {
      query = query.range(params.offset, params.offset + params.limit - 1);
    } else {
      // Bounded cap for fallback most_liked sorting before slicing
      query = query.limit(200);
    }
  }

  const { data: commentRows, error: commentsError, count } = await query;
  if (commentsError) throw commentsError;

  const rawRows = Array.isArray(commentRows) ? commentRows : [];
  if (rawRows.length === 0) {
    return { comments: [], totalCount: Number(count || 0), hasMore: false };
  }

  const allIds = rawRows.map((r: any) => Number(r.id));
  const { data: voteRows } = await admin
    .from('comment_votes')
    .select('comment_id, user_id, vote')
    .in('comment_id', allIds);

  const voteMap = new Map<number, { likes: number; dislikes: number; myVote: 1 | -1 | 0 }>();
  for (const v of voteRows || []) {
    const cid = Number((v as any).comment_id);
    const entry = voteMap.get(cid) || { likes: 0, dislikes: 0, myVote: 0 };
    const val = Number((v as any).vote);
    if (val === 1) entry.likes += 1;
    if (val === -1) entry.dislikes += 1;
    if (params.viewerId && (v as any).user_id === params.viewerId && (val === 1 || val === -1)) {
      entry.myVote = val as 1 | -1;
    }
    voteMap.set(cid, entry);
  }

  let pageRows = rawRows;
  let totalCount = Number(count || rawRows.length);
  if (params.parentId === null && params.sort === 'most_liked') {
    pageRows = [...rawRows]
      .sort((a: any, b: any) => {
        const va = voteMap.get(Number(a.id)) || { likes: 0, dislikes: 0, myVote: 0 };
        const vb = voteMap.get(Number(b.id)) || { likes: 0, dislikes: 0, myVote: 0 };
        const scoreDiff = vb.likes - vb.dislikes - (va.likes - va.dislikes);
        if (scoreDiff !== 0) return scoreDiff;
        if (vb.likes !== va.likes) return vb.likes - va.likes;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      })
      .slice(params.offset, params.offset + params.limit);
  }

  const pageIds = pageRows.map((r: any) => Number(r.id));
  const userIds = Array.from(new Set(pageRows.map((r: any) => r.user_id).filter(Boolean)));

  const [{ data: profileRows, error: profileQueryErr }, { data: replyRows }, reportResult] = await Promise.all([
    userIds.length > 0
      ? admin.from('profiles').select('id, username, display_name, avatar_url, role, is_premium, settings').in('id', userIds)
      : Promise.resolve({ data: [] as any[], error: null }),
    pageIds.length > 0
      ? admin.from('comments').select('parent_id').in('parent_id', pageIds)
      : Promise.resolve({ data: [] as any[] }),
    params.viewerId && pageIds.length > 0
      ? admin.from('comment_reports').select('comment_id').eq('reporter_id', params.viewerId).in('comment_id', pageIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  let resolvedProfileRows = profileRows;
  if (profileQueryErr && userIds.length > 0) {
    const legacyProfiles = await admin
      .from('profiles')
      .select('id, username, display_name, avatar_url, role')
      .in('id', userIds);
    resolvedProfileRows = legacyProfiles.data || [];
  }

  const profileMap = new Map<string, any>();
  for (const p of resolvedProfileRows || []) {
    profileMap.set(String((p as any).id), p);
  }

  const replyMap = new Map<number, number>();
  for (const rr of replyRows || []) {
    const pid = Number((rr as any).parent_id);
    if (pid) replyMap.set(pid, (replyMap.get(pid) || 0) + 1);
  }

  const reportedSet = new Set<number>(
    ((reportResult as any)?.data || []).map((r: any) => Number(r.comment_id))
  );

  const comments = pageRows.map((r: any) => {
    const cid = Number(r.id);
    const p = profileMap.get(String(r.user_id));
    const votes = voteMap.get(cid) || { likes: 0, dislikes: 0, myVote: 0 };
    const createdMs = new Date(r.created_at).getTime();
    const updatedMs = new Date(r.updated_at || r.created_at).getTime();
    const isAuthorPremium = Boolean(p?.is_premium);
    return {
      id: cid,
      animeId: r.anime_id,
      episodeId: r.episode_id || null,
      userId: r.user_id,
      parentId: r.parent_id ? Number(r.parent_id) : null,
      content: r.content,
      isEdited: updatedMs > createdMs + 1000,
      createdAt: r.created_at,
      updatedAt: r.updated_at || r.created_at,
      author: {
        id: r.user_id,
        username: p?.username || 'user',
        displayName: p?.display_name || p?.username || 'User',
        avatarUrl: p?.avatar_url || null,
        role: p?.role || 'user',
        isPremium: isAuthorPremium,
        avatarFrame: isAuthorPremium ? resolveAvatarFrame(p?.settings?.avatarFrame, true, 'royal_gold') : 'none',
      },
      likeCount: votes.likes,
      dislikeCount: votes.dislikes,
      replyCount: replyMap.get(cid) || 0,
      userVote: votes.myVote,
      userReported: reportedSet.has(cid),
    };
  });

  return {
    comments,
    totalCount,
    hasMore: params.offset + comments.length < totalCount,
  };
}

async function fetchCommentsPage(params: {
  animeId: string;
  episodeId: string | null;
  sort: 'newest' | 'most_liked';
  limit: number;
  offset: number;
  parentId: number | null;
  viewerId: string | null;
}) {
  const admin = SupabaseService.getAdminClient();
  const { data, error } = await admin.rpc('get_anime_comments_page', {
    p_anime_id: params.animeId,
    p_episode_id: params.episodeId,
    p_sort: params.sort,
    p_limit: params.limit,
    p_offset: params.offset,
    p_parent_id: params.parentId,
    p_viewer_id: params.viewerId,
  });

  if (error) {
    console.warn('[Community] get_anime_comments_page RPC fallback triggered:', error.code, error.message);
    return fetchCommentsPageFallback(params);
  }

  const rows = Array.isArray(data) ? data : [];
  const totalCount = rows.length > 0 ? Number(rows[0].total_count || rows.length) : 0;
  const comments = rows.map((r: any) => ({
    id: Number(r.id),
    animeId: r.anime_id,
    episodeId: r.episode_id || null,
    userId: r.user_id,
    parentId: r.parent_id ? Number(r.parent_id) : null,
    content: r.content,
    isEdited: Boolean(r.is_edited),
    createdAt: r.created_at,
    updatedAt: r.updated_at || r.created_at,
    author: {
      id: r.user_id,
      username: r.username,
      displayName: r.display_name || r.username,
      avatarUrl: r.avatar_url || null,
      role: r.user_role || 'user',
      isPremium: Boolean(r.is_premium),
      avatarFrame: r.is_premium ? resolveAvatarFrame(r.avatar_frame, true, 'royal_gold') : 'none',
    },
    likeCount: Number(r.like_count || 0),
    dislikeCount: Number(r.dislike_count || 0),
    replyCount: Number(r.reply_count || 0),
    userVote: Number(r.user_vote || 0) as 1 | -1 | 0,
    userReported: Boolean(r.user_reported),
  }));

  return {
    comments,
    totalCount,
    hasMore: params.offset + comments.length < totalCount,
  };
}

async function createScopedComment(params: {
  animeId: string;
  episodeId: string | null;
  content: string;
  parentId: number | null;
  user: any;
}) {
  const profile = await ensureProfileExists(params.user);
  const admin = SupabaseService.getAdminClient();

  if (params.parentId !== null) {
    const { data: parentRow } = await admin
      .from('comments')
      .select('id, anime_id, episode_id')
      .eq('id', params.parentId)
      .maybeSingle();

    if (!parentRow) {
      return { status: 404, body: { success: false, error: 'Parent comment not found.' } };
    }
    if (
      parentRow.anime_id !== params.animeId ||
      (parentRow.episode_id || null) !== params.episodeId
    ) {
      return {
        status: 400,
        body: { success: false, error: 'Reply must belong to the same anime and episode.' },
      };
    }
  }

  const { data: inserted, error } = await admin
    .from('comments')
    .insert({
      anime_id: params.animeId,
      episode_id: params.episodeId,
      user_id: params.user.id,
      parent_id: params.parentId,
      content: params.content,
    })
    .select('id, anime_id, episode_id, user_id, parent_id, content, created_at, updated_at')
    .single();

  if (error || !inserted) {
    return { status: 400, body: { success: false, error: error?.message || 'Failed to post comment.' } };
  }

  return {
    status: 201,
    body: {
      success: true,
      comment: {
        id: Number(inserted.id),
        animeId: inserted.anime_id,
        episodeId: inserted.episode_id || null,
        userId: inserted.user_id,
        parentId: inserted.parent_id ? Number(inserted.parent_id) : null,
        content: inserted.content,
        isEdited: false,
        createdAt: inserted.created_at,
        updatedAt: inserted.updated_at || inserted.created_at,
        author: {
          id: params.user.id,
          username: profile?.username || 'user',
          displayName: profile?.display_name || profile?.username || 'User',
          avatarUrl: profile?.avatar_url || null,
          role: profile?.role || 'user',
          isPremium: Boolean(profile?.is_premium),
          avatarFrame: profile?.is_premium
            ? resolveAvatarFrame(profile?.settings?.avatarFrame, true, 'royal_gold')
            : 'none',
        },
        likeCount: 0,
        dislikeCount: 0,
        replyCount: 0,
        userVote: 0,
        userReported: false,
      },
    },
  };
}

// Anime-Level Comments (episode_id IS NULL)
communityRouter.get('/anime/:animeId/comments', optionalAuth, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const animeId = sanitizeString(req.params.animeId, 40);
  if (!VALID_ANIME_ID.test(animeId)) {
    return res.status(400).json({ error: 'Invalid anime identifier.' });
  }
  if (!SupabaseService.isConfigured()) {
    return res.json({ comments: [], totalCount: 0, hasMore: false, unavailable: true });
  }

  const sort = req.query.sort === 'most_liked' ? 'most_liked' : 'newest';
  const limit = Math.min(Math.max(parseInt(String(req.query.limit || '20'), 10) || 20, 1), 50);
  const offset = Math.max(parseInt(String(req.query.offset || '0'), 10) || 0, 0);
  const parentIdRaw = req.query.parentId ? parseInt(String(req.query.parentId), 10) : null;
  const parentId = parentIdRaw && !isNaN(parentIdRaw) ? parentIdRaw : null;
  const viewerId = (req as any).supabaseUser?.id || null;

  try {
    const page = await fetchCommentsPage({
      animeId,
      episodeId: null,
      sort,
      limit,
      offset,
      parentId,
      viewerId,
    });
    return res.json(page);
  } catch (err: any) {
    console.warn('[Community] Anime comments load error:', err?.message);
    return res.json({ comments: [], totalCount: 0, hasMore: false, unavailable: true });
  }
});

communityRouter.post('/anime/:animeId/comments', requireAuth, commentWriteLimiter, async (req: Request, res: Response) => {
  const animeId = sanitizeString(req.params.animeId, 40);
  if (!VALID_ANIME_ID.test(animeId)) {
    return res.status(400).json({ success: false, error: 'Invalid anime identifier.' });
  }
  if (!SupabaseService.isConfigured()) {
    return res.status(503).json({ success: false, error: 'Community service unavailable.' });
  }

  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  if (!content || content.length > 1000) {
    return res.status(400).json({ success: false, error: 'Comment must be between 1 and 1,000 characters.' });
  }

  const parentIdRaw = req.body?.parentId;
  const parentId = parentIdRaw !== undefined && parentIdRaw !== null ? Number(parentIdRaw) : null;
  if (parentId !== null && (!Number.isInteger(parentId) || parentId <= 0)) {
    return res.status(400).json({ success: false, error: 'Invalid parent comment ID.' });
  }

  try {
    const result = await createScopedComment({
      animeId,
      episodeId: null,
      content,
      parentId,
      user: (req as any).supabaseUser,
    });
    return res.status(result.status).json(result.body);
  } catch (err: any) {
    console.warn('[Community] Post anime comment error:', err?.message);
    return sendCommunityError(res, err, 500, 'Failed to create comment.');
  }
});

// Episode-Level Comments (episode_id = :episodeId)
communityRouter.get('/episodes/:episodeId/comments', optionalAuth, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const episodeId = sanitizeString(req.params.episodeId, 80);
  if (!VALID_EPISODE_ID.test(episodeId)) {
    return res.status(400).json({ error: 'Invalid episode identifier.' });
  }
  if (!SupabaseService.isConfigured()) {
    return res.json({ comments: [], totalCount: 0, hasMore: false, unavailable: true });
  }

  const animeIdFromQuery = sanitizeString(String(req.query.animeId || episodeId.split(':ep:')[0] || ''), 40);
  const animeId = VALID_ANIME_ID.test(animeIdFromQuery) ? animeIdFromQuery : episodeId.split(':ep:')[0].slice(0, 40);

  const sort = req.query.sort === 'most_liked' ? 'most_liked' : 'newest';
  const limit = Math.min(Math.max(parseInt(String(req.query.limit || '20'), 10) || 20, 1), 50);
  const offset = Math.max(parseInt(String(req.query.offset || '0'), 10) || 0, 0);
  const parentIdRaw = req.query.parentId ? parseInt(String(req.query.parentId), 10) : null;
  const parentId = parentIdRaw && !isNaN(parentIdRaw) ? parentIdRaw : null;
  const viewerId = (req as any).supabaseUser?.id || null;

  try {
    const page = await fetchCommentsPage({
      animeId,
      episodeId,
      sort,
      limit,
      offset,
      parentId,
      viewerId,
    });
    return res.json(page);
  } catch (err: any) {
    console.warn('[Community] Episode comments load error:', err?.message);
    return res.json({ comments: [], totalCount: 0, hasMore: false, unavailable: true });
  }
});

communityRouter.post('/episodes/:episodeId/comments', requireAuth, commentWriteLimiter, async (req: Request, res: Response) => {
  const episodeId = sanitizeString(req.params.episodeId, 80);
  if (!VALID_EPISODE_ID.test(episodeId)) {
    return res.status(400).json({ success: false, error: 'Invalid episode identifier.' });
  }
  const animeIdRaw = sanitizeString(String(req.body?.animeId || episodeId.split(':ep:')[0] || ''), 40);
  if (!VALID_ANIME_ID.test(animeIdRaw)) {
    return res.status(400).json({ success: false, error: 'Invalid anime identifier.' });
  }
  if (!SupabaseService.isConfigured()) {
    return res.status(503).json({ success: false, error: 'Community service unavailable.' });
  }

  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  if (!content || content.length > 1000) {
    return res.status(400).json({ success: false, error: 'Comment must be between 1 and 1,000 characters.' });
  }

  const parentIdRaw = req.body?.parentId;
  const parentId = parentIdRaw !== undefined && parentIdRaw !== null ? Number(parentIdRaw) : null;
  if (parentId !== null && (!Number.isInteger(parentId) || parentId <= 0)) {
    return res.status(400).json({ success: false, error: 'Invalid parent comment ID.' });
  }

  try {
    const result = await createScopedComment({
      animeId: animeIdRaw,
      episodeId,
      content,
      parentId,
      user: (req as any).supabaseUser,
    });
    return res.status(result.status).json(result.body);
  } catch (err: any) {
    console.warn('[Community] Post episode comment error:', err?.message);
    return sendCommunityError(res, err, 500, 'Failed to create episode comment.');
  }
});

// Edit / Delete Comments
communityRouter.patch('/comments/:commentId', requireAuth, async (req: Request, res: Response) => {
  const commentId = Number(req.params.commentId);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return res.status(400).json({ success: false, error: 'Invalid comment ID.' });
  }
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  if (!content || content.length > 1000) {
    return res.status(400).json({ success: false, error: 'Comment must be 1 to 1,000 characters.' });
  }

  const user = (req as any).supabaseUser;
  const admin = SupabaseService.getAdminClient();

  try {
    await ensureProfileExists(user);
    const { data, error } = await admin
      .from('comments')
      .update({ content })
      .eq('id', commentId)
      .eq('user_id', user.id)
      .select('id, content, created_at, updated_at')
      .maybeSingle();

    if (error || !data) {
      return res.status(403).json({ success: false, error: 'Unable to edit comment or permission denied.' });
    }

    return res.json({
      success: true,
      comment: {
        id: Number(data.id),
        content: data.content,
        isEdited: true,
        updatedAt: data.updated_at,
      },
    });
  } catch (err: any) {
    return sendCommunityError(res, err, 500, 'Failed to edit comment.');
  }
});

communityRouter.delete('/comments/:commentId', requireAuth, async (req: Request, res: Response) => {
  const commentId = Number(req.params.commentId);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return res.status(400).json({ success: false, error: 'Invalid comment ID.' });
  }

  const user = (req as any).supabaseUser;
  const admin = SupabaseService.getAdminClient();

  try {
    const profile = await ensureProfileExists(user);
    const { data: existing } = await admin
      .from('comments')
      .select('id, user_id')
      .eq('id', commentId)
      .maybeSingle();

    if (!existing) {
      return res.status(404).json({ success: false, error: 'Comment not found.' });
    }

    const isModerator =
      isVerifiedPrivilegedGoogleUser(user) ||
      Boolean(profile && ['admin', 'moderator'].includes(profile.role));
    if (existing.user_id !== user.id && !isModerator) {
      return res.status(403).json({ success: false, error: 'You do not have permission to delete this comment.' });
    }

    const { error } = await admin.from('comments').delete().eq('id', commentId);
    if (error) {
      return res.status(500).json({ success: false, error: 'Failed to delete comment.' });
    }

    return res.json({ success: true, deletedId: commentId });
  } catch (err: any) {
    return sendCommunityError(res, err, 500, 'Failed to delete comment.');
  }
});

// ============================================================================
// Account-Based Comment Votes (1 = Like, -1 = Dislike, 0/toggle = Remove)
// ============================================================================
communityRouter.post('/comments/:commentId/vote', requireAuth, interactionLimiter, async (req: Request, res: Response) => {
  const commentId = Number(req.params.commentId);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return res.status(400).json({ success: false, error: 'Invalid comment ID.' });
  }

  const voteVal = Number(req.body?.vote);
  if (![1, -1, 0].includes(voteVal)) {
    return res.status(400).json({ success: false, error: 'Vote must be 1 (like), -1 (dislike), or 0 (clear).' });
  }

  const user = (req as any).supabaseUser;
  const admin = SupabaseService.getAdminClient();

  try {
    await ensureProfileExists(user);

    const { data: existing } = await admin
      .from('comment_votes')
      .select('vote')
      .eq('comment_id', commentId)
      .eq('user_id', user.id)
      .maybeSingle();

    let nextVote: 1 | -1 | 0 = 0;

    if (voteVal === 0 || (existing && Number(existing.vote) === voteVal)) {
      await admin
        .from('comment_votes')
        .delete()
        .eq('comment_id', commentId)
        .eq('user_id', user.id);
      nextVote = 0;
    } else {
      const { error } = await admin
        .from('comment_votes')
        .upsert(
          { comment_id: commentId, user_id: user.id, vote: voteVal },
          { onConflict: 'comment_id,user_id' }
        );
      if (error) {
        return res.status(404).json({ success: false, error: 'Comment not found.' });
      }
      nextVote = voteVal as 1 | -1;
    }

    const { data: allVotes } = await admin
      .from('comment_votes')
      .select('vote')
      .eq('comment_id', commentId);

    let likeCount = 0;
    let dislikeCount = 0;
    for (const row of allVotes || []) {
      if (Number(row.vote) === 1) likeCount += 1;
      else if (Number(row.vote) === -1) dislikeCount += 1;
    }

    return res.json({
      success: true,
      commentId,
      likeCount,
      dislikeCount,
      userVote: nextVote,
    });
  } catch (err: any) {
    console.warn('[Community] Vote error:', err?.message);
    return sendCommunityError(res, err, 500, 'Failed to update vote.');
  }
});

// ============================================================================
// Recent Public Comments Feed (Used ONLY on HomePage when user enables Show comments at home)
// ============================================================================
communityRouter.get('/recent', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'public, max-age=60');
  if (!SupabaseService.isConfigured()) {
    return res.json({ comments: [] });
  }
  const limit = Math.min(Math.max(parseInt(String(req.query.limit || '8'), 10) || 8, 1), 16);
  try {
    const admin = SupabaseService.getAdminClient();
    const { data, error } = await admin.rpc('get_recent_public_comments', { p_limit: limit });
    if (error) throw error;

    const comments = (Array.isArray(data) ? data : []).map((r: any) => ({
      id: Number(r.id),
      animeId: r.anime_id,
      episodeId: r.episode_id || null,
      content: r.content,
      createdAt: r.created_at,
      username: r.username,
      displayName: r.display_name || r.username,
      avatarUrl: r.avatar_url || null,
      role: r.user_role || 'user',
      isPremium: Boolean(r.is_premium),
    }));
    return res.json({ comments });
  } catch {
    return res.json({ comments: [] });
  }
});

// ============================================================================
// Comment Reporting & Server-Verified Moderation
// ============================================================================
communityRouter.post('/comments/:commentId/report', requireAuth, reportLimiter, async (req: Request, res: Response) => {
  const commentId = Number(req.params.commentId);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return res.status(400).json({ success: false, error: 'Invalid comment ID.' });
  }

  const reason = Number(req.body?.reason);
  if (!Number.isInteger(reason) || reason < 1 || reason > 5) {
    return res.status(400).json({ success: false, error: 'Please select a valid report reason (1-5).' });
  }
  const details = sanitizeString(req.body?.details || '', 300) || null;

  const user = (req as any).supabaseUser;
  const admin = SupabaseService.getAdminClient();

  try {
    await ensureProfileExists(user);
    const { error } = await admin.from('comment_reports').insert({
      comment_id: commentId,
      reporter_id: user.id,
      reason,
      details,
    });

    if (error) {
      if (error.code === '23505') {
        return res.status(409).json({
          success: false,
          code: 'ALREADY_REPORTED',
          error: 'You have already reported this comment.',
        });
      }
      return res.status(400).json({ success: false, error: 'Failed to submit report.' });
    }

    return res.status(201).json({ success: true, message: 'Report submitted for moderator review.' });
  } catch (err: any) {
    return sendCommunityError(res, err, 500, 'Failed to submit report.');
  }
});

communityRouter.get('/moderation/reports', requireAuth, requireModerator, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const statusFilter = req.query.status !== undefined ? Number(req.query.status) : 0;
  const admin = SupabaseService.getAdminClient();

  try {
    let query = admin
      .from('comment_reports')
      .select(`
        id,
        comment_id,
        reason,
        details,
        status,
        created_at,
        reporter:profiles!comment_reports_reporter_profile_fkey(id, username, display_name),
        comment:comments!comment_reports_comment_id_fkey(
          id,
          anime_id,
          episode_id,
          content,
          created_at,
          author:profiles!comments_profile_fkey(id, username, display_name, avatar_url)
        )
      `)
      .order('created_at', { ascending: false })
      .limit(50);

    if ([0, 1, 2].includes(statusFilter)) {
      query = query.eq('status', statusFilter);
    }

    const { data, error } = await query;
    if (error) throw error;

    return res.json({ success: true, reports: data || [] });
  } catch (err: any) {
    console.warn('[Moderation] List reports error:', err?.message);
    return res.status(500).json({ success: false, error: 'Failed to load moderation queue.' });
  }
});

communityRouter.post('/moderation/reports/:reportId/resolve', requireAuth, requireModerator, async (req: Request, res: Response) => {
  const reportId = Number(req.params.reportId);
  if (!Number.isInteger(reportId) || reportId <= 0) {
    return res.status(400).json({ success: false, error: 'Invalid report ID.' });
  }

  const action = req.body?.action;
  if (!['remove_comment', 'dismiss'].includes(action)) {
    return res.status(400).json({ success: false, error: 'Invalid moderation action.' });
  }

  const admin = SupabaseService.getAdminClient();

  try {
    const { data: report } = await admin
      .from('comment_reports')
      .select('id, comment_id')
      .eq('id', reportId)
      .maybeSingle();

    if (!report) {
      return res.status(404).json({ success: false, error: 'Report not found.' });
    }

    if (action === 'remove_comment') {
      await admin.from('comments').delete().eq('id', report.comment_id);
      return res.json({ success: true, action: 'remove_comment', reportId });
    }

    await admin
      .from('comment_reports')
      .update({ status: 2 })
      .eq('id', reportId);

    return res.json({ success: true, action: 'dismiss', reportId });
  } catch (err: any) {
    console.warn('[Moderation] Resolve report error:', err?.message);
    return res.status(500).json({ success: false, error: 'Failed to process moderation action.' });
  }
});
