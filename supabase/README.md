# DevilMotion — Supabase Database, Auth, Comments & Reactions Guide

## 1. SQL Migrations (Execute in Supabase SQL Editor)
Run both migration files in **Supabase Dashboard → SQL Editor → New query**:
1. [`supabase/migrations/20261202_create_episode_ratings.sql`](./migrations/20261202_create_episode_ratings.sql) — Permanent episode ratings (`One IP = One Rating = One Episode`).
2. [`supabase/migrations/20261204_create_auth_community.sql`](./migrations/20261204_create_auth_community.sql) — Profiles (`auth.users` sync trigger), Comments & Replies, Account-Based Comment Votes, Account-Based Anime Reactions, Comment Reports, RLS policies, and Non-N+1 SQL RPCs.

---

## 2. Supabase Authentication & URL Configuration
In **Supabase Dashboard → Authentication → URL Configuration**:
- **Site URL**: `https://devilmotion.live`
- **Redirect URLs** (add all):
  - `https://devilmotion.live/auth/callback`
  - `https://*.vercel.app/auth/callback`
  - `http://localhost:5173/auth/callback`
  - `http://localhost:3000/auth/callback`

### Manual Auth & Email Verification
- Under **Authentication → Providers → Email**: ensure **Enable Email provider** and **Confirm email** are enabled so email/password signups verify their email before login and unverified emails cannot auto-merge accounts.

### Google OAuth Setup
1. Open Google Cloud Console → **APIs & Services → Credentials → Create OAuth Client ID (Web application)**.
2. Add **Authorized redirect URI**: `https://<YOUR-PROJECT-REF>.supabase.co/auth/v1/callback`
3. Copy **Client ID** and **Client Secret** into **Supabase Dashboard → Authentication → Providers → Google**.

### Discord OAuth Setup
1. Open Discord Developer Portal (`https://discord.com/developers/applications`) → **New Application** → **OAuth2**.
2. Add **Redirect**: `https://<YOUR-PROJECT-REF>.supabase.co/auth/v1/callback`
3. Copy **Client ID** and **Client Secret** into **Supabase Dashboard → Authentication → Providers → Discord**.

---

## 3. Environment Variables (`.env` & Vercel Project Settings)
```env
# Supabase Project URL & Publishable/Anon Key (safe for browser/Vite)
SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
NEXT_PUBLIC_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="your-publishable-or-anon-key"

# SERVER-ONLY SECRETS (Never prefix with VITE_ or NEXT_PUBLIC_)
SUPABASE_SECRET_KEY="your-supabase-secret-or-service-role-key"
RATING_IP_HASH_SECRET="your-64-char-random-hex-secret"
```

---

## 4. Granting Moderator / Administrator Role
After creating your own account in DevilMotion, run this in Supabase **SQL Editor** to elevate your account to admin so the Moderation Queue unlocks safely server-side:
```sql
UPDATE public.profiles
SET role = 'admin'
WHERE username = 'your_username_here';
```

---

## 5. Privacy & Security Guarantees
- **Account-Based Interactions**: Comments, replies, likes, dislikes, anime reactions, and comment reports strictly use authenticated `auth.users` UUIDs with `UNIQUE(comment_id, user_id)`, `UNIQUE(user_id, anime_id)`, and `UNIQUE(comment_id, reporter_id)` — **zero IP addresses** are ever used or stored for community features.
- **Role Protection**: Trigger `trg_protect_profile_role` and RLS block users from self-promoting to `moderator`/`admin`.
- **IP-Based Episode Ratings**: Separate `episode_ratings` table hashes client IPs server-side with HMAC-SHA256 (`RATING_IP_HASH_SECRET`). Note that shared Wi-Fi/NAT IPs share one vote per episode, while VPNs/dynamic IPs may obtain a new IP.
