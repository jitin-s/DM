import crypto from 'crypto';

/**
 * SHA-256 digests of normalized (lowercased, trimmed) Google emails granted
 * DevilMotion Royal VIP + Administrator privileges. Stored as irreversible digests
 * so plaintext admin emails are never exposed in bundles, logs, or responses.
 */
const DEFAULT_PRIVILEGED_EMAIL_HASHES = new Set<string>([
  '429aba9735427d06353168a941a2b63996be7204cfa524a5da467f432eccb0d1',
  'ed413f209a92a72b9273ce4230072e94bca68c466c8985286a77cfc818f6e860',
]);

export function hashNormalizedEmail(email?: string | null): string {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return '';
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

function getPrivilegedEmailHashes(): Set<string> {
  const extraRaw = String(process.env.DEVILMOTION_PRIVILEGED_GOOGLE_EMAILS || '').trim();
  if (!extraRaw) return DEFAULT_PRIVILEGED_EMAIL_HASHES;

  const combined = new Set<string>(DEFAULT_PRIVILEGED_EMAIL_HASHES);
  for (const part of extraRaw.split(',')) {
    const digest = hashNormalizedEmail(part);
    if (digest) combined.add(digest);
  }
  return combined;
}

/**
 * Checks whether an email matches the server-side privileged digest allowlist.
 * Used strictly on the server (e.g. blocking manual/legacy password registration).
 */
export function isPrivilegedEmailAddress(email?: string | null): boolean {
  const digest = hashNormalizedEmail(email);
  if (!digest) return false;
  return getPrivilegedEmailHashes().has(digest);
}

/**
 * Strictly verifies that a Supabase Auth user holds a confirmed Google OAuth
 * identity matching one of the privileged email digests.
 * Rejects unverified emails, email/password accounts without verified Google OAuth,
 * and client-supplied user_metadata claims.
 */
export function isVerifiedPrivilegedGoogleUser(supabaseUser: any): boolean {
  if (!supabaseUser?.id || !supabaseUser?.email) return false;

  const userEmail = String(supabaseUser.email).trim().toLowerCase();
  if (!userEmail || !isPrivilegedEmailAddress(userEmail)) {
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
    return googleVerified && googleEmail === userEmail && isPrivilegedEmailAddress(googleEmail);
  });

  if (hasVerifiedGoogleIdentity) {
    return true;
  }

  // Secondary check if identities array wasn't hydrated: require verified Google app_metadata provider
  const appMeta = supabaseUser.app_metadata || {};
  const providers = Array.isArray(appMeta.providers)
    ? appMeta.providers.map((p: any) => String(p).toLowerCase())
    : [];
  const primaryProvider = String(appMeta.provider || '').toLowerCase();

  return identities.length === 0 && (primaryProvider === 'google' || providers.includes('google'));
}

export const PRIVILEGED_PREMIUM_TIER = 'royal_vip';
export const VALID_AVATAR_FRAMES = new Set([
  'none',
  'royal_gold',
  'crimson_oni',
  'celestial_aura',
  'obsidian_crown',
]);
