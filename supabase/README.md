# DevilMotion — Supabase Persistent Episode Rating System

## Overview
DevilMotion stores permanent, public, episode-specific ratings (1–5 stars) in **Supabase PostgreSQL**, keyed strictly on a collision-proof episode identifier (`${animeId}:ep:${episodeNumber}`, e.g. `21:ep:1`) and enforced with **One IP Address = One Rating = One Episode**.

---

## Database Setup & SQL Migration
Run the SQL migration file in your Supabase Dashboard (**SQL Editor -> New Query -> Run**):

- Migration file: [`supabase/migrations/20261202_create_episode_ratings.sql`](../supabase/migrations/20261202_create_episode_ratings.sql)

What this creates:
1. `public.episode_ratings` table with:
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `anime_id TEXT NOT NULL` (non-empty check)
   - `episode_id TEXT NOT NULL` (non-empty check, uniquely identifies an anime episode)
   - `rating SMALLINT NOT NULL CHECK (rating >= 1 AND rating <= 5)`
   - `ip_hash TEXT NOT NULL` (HMAC-SHA256 digest computed only on the server)
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `CONSTRAINT episode_ratings_unique_episode_ip UNIQUE (episode_id, ip_hash)`
2. Indexes:
   - `idx_episode_ratings_episode_id`
   - `idx_episode_ratings_anime_episode`
3. Strict Row Level Security (RLS):
   - Direct `SELECT`, `INSERT`, `UPDATE`, and `DELETE` are revoked/denied for `anon` and `authenticated` roles.
   - Only `service_role` (DevilMotion server API) can insert rows or query user vote status.
4. `public.get_episode_rating_stats(p_episode_id TEXT)`:
   - Parameterized `SECURITY DEFINER` PostgreSQL function returning only aggregated `(episode_id, average_rating, total_ratings, has_ratings)`.
   - Never returns raw rows or `ip_hash` digests.

---

## Required Environment Variables (`.env` & Vercel Project Settings)

```env
# Supabase Project URL (set both or SUPABASE_URL)
SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
NEXT_PUBLIC_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"

# Supabase Public Anon Key
NEXT_PUBLIC_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"

# SECRET — Server-only! Never prefix with VITE_ or NEXT_PUBLIC_
SUPABASE_SERVICE_ROLE_KEY="YOUR_SUPABASE_SERVICE_ROLE_KEY"

# SECRET — 64-char random hex secret for HMAC-SHA256 IP hashing
RATING_IP_HASH_SECRET="YOUR_64_CHAR_RANDOM_SECRET"
```

Generate a strong `RATING_IP_HASH_SECRET` locally with Node:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## Security & Privacy Guarantees
- **No Raw IPs Stored**: Raw IP addresses are normalized (IPv4, IPv4-mapped IPv6 `::ffff:x.x.x.x`, and canonical IPv6) and immediately hashed server-side via HMAC-SHA256 + `RATING_IP_HASH_SECRET`.
- **Trusted Proxy Headers Only**: On Vercel, IP extraction reads Vercel edge headers (`x-vercel-forwarded-for`, `x-real-ip`) and never blindly trusts arbitrary client-supplied headers or client-supplied `ip_hash`.
- **Race-Safe Deduplication**: Simultaneous duplicate submissions trigger PostgreSQL unique constraint `23505`, returning HTTP `409 ALREADY_RATED` without replacing the original rating.
- **Zero Impact on Streaming**: Rating requests run completely asynchronously with dedicated timeouts and degrade safely if Supabase is unconfigured or temporarily offline.

---

## Known Limitation of IP-Based Identification
IP-based deduplication provides strong anonymous protection without requiring user accounts or logins, but carries inherent network limitations:
- **Shared Public IPs**: Multiple visitors behind the same NAT/Wi-Fi router (such as family members, dorms, or office networks) share one public IP address and therefore share the one-rating-per-episode limit.
- **Dynamic IPs & VPNs**: Mobile carrier IP rotation or switching VPN exit nodes changes a visitor's public IP address and may allow another vote from a different IP.
