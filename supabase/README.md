# DevilMotion — Supabase Database, Auth, Episode Comments & Reactions Guide

## 1. SQL Migration (Execute Once in Supabase SQL Editor)
Open **Supabase Dashboard → SQL Editor → New query** and execute:
- [`supabase/migrations/20261205_unified_auth_community_no_ip.sql`](./migrations/20261205_unified_auth_community_no_ip.sql)

It is completely idempotent and sets up:
- `profiles` (1:1 with `auth.users`, `username VARCHAR(20)`, `display_name VARCHAR(40)`, `avatar_url`, `role`, `created_at`)
- `comments` (unified storage-lean table for both `episode_id IS NULL` anime-level discussions and `episode_id IS NOT NULL` episode-specific discussions)
- `comment_votes` (`1 = Like`, `-1 = Dislike`, `PRIMARY KEY (comment_id, user_id)`)
- `anime_reactions` (`1..5`, `PRIMARY KEY (anime_id, user_id)`)
- `episode_reactions` (`1..5`, `PRIMARY KEY (episode_id, user_id)`)
- `episode_ratings` (`1..5` star rating migrated strictly to `user_id` — drops all `ip_hash` columns/constraints while preserving historical counts)
- `comment_reports`, strict Row Level Security (`auth.uid()`), anti-escalation triggers, and non-N+1 SQL RPCs.

---

## 2. Supabase Authentication & URL Configuration
In **Supabase Dashboard → Authentication → URL Configuration**:
- **Site URL**: `https://devilmotion.live`
- **Redirect URLs** (add all):
  - `https://devilmotion.live/auth/callback`
  - `https://*.vercel.app/auth/callback`
  - `http://localhost:5173/auth/callback`
  - `http://localhost:3000/auth/callback`

### Email Verification (Manual Auth)
- **Authentication → Providers → Email**: keep **Enable Email provider** and **Confirm email** enabled so accounts must verify email and unverified emails cannot auto-link accounts.

### Google OAuth Setup
1. Open Google Cloud Console → **APIs & Services → Credentials → Create OAuth Client ID (Web application)**.
2. Set **Authorized redirect URI** to `https://hmocdcgwcjaonrqcuxma.supabase.co/auth/v1/callback`.
3. Paste **Client ID** and **Client Secret** in **Supabase → Authentication → Providers → Google**.

### Discord OAuth Setup
1. Open Discord Developer Portal (`https://discord.com/developers/applications`) → **New Application** → **OAuth2**.
2. Add **Redirect**: `https://hmocdcgwcjaonrqcuxma.supabase.co/auth/v1/callback`.
3. Paste **Client ID** and **Client Secret** in **Supabase → Authentication → Providers → Discord**.

---

## 3. Environment Variables (`.env` & Vercel Project Settings)
```env
# Public Supabase Client Config (safe for browser/Vite)
SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
NEXT_PUBLIC_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="your-publishable-or-anon-key"

# Server-Only Secret (NEVER expose to frontend or VITE_/NEXT_PUBLIC_)
SUPABASE_SECRET_KEY="your-supabase-secret-or-service-role-key"
```

---

## 4. Granting Moderator / Administrator Role
After creating your account on DevilMotion, run this in Supabase **SQL Editor**:
```sql
UPDATE public.profiles
SET role = 'admin'
WHERE username = 'your_username_here';
```

---

## 5. Privacy & Storage Rules
- **100% Authenticated UUID Identity (`auth.uid()`)**: ZERO IP addresses, IP hashes, or browser/device fingerprints are used or stored anywhere for comments, votes, reactions, or ratings.
- **Role Protection**: Trigger `trg_protect_profile_role` prevents self-promotion.
