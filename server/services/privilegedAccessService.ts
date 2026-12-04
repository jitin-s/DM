import crypto from 'crypto';

/**
 * SHA-256 digests of normalized (lowercased, trimmed) Google emails.
 * Admin accounts receive BOTH Administrator role AND Royal VIP privileges.
 * Premium accounts receive ALL Royal VIP features (100% ad-free, frames, cinema perks)
 * without Administrator elevation. Stored strictly as irreversible digests.
 */
const DEFAULT_ADMIN_EMAIL_HASHES = new Set<string>([
  '429aba9735427d06353168a941a2b63996be7204cfa524a5da467f432eccb0d1',
  'ed413f209a92a72b9273ce4230072e94bca68c466c8985286a77cfc818f6e860',
]);

const DEFAULT_VIP_ONLY_EMAIL_HASHES = new Set<string>([
  '7acad89c1c17bcb02934f7c979399a05c26b093db4422543b550adaeff326786',
]);

export function hashNormalizedEmail(email?: string | null): string {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return '';
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

function getAdminEmailHashes(): Set<string> {
  const extraRaw = String(process.env.DEVILMOTION_PRIVILEGED_GOOGLE_EMAILS || '').trim();
  if (!extraRaw) return DEFAULT_ADMIN_EMAIL_HASHES;

  const combined = new Set<string>(DEFAULT_ADMIN_EMAIL_HASHES);
  for (const part of extraRaw.split(',')) {
    const digest = hashNormalizedEmail(part);
    if (digest) combined.add(digest);
  }
  return combined;
}

function getPremiumEmailHashes(): Set<string> {
  const combined = new Set<string>([
    ...getAdminEmailHashes(),
    ...DEFAULT_VIP_ONLY_EMAIL_HASHES,
  ]);
  const extraVipRaw = String(process.env.DEVILMOTION_PREMIUM_GOOGLE_EMAILS || '').trim();
  if (extraVipRaw) {
    for (const part of extraVipRaw.split(',')) {
      const digest = hashNormalizedEmail(part);
      if (digest) combined.add(digest);
    }
  }
  return combined;
}

/**
 * Checks whether an email matches any protected Admin or Royal VIP digest allowlist.
 * Used strictly server-side (e.g. blocking manual/legacy password registration).
 */
export function isPrivilegedEmailAddress(email?: string | null): boolean {
  const digest = hashNormalizedEmail(email);
  if (!digest) return false;
  return getPremiumEmailHashes().has(digest);
}

function verifyConfirmedGoogleEmailAgainstSet(supabaseUser: any, allowedHashes: Set<string>): boolean {
  if (!supabaseUser?.id || !supabaseUser?.email) return false;

  const userEmail = String(supabaseUser.email).trim().toLowerCase();
  const userDigest = hashNormalizedEmail(userEmail);
  if (!userDigest || !allowedHashes.has(userDigest)) {
    return false;
  }

  const emailConfirmed = Boolean(supabaseUser.email_confirmed_at || supabaseUser.confirmed_at);
  if (!emailConfirmed) {
    return false;
  }

  const identities = Array.isArray(supabaseUser.identities) ? supabaseUser.identities : [];
  const hasVerifiedGoogleIdentity = identities.some((identity: any) => {
    if (!identity || String(identity.provider || '').toLowerCase() !== 'google') {
      return false;
    }
    const idData = identity.identity_data || {};
    const googleEmail = String(idData.email || userEmail).trim().toLowerCase();
    const googleVerified = idData.email_verified !== false && idData.email_verified !== 'false';
    const googleDigest = hashNormalizedEmail(googleEmail);
    return googleVerified && googleEmail === userEmail && allowedHashes.has(googleDigest);
  });

  if (hasVerifiedGoogleIdentity) {
    return true;
  }

  const appMeta = supabaseUser.app_metadata || {};
  const providers = Array.isArray(appMeta.providers)
    ? appMeta.providers.map((p: any) => String(p).toLowerCase())
    : [];
  const primaryProvider = String(appMeta.provider || '').toLowerCase();

  return identities.length === 0 && (primaryProvider === 'google' || providers.includes('google'));
}

/**
 * Strictly verifies that a Supabase Auth user holds a confirmed Google OAuth
 * identity belonging to an Administrator account.
 */
export function isVerifiedPrivilegedGoogleUser(supabaseUser: any): boolean {
  return verifyConfirmedGoogleEmailAgainstSet(supabaseUser, getAdminEmailHashes());
}

/**
 * Strictly verifies that a Supabase Auth user holds a confirmed Google OAuth
 * identity belonging to any Royal VIP Premium account (Admin + VIP-only accounts).
 */
export function isVerifiedPremiumGoogleUser(supabaseUser: any): boolean {
  return verifyConfirmedGoogleEmailAgainstSet(supabaseUser, getPremiumEmailHashes());
}

export const PRIVILEGED_PREMIUM_TIER = 'royal_vip';
export const VALID_AVATAR_FRAMES = new Set([
  'none',
  'royal_gold',
  'crimson_oni',
  'celestial_aura',
  'obsidian_crown',
]);
