// server/app.ts
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import bcrypt2 from "bcryptjs";

// server/db.ts
import { PrismaClient } from "@prisma/client";
import fs from "fs";
import path from "path";
import os from "os";
var prismaInstance = null;
try {
  if (process.env.VERCEL) {
    const currentDbUrl = process.env.DATABASE_URL || "";
    if (!currentDbUrl || currentDbUrl.includes("dev.db")) {
      const tmpDbPath = path.join(os.tmpdir(), "dev.db");
      if (!fs.existsSync(tmpDbPath)) {
        const candidates = [
          path.join(process.cwd(), "prisma", "dev.db"),
          path.join(process.cwd(), "dev.db")
        ];
        for (const c of candidates) {
          if (fs.existsSync(c)) {
            try {
              fs.copyFileSync(c, tmpDbPath);
              break;
            } catch {
            }
          }
        }
      }
      if (fs.existsSync(tmpDbPath)) {
        const cleanUrl = tmpDbPath.replace(/\\/g, "/");
        process.env.DATABASE_URL = `file:${cleanUrl}?connection_limit=1&timeout=20000`;
      }
    }
  }
  const globalForPrisma = global;
  prismaInstance = globalForPrisma.prisma || new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"]
  });
  if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prismaInstance;
  if (!process.env.VERCEL && prismaInstance) {
    prismaInstance.$queryRawUnsafe("PRAGMA journal_mode = WAL;").then(() => prismaInstance.$queryRawUnsafe("PRAGMA busy_timeout = 20000;")).then(() => prismaInstance.$queryRawUnsafe("PRAGMA synchronous = NORMAL;")).catch((err) => console.warn("[Prisma SQLite Pragmas]", err?.message));
  }
} catch (initErr) {
  console.warn("[Prisma Initialization Warning]:", initErr?.message);
  prismaInstance = null;
}
function createSafeModelDelegate(modelName) {
  return new Proxy({}, {
    get(_, method) {
      return async (...args) => {
        try {
          if (prismaInstance && prismaInstance[modelName]) {
            const delegate = prismaInstance[modelName];
            if (typeof delegate[method] === "function") {
              return await delegate[method](...args);
            }
          }
        } catch (dbErr) {
          console.warn(`[Safe DB Warning] ${modelName}.${method} failed, using safe fallback:`, dbErr?.message);
        }
        if (method === "findMany") return [];
        if (method === "count") return 0;
        if (method === "upsert" || method === "create" || method === "update") {
          return args[0]?.create || args[0]?.data || null;
        }
        return null;
      };
    }
  });
}
var prisma = new Proxy({}, {
  get(target, prop) {
    if (prop === "$queryRaw" || prop === "$queryRawUnsafe" || prop === "$executeRaw" || prop === "$executeRawUnsafe") {
      return async () => [];
    }
    if (prop === "$connect" || prop === "$disconnect") {
      return async () => {
      };
    }
    if (prop === "$transaction") {
      return async (cb) => {
        if (typeof cb === "function") {
          return await cb(prisma);
        }
        if (Array.isArray(cb)) {
          return await Promise.all(cb);
        }
        return null;
      };
    }
    return createSafeModelDelegate(prop);
  }
});

// server/routes/authRoutes.ts
import crypto2 from "crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

// server/middleware/security.ts
var securityHeaders = (req, res, next) => {
  res.removeHeader("X-Powered-By");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), vr=()"
  );
  const cspDirectives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https: http:",
    "frame-src 'self' https://aniembed.se https://embed.vidwave.sbs https://embed.vidwave.site https://animeembed.com https://megaplay.buzz https://vidsrc.to https://anikotoapi.site",
    "connect-src 'self' http://localhost:* http://127.0.0.1:* https://*.supabase.co wss://*.supabase.co https://graphql.anilist.co https://api.myanimelist.net https://api.jikan.moe https://aniembed.se https://embed.vidwave.sbs https://embed.vidwave.site https://animeembed.com https://anikotoapi.site https://va.vercel-scripts.com https://vitals.vercel-insights.com",
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "upgrade-insecure-requests"
  ];
  res.setHeader("Content-Security-Policy", cspDirectives.join("; "));
  if (process.env.NODE_ENV === "production" && req.secure) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
  }
  next();
};
var rateLimitStores = {
  global: /* @__PURE__ */ new Map(),
  auth: /* @__PURE__ */ new Map(),
  search: /* @__PURE__ */ new Map()
};
var gcInterval = setInterval(() => {
  const now = Date.now();
  for (const store of Object.values(rateLimitStores)) {
    for (const [key, value] of store.entries()) {
      if (now > value.resetTime) {
        store.delete(key);
      }
    }
  }
}, 6e4);
if (gcInterval.unref) gcInterval.unref();
function createRateLimiter(options) {
  const { windowMs, max, message = "Too many requests. Please try again later.", storeName = "global" } = options;
  const store = rateLimitStores[storeName];
  return (req, res, next) => {
    const ip = req.headers["x-forwarded-for"]?.split(",")[0].trim() || req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    let record = store.get(ip);
    if (!record || now > record.resetTime) {
      record = { count: 1, resetTime: now + windowMs };
      store.set(ip, record);
    } else {
      record.count += 1;
    }
    const remaining = Math.max(0, max - record.count);
    const resetSeconds = Math.ceil((record.resetTime - now) / 1e3);
    res.setHeader("X-RateLimit-Limit", max);
    res.setHeader("X-RateLimit-Remaining", remaining);
    res.setHeader("X-RateLimit-Reset", resetSeconds);
    if (record.count > max) {
      res.setHeader("Retry-After", resetSeconds);
      return res.status(429).json({
        error: message,
        retryAfter: resetSeconds
      });
    }
    next();
  };
}
var globalRateLimiter = createRateLimiter({
  windowMs: 60 * 1e3,
  // 1 minute
  max: 200,
  message: "Traffic rate limit exceeded. Please slow down your requests.",
  storeName: "global"
});
var authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1e3,
  // 15 minutes
  max: 15,
  // Max 15 login attempts per 15 mins to defeat brute-forcing
  message: "Too many authentication attempts. Please try again in 15 minutes.",
  storeName: "auth"
});
var searchRateLimiter = createRateLimiter({
  windowMs: 60 * 1e3,
  // 1 minute
  max: 60,
  // Max 60 searches per minute
  message: "Search query rate limit reached. Please wait a moment before searching again.",
  storeName: "search"
});
var sanitizeString = (input, maxLength = 200) => {
  if (typeof input !== "string") return "";
  return input.replace(/[\x00-\x1F\x7F]/g, "").trim().slice(0, maxLength);
};
var sanitizeNumber = (input, min = 1, max = 1e6, fallback = 1) => {
  const num = parseInt(String(input), 10);
  if (isNaN(num)) return fallback;
  return Math.min(Math.max(num, min), max);
};
var safeErrorHandler = (err, req, res, next) => {
  const sanitizedMessage = err?.message ? String(err.message).replace(/[a-zA-Z0-9_\-\.]{30,}/g, "[REDACTED]") : "Unknown error";
  console.error(`[Security API Error] [${req.method} ${req.path}]:`, sanitizedMessage);
  if (res.headersSent) {
    return next(err);
  }
  const status = typeof err.status === "number" ? err.status : 500;
  return res.status(status).json({
    error: status === 404 ? "Resource not found" : "Unable to complete your request. Please try again."
  });
};

// server/services/supabaseService.ts
import { createClient } from "@supabase/supabase-js";
var adminClient = null;
function cleanEnvValue(raw) {
  return String(raw || "").trim().replace(/^['"]|['"]$/g, "").trim();
}
function getSupabaseUrl() {
  return cleanEnvValue(process.env.SUPABASE_URL) || cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL) || cleanEnvValue(process.env.VITE_SUPABASE_URL);
}
function getServiceRoleKey() {
  return cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY) || cleanEnvValue(process.env.SUPABASE_SECRET_KEY) || cleanEnvValue(process.env.SUPABASE_SERVICE_KEY);
}
function getPublishableKey() {
  return cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) || cleanEnvValue(process.env.SUPABASE_PUBLISHABLE_KEY) || cleanEnvValue(process.env.VITE_SUPABASE_ANON_KEY) || cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) || cleanEnvValue(process.env.SUPABASE_ANON_KEY);
}
var SupabaseService = class {
  /**
   * Public non-secret Supabase client config (URL + Publishable/Anon Key only).
   * NEVER returns SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY.
   */
  static getPublicConfig() {
    const url = getSupabaseUrl();
    const publishableKey = getPublishableKey();
    return {
      configured: Boolean(url && publishableKey && url.startsWith("http")),
      url,
      publishableKey
    };
  }
  /**
   * Verify a Supabase JWT access token strictly server-side using Auth API.
   */
  static async verifyUserToken(accessToken) {
    if (!accessToken || !this.isConfigured()) return null;
    try {
      const admin = this.getAdminClient();
      const { data, error } = await admin.auth.getUser(accessToken);
      if (error || !data?.user) return null;
      return data.user;
    } catch {
      return null;
    }
  }
  /**
   * Check whether Supabase server-side credentials are configured.
   */
  static isConfigured() {
    const url = getSupabaseUrl();
    const key = getServiceRoleKey();
    return Boolean(url && key && url.startsWith("http"));
  }
  /**
   * Server-only Supabase admin client using SUPABASE_SERVICE_ROLE_KEY.
   * NEVER expose this client or key to frontend/browser code.
   */
  static getAdminClient() {
    if (adminClient) return adminClient;
    const url = getSupabaseUrl();
    const serviceRoleKey = getServiceRoleKey();
    if (!url || !serviceRoleKey) {
      throw new Error("Supabase server configuration is missing.");
    }
    adminClient = createClient(url, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      }
    });
    return adminClient;
  }
};

// server/services/privilegedAccessService.ts
import crypto from "crypto";
var DEFAULT_ADMIN_EMAIL_HASHES = /* @__PURE__ */ new Set([
  "429aba9735427d06353168a941a2b63996be7204cfa524a5da467f432eccb0d1",
  "ed413f209a92a72b9273ce4230072e94bca68c466c8985286a77cfc818f6e860",
  "7acad89c1c17bcb02934f7c979399a05c26b093db4422543b550adaeff326786"
]);
var DEFAULT_VIP_ONLY_EMAIL_HASHES = /* @__PURE__ */ new Set();
function hashNormalizedEmail(email) {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized) return "";
  return crypto.createHash("sha256").update(normalized, "utf8").digest("hex");
}
function getAdminEmailHashes() {
  const extraRaw = String(process.env.DEVILMOTION_PRIVILEGED_GOOGLE_EMAILS || "").trim();
  if (!extraRaw) return DEFAULT_ADMIN_EMAIL_HASHES;
  const combined = new Set(DEFAULT_ADMIN_EMAIL_HASHES);
  for (const part of extraRaw.split(",")) {
    const digest = hashNormalizedEmail(part);
    if (digest) combined.add(digest);
  }
  return combined;
}
function getPremiumEmailHashes() {
  const combined = /* @__PURE__ */ new Set([
    ...getAdminEmailHashes(),
    ...DEFAULT_VIP_ONLY_EMAIL_HASHES
  ]);
  const extraVipRaw = String(process.env.DEVILMOTION_PREMIUM_GOOGLE_EMAILS || "").trim();
  if (extraVipRaw) {
    for (const part of extraVipRaw.split(",")) {
      const digest = hashNormalizedEmail(part);
      if (digest) combined.add(digest);
    }
  }
  return combined;
}
function isPrivilegedEmailAddress(email) {
  const digest = hashNormalizedEmail(email);
  if (!digest) return false;
  return getPremiumEmailHashes().has(digest);
}
function verifyConfirmedGoogleEmailAgainstSet(supabaseUser, allowedHashes) {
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
  const hasVerifiedGoogleIdentity = identities.some((identity) => {
    if (!identity || String(identity.provider || "").toLowerCase() !== "google") {
      return false;
    }
    const idData = identity.identity_data || {};
    const googleEmail = String(idData.email || userEmail).trim().toLowerCase();
    const googleVerified = idData.email_verified !== false && idData.email_verified !== "false";
    const googleDigest = hashNormalizedEmail(googleEmail);
    return googleVerified && googleEmail === userEmail && allowedHashes.has(googleDigest);
  });
  if (hasVerifiedGoogleIdentity) {
    return true;
  }
  const appMeta = supabaseUser.app_metadata || {};
  const providers = Array.isArray(appMeta.providers) ? appMeta.providers.map((p) => String(p).toLowerCase()) : [];
  const primaryProvider = String(appMeta.provider || "").toLowerCase();
  return identities.length === 0 && (primaryProvider === "google" || providers.includes("google"));
}
function isVerifiedPrivilegedGoogleUser(supabaseUser) {
  return verifyConfirmedGoogleEmailAgainstSet(supabaseUser, getAdminEmailHashes());
}
function isVerifiedPremiumGoogleUser(supabaseUser) {
  return verifyConfirmedGoogleEmailAgainstSet(supabaseUser, getPremiumEmailHashes());
}
var PRIVILEGED_PREMIUM_TIER = "royal_vip";
var VALID_AVATAR_FRAMES = /* @__PURE__ */ new Set([
  "none",
  "royal_gold",
  "crimson_oni",
  "celestial_aura",
  "obsidian_crown"
]);

// server/routes/authRoutes.ts
var authRouter = Router();
var AUTH_SECRET = process.env.AUTH_SECRET || crypto2.randomBytes(48).toString("hex");
var EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var authenticateUser = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required" });
  }
  const token = authHeader.split(" ")[1]?.trim() || "";
  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }
  if (SupabaseService.isConfigured()) {
    try {
      const sbUser = await SupabaseService.verifyUserToken(token);
      if (sbUser?.id) {
        let isAdmin = isVerifiedPrivilegedGoogleUser(sbUser);
        if (!isAdmin) {
          const admin = SupabaseService.getAdminClient();
          const { data: profile } = await admin.from("profiles").select("role").eq("id", sbUser.id).maybeSingle();
          isAdmin = profile?.role === "admin";
        }
        req.user = {
          id: sbUser.id,
          role: isAdmin ? "ADMIN" : "USER",
          authSource: "supabase"
        };
        req.supabaseUser = sbUser;
        return next();
      }
    } catch {
    }
  }
  try {
    const decoded = jwt.verify(token, AUTH_SECRET);
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, name: true, email: true, role: true, avatar: true }
    });
    if (!user) {
      return res.status(401).json({ error: "User account not found" });
    }
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired authentication token" });
  }
};
var requireAdmin = (req, res, next) => {
  const user = req.user;
  if (!user || user.role !== "ADMIN") {
    return res.status(403).json({ error: "Access denied. Administrator privileges required." });
  }
  next();
};
authRouter.post("/register", authRateLimiter, async (req, res) => {
  try {
    const name = sanitizeString(req.body.name, 100);
    const email = sanitizeString(req.body.email, 255).toLowerCase();
    const password = typeof req.body.password === "string" ? req.body.password : "";
    if (!name || name.length < 2) {
      return res.status(400).json({ error: "A valid name (at least 2 characters) is required" });
    }
    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: "A valid email address is required" });
    }
    if (isPrivilegedEmailAddress(email)) {
      return res.status(400).json({ error: "An account with this email already exists" });
    }
    if (!password || password.length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters in length" });
    }
    if (password.length > 128) {
      return res.status(400).json({ error: "Password must not exceed 128 characters" });
    }
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return res.status(400).json({ error: "An account with this email already exists" });
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const role = "USER";
    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role
      }
    });
    const token = jwt.sign({ userId: user.id, role: user.role }, AUTH_SECRET, {
      expiresIn: "7d"
    });
    return res.status(201).json({
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      token
    });
  } catch (error) {
    console.error("[Auth API] Registration error:", error.message);
    return res.status(500).json({ error: "Registration failed. Please try again." });
  }
});
authRouter.post("/login", authRateLimiter, async (req, res) => {
  try {
    const email = sanitizeString(req.body.email, 255).toLowerCase();
    const password = typeof req.body.password === "string" ? req.body.password : "";
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }
    if (isPrivilegedEmailAddress(email)) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    const token = jwt.sign({ userId: user.id, role: user.role }, AUTH_SECRET, {
      expiresIn: "7d"
    });
    return res.json({
      user: { id: user.id, name: user.name, email: user.email, role: user.role, avatar: user.avatar },
      token
    });
  } catch (error) {
    console.error("[Auth API] Login error:", error.message);
    return res.status(500).json({ error: "Login failed. Please try again." });
  }
});
authRouter.get("/me", authenticateUser, async (req, res) => {
  const user = req.user;
  return res.json({ user });
});

// server/routes/animeRoutes.ts
import { Router as Router2 } from "express";

// server/services/anilistService.ts
import axios2 from "axios";

// server/services/jikanService.ts
import axios from "axios";
var JIKAN_BASE_URL = process.env.JIKAN_BASE_URL || "https://api.jikan.moe/v4";
var JikanService = class {
  static requestQueue = [];
  static isProcessingQueue = false;
  static lastRequestTimestamp = 0;
  static MIN_INTERVAL_MS = 360;
  // Max ~2.7 requests per second to stay safely under Jikan's 3 req/sec limit
  static memoryCache = /* @__PURE__ */ new Map();
  static CACHE_TTL_MS = 1e3 * 60 * 60 * 12;
  // 12 hours
  /**
   * Enqueue a request to respect Jikan's strict rate limits
   */
  static async enqueue(requestFn) {
    return new Promise((resolve, reject) => {
      this.requestQueue.push({ fn: requestFn, resolve, reject });
      this.processQueue();
    });
  }
  static async processQueue() {
    if (this.isProcessingQueue || this.requestQueue.length === 0) return;
    this.isProcessingQueue = true;
    while (this.requestQueue.length > 0) {
      const now = Date.now();
      const elapsed = now - this.lastRequestTimestamp;
      if (elapsed < this.MIN_INTERVAL_MS) {
        await new Promise((r) => setTimeout(r, this.MIN_INTERVAL_MS - elapsed));
      }
      const item = this.requestQueue.shift();
      if (!item) break;
      this.lastRequestTimestamp = Date.now();
      try {
        const result = await item.fn();
        item.resolve(result);
      } catch (error) {
        if (error.response?.status === 429) {
          const retryAfter = parseInt(error.response?.headers?.["retry-after"] || "2", 10);
          console.warn(`[Jikan] Rate limited (429). Backing off for ${retryAfter}s...`);
          await new Promise((r) => setTimeout(r, (retryAfter + 1) * 1e3));
          try {
            const retryResult = await item.fn();
            item.resolve(retryResult);
          } catch (retryErr) {
            item.reject(retryErr);
          }
        } else {
          item.reject(error);
        }
      }
    }
    this.isProcessingQueue = false;
  }
  /**
   * Fetch full anime metadata by MyAnimeList ID
   */
  static async getAnimeFull(malId) {
    const cacheKey = `jikan:anime:${malId}`;
    const cached = this.memoryCache.get(cacheKey);
    if (cached && cached.expiry > Date.now()) {
      return cached.data;
    }
    try {
      const data = await this.enqueue(async () => {
        const res = await axios.get(`${JIKAN_BASE_URL}/anime/${malId}/full`, {
          timeout: 3500
        });
        return res.data?.data;
      });
      if (data) {
        this.memoryCache.set(cacheKey, { data, expiry: Date.now() + this.CACHE_TTL_MS });
      }
      return data;
    } catch (err) {
      console.warn(`[Jikan] Failed to fetch anime full for MAL ID ${malId}:`, err.message);
      return null;
    }
  }
  /**
   * Fetch episodes list with titles, Japanese titles, and filler flags
   */
  static async getAnimeEpisodes(malId, page = 1) {
    const cacheKey = `jikan:episodes:${malId}:p${page}`;
    const cached = this.memoryCache.get(cacheKey);
    if (cached && cached.expiry > Date.now()) {
      return cached.data;
    }
    try {
      const data = await this.enqueue(async () => {
        const res = await axios.get(`${JIKAN_BASE_URL}/anime/${malId}/episodes?page=${page}`, {
          timeout: 3500
        });
        return res.data?.data || [];
      });
      if (data) {
        this.memoryCache.set(cacheKey, { data, expiry: Date.now() + this.CACHE_TTL_MS });
      }
      return data;
    } catch (err) {
      console.warn(`[Jikan] Failed to fetch episodes for MAL ID ${malId}:`, err.message);
      return [];
    }
  }
  /**
   * Fetch characters & voice actors
   */
  static async getAnimeCharacters(malId) {
    const cacheKey = `jikan:characters:${malId}`;
    const cached = this.memoryCache.get(cacheKey);
    if (cached && cached.expiry > Date.now()) {
      return cached.data;
    }
    try {
      const data = await this.enqueue(async () => {
        const res = await axios.get(`${JIKAN_BASE_URL}/anime/${malId}/characters`, {
          timeout: 3500
        });
        return res.data?.data || [];
      });
      if (data) {
        this.memoryCache.set(cacheKey, { data, expiry: Date.now() + this.CACHE_TTL_MS });
      }
      return data;
    } catch (err) {
      console.warn(`[Jikan] Failed to fetch characters for MAL ID ${malId}:`, err.message);
      return [];
    }
  }
  /**
   * Search MAL via Jikan
   */
  static async searchAnime(query, limit = 5) {
    try {
      const data = await this.enqueue(async () => {
        const res = await axios.get(`${JIKAN_BASE_URL}/anime`, {
          params: { q: query, limit, sfw: true },
          timeout: 3500
        });
        return res.data?.data || [];
      });
      return data;
    } catch (err) {
      console.warn(`[Jikan] Search failed for query "${query}":`, err.message);
      return [];
    }
  }
};

// server/services/animeAggregationService.ts
var AnimeAggregationService = class {
  /**
   * Aggregate and normalize AniList data with Jikan & MAL enrichment, then persist into SQLite
   */
  static async ingestAndNormalize(aniListMedia, options = {}) {
    const { enrichWithJikan = false, flags = {} } = options;
    const anilistId = aniListMedia.id;
    let malId = aniListMedia.idMal || null;
    const totalEpisodesCount = aniListMedia.episodes || (aniListMedia.nextAiringEpisode ? aniListMedia.nextAiringEpisode.episode - 1 : 12);
    const titleEng = aniListMedia.title?.english || aniListMedia.title?.romaji || "Unknown Title";
    const titleRom = aniListMedia.title?.romaji || titleEng;
    const titleNat = aniListMedia.title?.native || "";
    const desc = (aniListMedia.description || "").replace(/<br\s*[\/]?>/gi, "\n").replace(/<[^>]+>/g, "").trim();
    const cover = aniListMedia.coverImage?.large || aniListMedia.coverImage?.extraLarge || aniListMedia.coverImage?.medium || "";
    const coverXL = aniListMedia.coverImage?.extraLarge || cover;
    const banner = aniListMedia.bannerImage || null;
    const genres = aniListMedia.genres || [];
    const studios = aniListMedia.studios?.nodes?.map((n) => n.name).filter(Boolean) || [];
    const rawScore = aniListMedia.averageScore;
    const anilistScore = rawScore ? rawScore > 10 ? rawScore / 10 : rawScore : null;
    let malScore = null;
    let alternativeTitles = [];
    let jikanEpisodes = [];
    let jikanCharacters = [];
    let jikanFullData = null;
    if (enrichWithJikan && malId) {
      try {
        const [full, epData, charData] = await Promise.all([
          JikanService.getAnimeFull(malId),
          JikanService.getAnimeEpisodes(malId, 1),
          JikanService.getAnimeCharacters(malId)
        ]);
        jikanFullData = full;
        if (full) {
          if (full.score) malScore = full.score;
          if (full.titles && Array.isArray(full.titles)) {
            alternativeTitles = full.titles.map((t) => t.title).filter(Boolean);
          }
        }
        jikanEpisodes = epData || [];
        jikanCharacters = charData || [];
      } catch (err) {
        console.warn(`[Aggregator] Jikan enrichment skipped for AniList ${anilistId}: ${err.message}`);
      }
    }
    const avgScore = anilistScore || malScore || 8;
    const animeRecord = await prisma.anime.upsert({
      where: { anilistId },
      update: {
        malId: malId || void 0,
        titleEnglish: titleEng,
        titleRomaji: titleRom,
        titleNative: titleNat || void 0,
        alternativeTitles: JSON.stringify(alternativeTitles),
        description: desc,
        coverImage: cover,
        coverImageExtraLarge: coverXL,
        bannerImage: banner,
        genres: JSON.stringify(genres),
        releaseYear: aniListMedia.seasonYear || aniListMedia.startDate?.year || null,
        season: aniListMedia.season || null,
        format: aniListMedia.format || "TV",
        status: aniListMedia.status || "FINISHED",
        totalEpisodes: aniListMedia.episodes || null,
        duration: aniListMedia.duration || 24,
        averageScore: avgScore,
        anilistScore,
        malScore,
        popularity: aniListMedia.popularity || null,
        studios: JSON.stringify(studios),
        lastSyncedAt: /* @__PURE__ */ new Date(),
        ...flags
      },
      create: {
        anilistId,
        malId,
        titleEnglish: titleEng,
        titleRomaji: titleRom,
        titleNative: titleNat || null,
        alternativeTitles: JSON.stringify(alternativeTitles),
        description: desc,
        coverImage: cover,
        coverImageExtraLarge: coverXL,
        bannerImage: banner,
        genres: JSON.stringify(genres),
        releaseYear: aniListMedia.seasonYear || aniListMedia.startDate?.year || null,
        season: aniListMedia.season || null,
        format: aniListMedia.format || "TV",
        status: aniListMedia.status || "FINISHED",
        totalEpisodes: aniListMedia.episodes || null,
        duration: aniListMedia.duration || 24,
        averageScore: avgScore,
        anilistScore,
        malScore,
        popularity: aniListMedia.popularity || null,
        studios: JSON.stringify(studios),
        firstSeenAt: /* @__PURE__ */ new Date(),
        lastSyncedAt: /* @__PURE__ */ new Date(),
        ...flags
      }
    });
    try {
      await prisma.animeSourceMetadata.upsert({
        where: {
          animeId_sourceName: {
            animeId: animeRecord.id,
            sourceName: "ANILIST"
          }
        },
        update: {
          metadata: JSON.stringify(aniListMedia),
          updatedAt: /* @__PURE__ */ new Date()
        },
        create: {
          animeId: animeRecord.id,
          sourceName: "ANILIST",
          sourceRecordId: String(anilistId),
          metadata: JSON.stringify(aniListMedia)
        }
      });
      if (jikanFullData && malId) {
        await prisma.animeSourceMetadata.upsert({
          where: {
            animeId_sourceName: {
              animeId: animeRecord.id,
              sourceName: "JIKAN"
            }
          },
          update: {
            metadata: JSON.stringify(jikanFullData),
            updatedAt: /* @__PURE__ */ new Date()
          },
          create: {
            animeId: animeRecord.id,
            sourceName: "JIKAN",
            sourceRecordId: String(malId),
            metadata: JSON.stringify(jikanFullData)
          }
        });
      }
    } catch {
    }
    if (enrichWithJikan) {
      try {
        const totalCount = totalEpisodesCount;
        const maxEpsToSync = Math.min(totalCount > 0 ? totalCount : 12, 50);
        for (let ep = 1; ep <= maxEpsToSync; ep++) {
          const jikanEp = jikanEpisodes.find((e) => e.mal_id === ep);
          const title = jikanEp?.title || `Episode ${ep}`;
          const titleJp = jikanEp?.title_japanese || null;
          const isFiller = Boolean(jikanEp?.filler);
          const isRecap = Boolean(jikanEp?.recap);
          const airedAt = jikanEp?.aired ? new Date(jikanEp.aired) : null;
          await prisma.episode.upsert({
            where: {
              animeId_episodeNumber: {
                animeId: animeRecord.id,
                episodeNumber: ep
              }
            },
            update: {
              episodeTitle: title,
              japaneseTitle: titleJp,
              filler: isFiller,
              recap: isRecap,
              airedAt,
              metadataSource: jikanEp ? "JIKAN" : "ANILIST",
              thumbnail: banner || cover,
              thumbnailUrl: banner || cover
            },
            create: {
              animeId: animeRecord.id,
              episodeNumber: ep,
              episodeTitle: title,
              japaneseTitle: titleJp,
              filler: isFiller,
              recap: isRecap,
              airedAt,
              metadataSource: jikanEp ? "JIKAN" : "ANILIST",
              thumbnail: banner || cover,
              thumbnailUrl: banner || cover,
              metadataStatus: "AVAILABLE"
            }
          });
        }
      } catch (epErr) {
        console.warn(`[Aggregator] Episode upsert skipped: ${epErr.message}`);
      }
    }
    if (jikanCharacters.length > 0) {
      await prisma.animeCharacter.deleteMany({ where: { animeId: animeRecord.id } });
      const topCharacters = jikanCharacters.slice(0, 12);
      for (const charItem of topCharacters) {
        const char = charItem.character;
        const voiceActor = charItem.voice_actors?.find(
          (va) => va.language === "Japanese"
        ) || charItem.voice_actors?.[0];
        if (char?.name) {
          await prisma.animeCharacter.create({
            data: {
              animeId: animeRecord.id,
              characterId: char.mal_id ? String(char.mal_id) : null,
              name: char.name,
              role: charItem.role || "Main",
              imageUrl: char.images?.jpg?.image_url || null,
              voiceActorName: voiceActor?.person?.name || null,
              voiceActorLanguage: voiceActor?.language || "Japanese",
              voiceActorImage: voiceActor?.person?.images?.jpg?.image_url || null
            }
          });
        }
      }
    }
    if (aniListMedia.nextAiringEpisode) {
      const nextEp = aniListMedia.nextAiringEpisode;
      await prisma.airingSchedule.upsert({
        where: {
          animeId_episodeNumber: {
            animeId: animeRecord.id,
            episodeNumber: nextEp.episode
          }
        },
        update: {
          airingAt: new Date(nextEp.airingAt * 1e3),
          timeUntilAiring: nextEp.timeUntilAiring,
          lastCheckedAt: /* @__PURE__ */ new Date()
        },
        create: {
          animeId: animeRecord.id,
          episodeNumber: nextEp.episode,
          airingAt: new Date(nextEp.airingAt * 1e3),
          timeUntilAiring: nextEp.timeUntilAiring,
          source: "ANILIST"
        }
      });
    }
    return {
      id: String(anilistId),
      anilistId,
      malId,
      title: {
        english: titleEng,
        romaji: titleRom,
        native: titleNat,
        alternative: alternativeTitles
      },
      description: desc,
      coverImage: {
        large: cover,
        extraLarge: coverXL,
        medium: cover
      },
      bannerImage: banner,
      format: aniListMedia.format || "TV",
      status: aniListMedia.status || "FINISHED",
      year: aniListMedia.seasonYear || aniListMedia.startDate?.year || 2024,
      season: aniListMedia.season,
      episodes: totalEpisodesCount,
      duration: aniListMedia.duration || 24,
      countryOfOrigin: "JP",
      rating: avgScore,
      scorePercent: Math.round(avgScore * 10),
      anilistScore,
      malScore,
      popularity: aniListMedia.popularity || 0,
      favourites: 0,
      genres,
      studios,
      isTrending: Boolean(flags.isTrending),
      isPopular: Boolean(flags.isPopular),
      isTopRated: Boolean(flags.isTopRated),
      isHindiDubbed: Boolean(flags.isHindiDubbed),
      isEnglishDubbed: Boolean(flags.isEnglishDubbed),
      isUpcoming: aniListMedia.status === "NOT_YET_RELEASED"
    };
  }
  /**
   * Enrich an existing DB anime record with Jikan if not enriched yet
   */
  static async enrichDbAnimeWithJikan(identifier) {
    const numId = typeof identifier === "number" ? identifier : parseInt(identifier, 10);
    const isNum = !isNaN(numId);
    const anime = await prisma.anime.findFirst({
      where: isNum ? {
        OR: [{ anilistId: numId }, { malId: numId }, { id: String(identifier) }]
      } : { id: String(identifier) },
      include: {
        characters: true,
        sourceMetadata: true
      }
    });
    if (!anime || !anime.malId) return;
    const alreadyHasJikan = anime.sourceMetadata.some((s) => s.sourceName === "JIKAN");
    if (alreadyHasJikan && anime.characters.length > 0) return;
    try {
      const [epData, charData] = await Promise.all([
        JikanService.getAnimeEpisodes(anime.malId, 1),
        JikanService.getAnimeCharacters(anime.malId)
      ]);
      for (const jikanEp of epData) {
        await prisma.episode.updateMany({
          where: {
            animeId: anime.id,
            episodeNumber: jikanEp.mal_id
          },
          data: {
            episodeTitle: jikanEp.title,
            japaneseTitle: jikanEp.title_japanese || null,
            filler: Boolean(jikanEp.filler),
            recap: Boolean(jikanEp.recap),
            metadataSource: "JIKAN",
            airedAt: jikanEp.aired ? new Date(jikanEp.aired) : void 0
          }
        });
      }
      if (charData.length > 0) {
        await prisma.animeCharacter.deleteMany({ where: { animeId: anime.id } });
        for (const charItem of charData.slice(0, 12)) {
          const char = charItem.character;
          const voiceActor = charItem.voice_actors?.find(
            (va) => va.language === "Japanese"
          ) || charItem.voice_actors?.[0];
          if (char?.name) {
            await prisma.animeCharacter.create({
              data: {
                animeId: anime.id,
                characterId: char.mal_id ? String(char.mal_id) : null,
                name: char.name,
                role: charItem.role || "Main",
                imageUrl: char.images?.jpg?.image_url || null,
                voiceActorName: voiceActor?.person?.name || null,
                voiceActorLanguage: voiceActor?.language || "Japanese",
                voiceActorImage: voiceActor?.person?.images?.jpg?.image_url || null
              }
            });
          }
        }
      }
    } catch (err) {
      console.warn(`[Aggregator] Background Jikan enrichment failed for ${anime.titleEnglish}: ${err.message}`);
    }
  }
};

// server/services/hindiCatalogService.ts
var OFFICIAL_HINDI_DUBBED_IDS = [
  151807,
  // Solo Leveling
  176496,
  // Solo Leveling Season 2 -Arise from the Shadow-
  113415,
  // JUJUTSU KAISEN
  145064,
  // JUJUTSU KAISEN Season 2
  131573,
  // JUJUTSU KAISEN 0
  101922,
  // Demon Slayer: Kimetsu no Yaiba
  112151,
  // Demon Slayer: Mugen Train Movie
  129874,
  // Demon Slayer: Mugen Train Arc
  142329,
  // Demon Slayer: Entertainment District Arc
  145139,
  // Demon Slayer: Swordsmith Village Arc
  166240,
  // Demon Slayer: Hashira Training Arc
  127230,
  // Chainsaw Man
  153288,
  // Kaiju No. 8
  171018,
  // DAN DA DAN
  185660,
  // DAN DA DAN Season 2
  154587,
  // Frieren: Beyond Journey's End
  140960,
  // SPY x FAMILY
  142838,
  // SPY x FAMILY Cour 2
  158927,
  // SPY x FAMILY Season 2
  20,
  // Naruto
  1735,
  // Naruto: Shippuden
  21,
  // ONE PIECE
  16498,
  // Attack on Titan
  20958,
  // Attack on Titan Season 2
  99147,
  // Attack on Titan Season 3
  104578,
  // Attack on Titan Season 3 Part 2
  110277,
  // Attack on Titan Final Season
  131681,
  // Attack on Titan Final Season Part 2
  21459,
  // My Hero Academia
  21856,
  // My Hero Academia Season 2
  100166,
  // My Hero Academia Season 3
  117193,
  // My Hero Academia Season 5
  139630,
  // My Hero Academia Season 6
  163139,
  // My Hero Academia Season 7
  97940,
  // Black Clover
  137822,
  // BLUE LOCK
  163146,
  // BLUE LOCK Season 2
  20605,
  // Tokyo Ghoul
  20850,
  // Tokyo Ghoul √A
  100240,
  // Tokyo Ghoul:re
  102351,
  // Tokyo Ghoul:re 2
  1535,
  // Death Note
  21087,
  // One-Punch Man
  97668,
  // One-Punch Man Season 2
  21355,
  // Re:ZERO -Starting Life in Another World-
  108632,
  // Re:ZERO Season 2
  119661,
  // Re:ZERO Season 2 Part 2
  163134,
  // Re:ZERO Season 3
  101280,
  // That Time I Got Reincarnated as a Slime
  108511,
  // That Time I Got Reincarnated as a Slime Season 2
  116742,
  // That Time I Got Reincarnated as a Slime Season 2 Part 2
  156822,
  // That Time I Got Reincarnated as a Slime Season 3
  108465,
  // Mushoku Tensei: Jobless Reincarnation
  127720,
  // Mushoku Tensei Cour 2
  146065,
  // Mushoku Tensei Season 2
  166873,
  // Mushoku Tensei Season 2 Part 2
  161645,
  // The Apothecary Diaries
  176301,
  // The Apothecary Diaries Season 2
  113717,
  // Ranking of Kings
  132405,
  // My Dress-Up Darling
  154768,
  // My Dress-Up Darling Season 2
  21202,
  // KONOSUBA Season 1
  21699,
  // KONOSUBA Season 2
  136804,
  // KONOSUBA Season 3
  151801,
  // MASHLE: MAGIC AND MUSCLES
  128893,
  // Hell's Paradise
  151970,
  // Shangri-La Frontier
  163270,
  // WIND BREAKER
  115230,
  // Tower of God
  120120,
  // Tokyo Revengers
  98659,
  // Classroom of the Elite
  145545,
  // Classroom of the Elite Season 2
  146066,
  // Classroom of the Elite Season 3
  99263,
  // The Rising of the Shield Hero
  111321,
  // The Rising of the Shield Hero Season 2
  130298,
  // The Eminence in Shadow
  161964,
  // The Eminence in Shadow Season 2
  105310,
  // Fire Force
  114236,
  // Fire Force Season 2
  106625,
  // HAIKYU!! TO THE TOP
  113538,
  // HAIKYU!! TO THE TOP Part 2
  111790,
  // HAIKYU!! LAND VS. AIR
  153658,
  // HAIKYU!! The Dumpster Battle
  153518,
  // Delicious in Dungeon
  177709,
  // SAKAMOTO DAYS
  170942,
  // Blue Box
  120377,
  // Cyberpunk: Edgerunners
  97888,
  // BAKI
  124195,
  // Baki Hanma
  100668,
  // Arifureta: From Commonplace to World's Strongest
  99423,
  // DARLING in the FRANXX
  131518,
  // Dr. STONE New World
  142770,
  // Suzume
  21519,
  // Your Name.
  199,
  // Spirited Away
  164,
  // Princess Mononoke
  813,
  // Dragon Ball Z
  223,
  // Dragon Ball
  21175
  // Dragon Ball Super
];
var OFFICIAL_HINDI_DUBBED_SET = new Set(OFFICIAL_HINDI_DUBBED_IDS);
function isOfficialHindiAnime(anilistId, status) {
  if (status === "NOT_YET_RELEASED") return false;
  const num = Number(anilistId);
  if (!Number.isInteger(num) || num <= 0) return false;
  return OFFICIAL_HINDI_DUBBED_SET.has(num);
}

// server/services/anilistService.ts
var ANILIST_API_URL = process.env.ANILIST_API_URL || "https://graphql.anilist.co";
var MEDIA_FIELDS = `
  id
  idMal
  title {
    romaji
    english
    native
  }
  description(asHtml: false)
  coverImage {
    extraLarge
    large
    medium
    color
  }
  bannerImage
  format
  status
  episodes
  duration
  season
  seasonYear
  startDate {
    year
    month
    day
  }
  endDate {
    year
    month
    day
  }
  averageScore
  popularity
  genres
  studios(isMain: true) {
    nodes {
      name
    }
  }
  nextAiringEpisode {
    airingAt
    timeUntilAiring
    episode
  }
`;
var OFFICIAL_ANILIST_GENRES = /* @__PURE__ */ new Set([
  "Action",
  "Adventure",
  "Comedy",
  "Drama",
  "Ecchi",
  "Fantasy",
  "Horror",
  "Mahou Shoujo",
  "Mecha",
  "Music",
  "Mystery",
  "Psychological",
  "Romance",
  "Sci-Fi",
  "Slice of Life",
  "Sports",
  "Supernatural",
  "Thriller"
]);
function partitionGenresAndTags(inputs) {
  const genreList = [];
  const tagList = [];
  for (const raw of inputs) {
    const val = raw.trim();
    if (!val || val === "ALL") continue;
    const matchedOfficial = Array.from(OFFICIAL_ANILIST_GENRES).find(
      (g) => g.toLowerCase() === val.toLowerCase()
    );
    if (matchedOfficial) {
      genreList.push(matchedOfficial);
    } else {
      tagList.push(val);
    }
  }
  return { genreList, tagList };
}
var AniListService = class {
  static queryCache = /* @__PURE__ */ new Map();
  static CACHE_TTL_MS = 1e3 * 60 * 15;
  // 15 minutes in-memory cache
  /**
   * Execute raw GraphQL query with axios and in-memory TTL caching
   */
  static async query(query, variables = {}) {
    const cacheKey = JSON.stringify({ query: query.trim(), variables });
    const cached = this.queryCache.get(cacheKey);
    if (cached && cached.expiry > Date.now()) {
      return cached.data;
    }
    try {
      const response = await axios2.post(
        ANILIST_API_URL,
        { query, variables },
        {
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "User-Agent": "DevilMotion/2.0 (AnimeStreamingPlatform; +https://devilmotion.com)"
          },
          timeout: 12e3
        }
      );
      const data = response.data?.data;
      if (data) {
        this.queryCache.set(cacheKey, { data, expiry: Date.now() + this.CACHE_TTL_MS });
      }
      return data;
    } catch (error) {
      if (cached?.data) {
        console.warn("AniList API Error: serving stale cache:", error.message);
        return cached.data;
      }
      console.error("AniList API Error:", error.response?.data || error.message);
      throw new Error(`AniList query failed: ${error.message}`);
    }
  }
  /**
   * Fetch Trending Anime
   */
  static async getTrending(page = 1, perPage = 18) {
    const gql = `
      query ($page: Int, $perPage: Int) {
        Page(page: $page, perPage: $perPage) {
          media(type: ANIME, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) {
            ${MEDIA_FIELDS}
          }
        }
      }
    `;
    const data = await this.query(gql, { page, perPage });
    const items = data?.Page?.media || [];
    this.cacheAnimeList(items, { isTrending: true }).catch(() => {
    });
    return items;
  }
  /**
   * Fetch Popular Anime
   */
  static async getPopular(page = 1, perPage = 18) {
    const gql = `
      query ($page: Int, $perPage: Int) {
        Page(page: $page, perPage: $perPage) {
          media(type: ANIME, sort: [POPULARITY_DESC], isAdult: false) {
            ${MEDIA_FIELDS}
          }
        }
      }
    `;
    const data = await this.query(gql, { page, perPage });
    const items = data?.Page?.media || [];
    this.cacheAnimeList(items, { isPopular: true }).catch(() => {
    });
    return items;
  }
  /**
   * Fetch Top-Rated Masterpieces
   */
  static async getTopRated(page = 1, perPage = 18) {
    const gql = `
      query ($page: Int, $perPage: Int) {
        Page(page: $page, perPage: $perPage) {
          media(type: ANIME, sort: [SCORE_DESC], isAdult: false) {
            ${MEDIA_FIELDS}
          }
        }
      }
    `;
    const data = await this.query(gql, { page, perPage });
    const items = data?.Page?.media || [];
    this.cacheAnimeList(items, { isTopRated: true }).catch(() => {
    });
    return items;
  }
  /**
   * Fetch Currently Airing & Recently Updated
   */
  static async getCurrentlyAiring(page = 1, perPage = 18) {
    const gql = `
      query ($page: Int, $perPage: Int) {
        Page(page: $page, perPage: $perPage) {
          media(type: ANIME, status: RELEASING, sort: [UPDATED_AT_DESC], isAdult: false) {
            ${MEDIA_FIELDS}
          }
        }
      }
    `;
    const data = await this.query(gql, { page, perPage });
    const items = data?.Page?.media || [];
    this.cacheAnimeList(items).catch(() => {
    });
    return items;
  }
  /**
   * Fetch Upcoming Releases
   */
  static async getUpcoming(page = 1, perPage = 18) {
    const gql = `
      query ($page: Int, $perPage: Int) {
        Page(page: $page, perPage: $perPage) {
          media(type: ANIME, status: NOT_YET_RELEASED, sort: [POPULARITY_DESC], isAdult: false) {
            ${MEDIA_FIELDS}
          }
        }
      }
    `;
    const data = await this.query(gql, { page, perPage });
    const items = data?.Page?.media || [];
    this.cacheAnimeList(items).catch(() => {
    });
    return items;
  }
  /**
   * Fetch Anime Movies with sorting, pagination, and genre support
   */
  static async getMovies(page = 1, perPage = 24, sort, genre) {
    let sortOption = "POPULARITY_DESC";
    if (sort === "rating") sortOption = "SCORE_DESC";
    else if (sort === "newest") sortOption = "START_DATE_DESC";
    else if (sort === "title") sortOption = "TITLE_ENGLISH_DESC";
    else if (sort === "popular") sortOption = "POPULARITY_DESC";
    const gql = `
      query ($page: Int, $perPage: Int, $sort: [MediaSort], $genre: String) {
        Page(page: $page, perPage: $perPage) {
          pageInfo {
            total
            hasNextPage
          }
          media(type: ANIME, format: MOVIE, sort: $sort, genre: $genre, isAdult: false) {
            ${MEDIA_FIELDS}
          }
        }
      }
    `;
    const data = await this.query(gql, {
      page,
      perPage,
      sort: [sortOption],
      genre: genre && genre !== "ALL" ? genre : void 0
    });
    const items = data?.Page?.media || [];
    const total = data?.Page?.pageInfo?.total || items.length;
    const hasNextPage = Boolean(data?.Page?.pageInfo?.hasNextPage);
    this.cacheAnimeList(items).catch(() => {
    });
    return { items, total, hasNextPage };
  }
  /**
   * Fetch Most Favorite Anime (Community Favorites)
   */
  static async getMostFavorite(page = 1, perPage = 18) {
    const gql = `
      query ($page: Int, $perPage: Int) {
        Page(page: $page, perPage: $perPage) {
          media(type: ANIME, sort: [FAVOURITES_DESC], isAdult: false) {
            ${MEDIA_FIELDS}
          }
        }
      }
    `;
    const data = await this.query(gql, { page, perPage });
    const items = data?.Page?.media || [];
    this.cacheAnimeList(items).catch(() => {
    });
    return items;
  }
  /**
   * Fetch Latest Completed Anime
   */
  static async getLatestCompleted(page = 1, perPage = 18) {
    const gql = `
      query ($page: Int, $perPage: Int) {
        Page(page: $page, perPage: $perPage) {
          media(type: ANIME, status: FINISHED, sort: [END_DATE_DESC, POPULARITY_DESC], isAdult: false) {
            ${MEDIA_FIELDS}
          }
        }
      }
    `;
    const data = await this.query(gql, { page, perPage });
    const items = data?.Page?.media || [];
    this.cacheAnimeList(items).catch(() => {
    });
    return items;
  }
  /**
   * Fetch Recently Added Anime (Newest Entries)
   */
  static async getRecentlyAdded(page = 1, perPage = 18) {
    const gql = `
      query ($page: Int, $perPage: Int) {
        Page(page: $page, perPage: $perPage) {
          media(type: ANIME, sort: [START_DATE_DESC, POPULARITY_DESC], status_in: [RELEASING, FINISHED], isAdult: false) {
            ${MEDIA_FIELDS}
          }
        }
      }
    `;
    const data = await this.query(gql, { page, perPage });
    const items = data?.Page?.media || [];
    this.cacheAnimeList(items).catch(() => {
    });
    return items;
  }
  /**
   * Fetch Anime By Genre or Theme Tag with sorting and pagination
   */
  static async getByGenre(genre, page = 1, perPage = 24, sort) {
    let sortOption = "POPULARITY_DESC";
    if (sort === "rating") sortOption = "SCORE_DESC";
    else if (sort === "newest") sortOption = "START_DATE_DESC";
    else if (sort === "title") sortOption = "TITLE_ENGLISH";
    else if (sort === "trending") sortOption = "TRENDING_DESC";
    else if (sort === "favorites") sortOption = "FAVOURITES_DESC";
    else if (sort === "popular") sortOption = "POPULARITY_DESC";
    const { genreList, tagList } = partitionGenresAndTags([genre]);
    const gql = `
      query ($page: Int, $perPage: Int, $genre_in: [String], $tag_in: [String], $sort: [MediaSort]) {
        Page(page: $page, perPage: $perPage) {
          pageInfo {
            total
            hasNextPage
          }
          media(type: ANIME, genre_in: $genre_in, tag_in: $tag_in, sort: $sort, isAdult: false) {
            ${MEDIA_FIELDS}
          }
        }
      }
    `;
    const data = await this.query(gql, {
      page,
      perPage,
      genre_in: genreList.length > 0 ? genreList : void 0,
      tag_in: tagList.length > 0 ? tagList : void 0,
      sort: [sortOption]
    });
    const items = data?.Page?.media || [];
    const total = data?.Page?.pageInfo?.total || items.length;
    const hasNextPage = Boolean(data?.Page?.pageInfo?.hasNextPage);
    this.cacheAnimeList(items).catch(() => {
    });
    return { items, total, hasNextPage };
  }
  /**
   * Fetch Dubbed Anime (Official Hindi verified collection / English spotlight)
   */
  static async getDubbedCollection(language, page = 1, perPage = 18) {
    if (language === "hindi") {
      const gql2 = `
        query ($ids: [Int], $page: Int, $perPage: Int) {
          Page(page: $page, perPage: $perPage) {
            media(id_in: $ids, type: ANIME, sort: [POPULARITY_DESC], isAdult: false) {
              ${MEDIA_FIELDS}
            }
          }
        }
      `;
      const data2 = await this.query(gql2, { ids: OFFICIAL_HINDI_DUBBED_IDS, page, perPage });
      const items2 = data2?.Page?.media || [];
      this.cacheAnimeList(items2, { isHindiDubbed: true }).catch(() => {
      });
      return items2;
    }
    const gql = `
      query ($page: Int, $perPage: Int) {
        Page(page: $page, perPage: $perPage) {
          media(type: ANIME, sort: [POPULARITY_DESC], isAdult: false) {
            ${MEDIA_FIELDS}
          }
        }
      }
    `;
    const data = await this.query(gql, { page, perPage });
    const items = data?.Page?.media || [];
    this.cacheAnimeList(items, { isEnglishDubbed: true }).catch(() => {
    });
    return items;
  }
  /**
   * Search Anime with complete advanced filters (multi-genre/tag, score, date range, sorting)
   */
  static async search(params) {
    const {
      query,
      genre,
      genres,
      format,
      status,
      countryOfOrigin,
      year,
      startYear,
      endYear,
      minScore,
      season,
      sort,
      page = 1,
      perPage = 24
    } = params;
    let sortOption = void 0;
    if (sort === "trending") sortOption = "TRENDING_DESC";
    else if (sort === "rating") sortOption = "SCORE_DESC";
    else if (sort === "newest") sortOption = "START_DATE_DESC";
    else if (sort === "updated") sortOption = "UPDATED_AT_DESC";
    else if (sort === "favorites") sortOption = "FAVOURITES_DESC";
    else if (sort === "episodes") sortOption = "EPISODES_DESC";
    else if (sort === "recently_added") sortOption = "ID_DESC";
    else if (sort === "title") sortOption = "TITLE_ENGLISH";
    else if (sort === "popularity") sortOption = "POPULARITY_DESC";
    else if (!query?.trim()) sortOption = "POPULARITY_DESC";
    const combinedGenres = [
      ...genres || [],
      ...genre && genre !== "ALL" ? genre.split(",") : []
    ];
    const { genreList, tagList } = partitionGenresAndTags(combinedGenres);
    const gql = `
      query (
        $page: Int,
        $perPage: Int,
        $search: String,
        $genre_in: [String],
        $tag_in: [String],
        $format: MediaFormat,
        $status: MediaStatus,
        $countryOfOrigin: CountryCode,
        $seasonYear: Int,
        $season: MediaSeason,
        $averageScore_greater: Int,
        $startDate_greater: FuzzyDateInt,
        $startDate_lesser: FuzzyDateInt,
        $sort: [MediaSort]
      ) {
        Page(page: $page, perPage: $perPage) {
          pageInfo {
            total
            hasNextPage
          }
          media(
            type: ANIME,
            search: $search,
            genre_in: $genre_in,
            tag_in: $tag_in,
            format: $format,
            status: $status,
            countryOfOrigin: $countryOfOrigin,
            seasonYear: $seasonYear,
            season: $season,
            averageScore_greater: $averageScore_greater,
            startDate_greater: $startDate_greater,
            startDate_lesser: $startDate_lesser,
            sort: $sort,
            isAdult: false
          ) {
            ${MEDIA_FIELDS}
          }
        }
      }
    `;
    const variables = {
      page,
      perPage
    };
    if (sortOption) variables.sort = [sortOption];
    if (query?.trim()) variables.search = query.trim();
    if (genreList.length > 0) variables.genre_in = genreList;
    if (tagList.length > 0) variables.tag_in = tagList;
    if (format && format !== "ALL") variables.format = format;
    if (status && status !== "ALL") variables.status = status;
    if (countryOfOrigin && countryOfOrigin !== "ALL") variables.countryOfOrigin = countryOfOrigin;
    if (year && !isNaN(year)) variables.seasonYear = year;
    if (season && season !== "ALL") variables.season = season;
    if (minScore && !isNaN(minScore) && minScore > 0) {
      variables.averageScore_greater = Math.max(0, Math.min(99, minScore * 10 - 1));
    }
    if (startYear && !isNaN(startYear)) {
      variables.startDate_greater = startYear * 1e4;
    }
    if (endYear && !isNaN(endYear)) {
      variables.startDate_lesser = endYear * 1e4 + 1231;
    }
    const data = await this.query(gql, variables);
    const items = data?.Page?.media || [];
    const total = data?.Page?.pageInfo?.total || items.length;
    const hasNextPage = data?.Page?.pageInfo?.hasNextPage || false;
    this.cacheAnimeList(items).catch(() => {
    });
    return { items, total, hasNextPage };
  }
  /**
   * Fetch Single Anime Full Details
   */
  static async getDetails(id) {
    const gql = `
      query ($id: Int) {
        Media(id: $id, type: ANIME) {
          ${MEDIA_FIELDS}
          relations {
            edges {
              relationType
              node {
                id
                idMal
                title {
                  english
                  romaji
                }
                format
                status
                episodes
                seasonYear
                coverImage {
                  large
                }
                bannerImage
              }
            }
          }
          recommendations(perPage: 8, sort: RATING_DESC) {
            nodes {
              mediaRecommendation {
                id
                idMal
                title {
                  english
                  romaji
                }
                format
                status
                episodes
                seasonYear
                coverImage {
                  large
                }
                bannerImage
                averageScore
              }
            }
          }
        }
      }
    `;
    const data = await this.query(gql, { id });
    const media = data?.Media;
    if (media) {
      try {
        await AnimeAggregationService.ingestAndNormalize(media, { enrichWithJikan: false });
        if (media.idMal) {
          AnimeAggregationService.enrichDbAnimeWithJikan(media.id).catch(() => {
          });
        }
      } catch (ingestErr) {
        console.warn("[AniList] Ingestion to DB notice:", ingestErr.message);
      }
    }
    return media;
  }
  /**
   * Fetch Single Anime Full Details by MyAnimeList ID
   */
  static async getDetailsByMalId(idMal) {
    const gql = `
      query ($idMal: Int) {
        Media(idMal: $idMal, type: ANIME) {
          ${MEDIA_FIELDS}
          relations {
            edges {
              relationType
              node {
                id
                idMal
                title {
                  english
                  romaji
                }
                format
                status
                episodes
                seasonYear
                coverImage {
                  large
                }
                bannerImage
              }
            }
          }
          recommendations(perPage: 8, sort: RATING_DESC) {
            nodes {
              mediaRecommendation {
                id
                idMal
                title {
                  english
                  romaji
                }
                format
                status
                episodes
                seasonYear
                coverImage {
                  large
                }
                bannerImage
                averageScore
              }
            }
          }
        }
      }
    `;
    try {
      const data = await this.query(gql, { idMal });
      const media = data?.Media;
      if (media) {
        try {
          await AnimeAggregationService.ingestAndNormalize(media, { enrichWithJikan: false });
          if (media.idMal) {
            AnimeAggregationService.enrichDbAnimeWithJikan(media.id).catch(() => {
            });
          }
        } catch (ingestErr) {
          console.warn("[AniList] Ingestion to DB notice:", ingestErr.message);
        }
      }
      return media;
    } catch (err) {
      console.warn(`[AniList] getDetailsByMalId failed for MAL ID ${idMal}:`, err.message);
      return null;
    }
  }
  /**
   * Fetch Weekly Airing Schedule (Fetches up to 100 entries across the full week)
   */
  static async getWeeklySchedule(startTimestamp, endTimestamp) {
    const gql = `
      query ($start: Int, $end: Int, $page: Int) {
        Page(page: $page, perPage: 50) {
          pageInfo {
            hasNextPage
          }
          airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
            id
            airingAt
            episode
            timeUntilAiring
            media {
              id
              idMal
              title {
                english
                romaji
                native
              }
              coverImage {
                large
              }
              format
              genres
              description(asHtml: false)
            }
          }
        }
      }
    `;
    try {
      const data1 = await this.query(gql, { start: startTimestamp, end: endTimestamp, page: 1 });
      let schedules = data1?.Page?.airingSchedules || [];
      if (data1?.Page?.pageInfo?.hasNextPage) {
        try {
          const data2 = await this.query(gql, { start: startTimestamp, end: endTimestamp, page: 2 });
          if (data2?.Page?.airingSchedules && data2.Page.airingSchedules.length > 0) {
            schedules = schedules.concat(data2.Page.airingSchedules);
          }
        } catch {
        }
      }
      return schedules;
    } catch (err) {
      console.warn("[AniList] getWeeklySchedule failed:", err.message);
      return [];
    }
  }
  /**
   * Upsert Anime into local SQLite Database Cache
   */
  static async cacheAnimeList(items, extraFlags = {}) {
    for (const item of items) {
      if (!item.id) continue;
      try {
        await AnimeAggregationService.ingestAndNormalize(item, { flags: extraFlags, enrichWithJikan: false });
      } catch {
      }
    }
  }
};

// server/services/kitsuService.ts
import axios3 from "axios";
var KITSU_API_BASE = "https://kitsu.io/api/edge";
var KitsuService = class {
  static memoryCache = /* @__PURE__ */ new Map();
  static CACHE_TTL_MS = 1e3 * 60 * 60 * 24;
  // 24 hours
  /**
   * Search for anime on Kitsu to get its Kitsu ID
   */
  static async searchAnime(query) {
    const cleanQuery = query.trim().toLowerCase();
    const cacheKey = `kitsu:search:${cleanQuery}`;
    const cached = this.memoryCache.get(cacheKey);
    if (cached && cached.expiry > Date.now()) {
      return cached.data;
    }
    try {
      const response = await axios3.get(`${KITSU_API_BASE}/anime`, {
        params: {
          "filter[text]": query,
          "page[limit]": 1
        },
        timeout: 8e3,
        headers: {
          Accept: "application/vnd.api+json",
          "Content-Type": "application/vnd.api+json"
        }
      });
      const firstItem = response.data?.data?.[0];
      const id = firstItem ? String(firstItem.id) : null;
      if (id) {
        this.memoryCache.set(cacheKey, { data: id, expiry: Date.now() + this.CACHE_TTL_MS });
      }
      return id;
    } catch (err) {
      console.warn(`[Kitsu] Search failed for "${query}":`, err.message);
      return null;
    }
  }
  /**
   * Fetch episode titles, air dates, and synopsis from Kitsu (paginated with max page limit of 20)
   */
  static async getEpisodes(kitsuId, limit = 100) {
    const cacheKey = `kitsu:episodes:${kitsuId}:${limit}`;
    const cached = this.memoryCache.get(cacheKey);
    if (cached && cached.expiry > Date.now()) {
      return cached.data;
    }
    try {
      const allEpisodes = [];
      const pageSize = 20;
      const pagesToFetch = Math.ceil(Math.min(limit, 100) / pageSize);
      for (let p = 0; p < pagesToFetch; p++) {
        const response = await axios3.get(`${KITSU_API_BASE}/anime/${kitsuId}/episodes`, {
          params: {
            "page[limit]": pageSize,
            "page[offset]": p * pageSize,
            sort: "number"
          },
          timeout: 8e3,
          headers: {
            Accept: "application/vnd.api+json",
            "Content-Type": "application/vnd.api+json"
          }
        });
        const items = response.data?.data || [];
        if (items.length === 0) break;
        for (const item of items) {
          const attrs = item.attributes || {};
          allEpisodes.push({
            number: attrs.number,
            title: attrs.canonicalTitle || attrs.titles?.en || attrs.titles?.en_us || attrs.titles?.en_jp || null,
            japaneseTitle: attrs.titles?.ja_jp || null,
            airDate: attrs.airdate || null,
            synopsis: attrs.synopsis || null
          });
        }
        if (items.length < pageSize) break;
      }
      if (allEpisodes.length > 0) {
        this.memoryCache.set(cacheKey, { data: allEpisodes, expiry: Date.now() + this.CACHE_TTL_MS });
      }
      return allEpisodes;
    } catch (err) {
      console.warn(`[Kitsu] Failed to fetch episodes for Kitsu ID ${kitsuId}:`, err.message);
      return [];
    }
  }
};

// server/services/malService.ts
import axios4 from "axios";
var MAL_API_BASE = "https://api.myanimelist.net/v2";
var MAL_CLIENT_ID = process.env.MAL_CLIENT_ID || "";
var MalService = class {
  static memoryCache = /* @__PURE__ */ new Map();
  static CACHE_TTL_MS = 1e3 * 60 * 60 * 12;
  // 12 hours
  /**
   * Check if official MAL API is configured with Client ID
   */
  static isConfigured() {
    return Boolean(MAL_CLIENT_ID && MAL_CLIENT_ID.trim().length > 0);
  }
  /**
   * Fetch anime details directly from MyAnimeList v2 API
   */
  static async getAnimeDetails(malId) {
    if (!this.isConfigured() || !malId) {
      return null;
    }
    const cacheKey = `mal:details:${malId}`;
    const cached = this.memoryCache.get(cacheKey);
    if (cached && cached.expiry > Date.now()) {
      return cached.data;
    }
    try {
      const response = await axios4.get(`${MAL_API_BASE}/anime/${malId}`, {
        headers: {
          "X-MAL-CLIENT-ID": MAL_CLIENT_ID
        },
        params: {
          fields: "id,title,main_picture,alternative_titles,start_date,end_date,synopsis,mean,rank,popularity,num_list_users,num_scoring_users,nsfw,genres,media_type,status,num_episodes,start_season,broadcast,source,average_episode_duration,rating,studios"
        },
        timeout: 5e3
      });
      if (response.data) {
        this.memoryCache.set(cacheKey, { data: response.data, expiry: Date.now() + this.CACHE_TTL_MS });
      }
      return response.data;
    } catch (error) {
      console.warn(`[MAL API] Failed to fetch MAL anime ID ${malId}:`, error.response?.data || error.message);
      return null;
    }
  }
  /**
   * Get official episode count from MyAnimeList
   */
  static async getOfficialEpisodeCount(malId) {
    const details = await this.getAnimeDetails(malId);
    if (details && typeof details.num_episodes === "number" && details.num_episodes > 0) {
      return details.num_episodes;
    }
    return null;
  }
  /**
   * Search MyAnimeList v2
   */
  static async searchAnime(query, limit = 10) {
    if (!this.isConfigured() || !query) {
      return [];
    }
    const cacheKey = `mal:search:${query}:${limit}`;
    const cached = this.memoryCache.get(cacheKey);
    if (cached && cached.expiry > Date.now()) {
      return cached.data;
    }
    try {
      const response = await axios4.get(`${MAL_API_BASE}/anime`, {
        headers: {
          "X-MAL-CLIENT-ID": MAL_CLIENT_ID
        },
        params: {
          q: query,
          limit,
          fields: "id,title,main_picture,synopsis,mean,media_type,num_episodes"
        },
        timeout: 5e3
      });
      const items = response.data?.data?.map((d) => d.node) || [];
      if (items.length > 0) {
        this.memoryCache.set(cacheKey, { data: items, expiry: Date.now() + this.CACHE_TTL_MS });
      }
      return items;
    } catch (error) {
      console.warn(`[MAL API] Search failed for "${query}":`, error.response?.data || error.message);
      return [];
    }
  }
};

// server/services/episodeMetadataService.ts
var EpisodeMetadataService = class {
  /**
   * Resolve episodes for an anime: checks local DB, enriches with MAL/Jikan/Kitsu if needed
   */
  static async getEpisodesForAnime(anime, options = {}) {
    const { forceSync = false, maxCount = 2e3 } = options;
    let dbEpisodes = [];
    try {
      dbEpisodes = await prisma.episode.findMany({
        where: { animeId: anime.id },
        orderBy: { episodeNumber: "asc" },
        include: { episodeStreams: true }
      });
    } catch (err) {
      console.warn("[EpisodeMetadataService] DB read notice:", err.message);
      dbEpisodes = [];
    }
    const hasRealTitlesInDb = dbEpisodes.some(
      (ep) => ep.episodeTitle && !ep.episodeTitle.toLowerCase().match(/^episode\s+\d+$/i) && (ep.metadataSource === "JIKAN" || ep.metadataSource === "KITSU" || ep.metadataSource === "MAL")
    );
    if (dbEpisodes.length > 0 && hasRealTitlesInDb && !forceSync) {
      return this.formatDbEpisodes(dbEpisodes, anime);
    }
    let officialMalCount = null;
    if (anime.malId && MalService.isConfigured()) {
      try {
        officialMalCount = await MalService.getOfficialEpisodeCount(anime.malId);
      } catch {
      }
    }
    const totalCount = officialMalCount || (typeof anime.totalEpisodes === "number" && anime.totalEpisodes > 0 ? anime.totalEpisodes : null) || (dbEpisodes.length > 0 ? dbEpisodes.length : null) || (anime.format === "MOVIE" ? 1 : 12);
    if (dbEpisodes.length >= totalCount && hasRealTitlesInDb && !forceSync) {
      return this.formatDbEpisodes(dbEpisodes, anime);
    }
    const enrichmentData = await this.fetchExternalEpisodes(anime, totalCount);
    if (enrichmentData.length > 0) {
      try {
        const upserted = await this.persistEpisodes(anime.id, enrichmentData, anime);
        if (upserted && upserted.length > 0) {
          return this.formatDbEpisodes(upserted, anime);
        }
      } catch (err) {
        console.warn("[EpisodeMetadataService] DB persist notice:", err.message);
      }
      return enrichmentData.map((e) => ({
        id: `${anime.id}-ep-${e.episodeNumber}`,
        number: e.episodeNumber,
        title: e.title || `Episode ${e.episodeNumber}`,
        japaneseTitle: e.japaneseTitle || null,
        hasRealTitle: Boolean(e.title && !e.title.toLowerCase().match(/^episode\s+\d+$/i)),
        isGenericTitle: !e.title || Boolean(e.title.toLowerCase().match(/^episode\s+\d+$/i)),
        thumbnail: anime.bannerImage || anime.coverImage || "/logo_cropped.png",
        duration: anime.duration ? `${anime.duration}m` : "24m",
        airDate: e.airDate ? new Date(e.airDate).toLocaleDateString() : "Broadcasting",
        filler: e.filler,
        recap: e.recap,
        metadataSource: e.source,
        subAvailable: true,
        dubAvailable: true
      }));
    }
    if (dbEpisodes.length > 0) {
      return this.formatDbEpisodes(dbEpisodes, anime);
    }
    return this.generateFallbackEpisodes(anime, totalCount, maxCount);
  }
  /**
   * Fetch episode titles and air dates from Jikan (primary) with Kitsu fallback
   */
  static async fetchExternalEpisodes(anime, targetCount) {
    const results = [];
    if (anime.malId) {
      try {
        const jikanEpisodes = await JikanService.getAnimeEpisodes(anime.malId, 1);
        if (Array.isArray(jikanEpisodes) && jikanEpisodes.length > 0) {
          for (const ep of jikanEpisodes) {
            results.push({
              episodeNumber: ep.mal_id,
              title: ep.title && !ep.title.toLowerCase().match(/^episode\s+\d+$/i) ? ep.title : null,
              japaneseTitle: ep.title_japanese || null,
              airDate: ep.aired ? new Date(ep.aired) : null,
              filler: Boolean(ep.filler),
              recap: Boolean(ep.recap),
              source: "JIKAN"
            });
          }
          if (results.some((r) => r.title !== null)) {
            return results;
          }
        }
      } catch (err) {
        console.warn(`[EpisodeService] Jikan episodes fetch failed for MAL ID ${anime.malId}:`, err.message);
      }
    }
    try {
      const searchTitle = anime.titleEnglish || anime.titleRomaji;
      const kitsuId = await KitsuService.searchAnime(searchTitle);
      if (kitsuId) {
        const kitsuEpisodes = await KitsuService.getEpisodes(kitsuId, Math.min(targetCount, 100));
        if (Array.isArray(kitsuEpisodes) && kitsuEpisodes.length > 0) {
          for (const ep of kitsuEpisodes) {
            results.push({
              episodeNumber: ep.number,
              title: ep.title && !ep.title.toLowerCase().match(/^episode\s+\d+$/i) ? ep.title : null,
              japaneseTitle: ep.japaneseTitle || null,
              airDate: ep.airDate ? new Date(ep.airDate) : null,
              filler: false,
              recap: false,
              source: "KITSU"
            });
          }
          return results;
        }
      }
    } catch (kitsuErr) {
      console.warn(`[EpisodeService] Kitsu fallback failed for ${anime.titleEnglish}:`, kitsuErr.message);
    }
    return results;
  }
  /**
   * Persist enriched episodes to SQLite
   */
  static async persistEpisodes(animeId, episodes, anime) {
    const defaultThumbnail = anime.bannerImage || anime.coverImage || null;
    for (const ep of episodes) {
      let finalTitle = ep.title;
      if (!finalTitle && anime.format === "MOVIE") {
        finalTitle = `${anime.titleEnglish || "Movie"} (Feature Film)`;
      }
      await prisma.episode.upsert({
        where: {
          animeId_episodeNumber: {
            animeId,
            episodeNumber: ep.episodeNumber
          }
        },
        update: {
          episodeTitle: finalTitle,
          japaneseTitle: ep.japaneseTitle,
          airedAt: ep.airDate,
          filler: ep.filler,
          recap: ep.recap,
          metadataSource: ep.source,
          metadataStatus: finalTitle ? "AVAILABLE" : "PENDING",
          thumbnail: defaultThumbnail,
          thumbnailUrl: defaultThumbnail
        },
        create: {
          animeId,
          episodeNumber: ep.episodeNumber,
          episodeTitle: finalTitle,
          japaneseTitle: ep.japaneseTitle,
          airedAt: ep.airDate,
          filler: ep.filler,
          recap: ep.recap,
          metadataSource: ep.source,
          metadataStatus: finalTitle ? "AVAILABLE" : "PENDING",
          thumbnail: defaultThumbnail,
          thumbnailUrl: defaultThumbnail
        }
      });
    }
    return prisma.episode.findMany({
      where: { animeId },
      orderBy: { episodeNumber: "asc" }
    });
  }
  /**
   * Format DB records into clean API output
   */
  static formatDbEpisodes(dbEpisodes, anime) {
    const fallbackThumb = anime.bannerImage || anime.coverImage || "/logo_cropped.png";
    return dbEpisodes.map((ep) => {
      const isGeneric = !ep.episodeTitle || Boolean(ep.episodeTitle.toLowerCase().match(/^episode\s+\d+$/i));
      const hasRealTitle = !isGeneric;
      const displayTitle = ep.episodeTitle || `Episode ${ep.episodeNumber}`;
      let airDateFormatted = "TBA";
      if (ep.airedAt) {
        airDateFormatted = new Date(ep.airedAt).toLocaleDateString("en-US", {
          year: "numeric",
          month: "short",
          day: "numeric"
        });
      } else if (ep.releaseDate && ep.releaseDate !== "HD Available") {
        airDateFormatted = ep.releaseDate;
      }
      return {
        id: ep.id,
        number: ep.episodeNumber,
        title: displayTitle,
        japaneseTitle: ep.japaneseTitle || null,
        hasRealTitle,
        isGenericTitle: isGeneric,
        thumbnail: ep.thumbnail || ep.thumbnailUrl || fallbackThumb,
        duration: `${anime.duration || 24}m`,
        airDate: airDateFormatted,
        filler: Boolean(ep.filler),
        recap: Boolean(ep.recap),
        metadataSource: ep.metadataSource || "ANILIST",
        subAvailable: true,
        dubAvailable: true
      };
    });
  }
  /**
   * Generate honest, clearly tagged fallback episodes
   */
  static generateFallbackEpisodes(anime, count, maxCount) {
    const fallbackThumb = anime.bannerImage || anime.coverImage || "/logo_cropped.png";
    const totalToGenerate = Math.max(count, 1);
    const episodes = [];
    const isMovie = anime.format === "MOVIE";
    for (let ep = 1; ep <= totalToGenerate; ep++) {
      const title = isMovie ? `${anime.titleEnglish || "Movie"} (Feature Film)` : `Episode ${ep}`;
      episodes.push({
        id: `ep-${anime.id}-${ep}`,
        number: ep,
        title,
        japaneseTitle: null,
        hasRealTitle: isMovie,
        isGenericTitle: !isMovie,
        thumbnail: fallbackThumb,
        duration: isMovie ? `${anime.duration || 110}m` : `${anime.duration || 24}m`,
        airDate: "TBA",
        filler: false,
        recap: false,
        metadataSource: "PLACEHOLDER",
        subAvailable: true,
        dubAvailable: true
      });
    }
    return episodes;
  }
};

// server/services/castService.ts
import axios5 from "axios";
var TVMAZE_API_BASE = "https://api.tvmaze.com";
var JIKAN_BASE_URL2 = process.env.JIKAN_BASE_URL || "https://api.jikan.moe/v4";
function formatCharacterRole(role) {
  const upper = String(role || "SUPPORTING").toUpperCase();
  if (upper === "MAIN") return "Main";
  if (upper === "BACKGROUND") return "Background";
  return "Supporting";
}
function cleanText(raw) {
  if (!raw) return null;
  const cleaned = raw.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/~!([\s\S]*?)!~/g, "[Spoiler: $1]").replace(/\n{3,}/g, "\n\n").trim();
  return cleaned || null;
}
function formatFuzzyDate(d) {
  if (!d || !d.year && !d.month && !d.day) return null;
  const parts = [];
  if (d.month) {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    parts.push(months[Math.max(0, Math.min(11, d.month - 1))]);
  }
  if (d.day) parts.push(String(d.day));
  if (d.year) parts.push(String(d.year));
  return parts.join(" ") || null;
}
function normalizeToken(val) {
  return String(val || "").toLowerCase().replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim();
}
function namesLikelyMatch(a, b) {
  const na = normalizeToken(a);
  const nb = normalizeToken(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const ta = na.split(" ").filter((t) => t.length > 1);
  const tb = nb.split(" ").filter((t) => t.length > 1);
  if (ta.length === 0 || tb.length === 0) return false;
  const overlap = ta.filter((t) => tb.includes(t));
  if (overlap.length >= Math.min(ta.length, tb.length) && overlap.length >= 1) {
    if (ta.length === 1 || tb.length === 1) {
      return na.includes(nb) || nb.includes(na);
    }
    return overlap.length >= 2 || ta.length === 1 && tb.length === 1;
  }
  return false;
}
function mapCountryToLanguage(country) {
  const code = String(country?.code || "").toUpperCase();
  const name = String(country?.name || "").toLowerCase();
  if (code === "JP" || name.includes("japan")) return "Japanese";
  if (code === "US" || code === "GB" || code === "CA" || code === "AU" || name.includes("united states") || name.includes("united kingdom")) {
    return "English";
  }
  if (code === "KR" || name.includes("korea")) return "Korean";
  if (code === "CN" || code === "TW" || name.includes("china") || name.includes("taiwan")) return "Chinese";
  if (code === "FR" || name.includes("france")) return "French";
  if (code === "DE" || name.includes("germany")) return "German";
  if (code === "ES" || code === "MX" || name.includes("spain") || name.includes("mexico")) return "Spanish";
  if (code === "IT" || name.includes("italy")) return "Italian";
  if (code === "BR" || code === "PT" || name.includes("brazil") || name.includes("portugal")) return "Portuguese";
  return "Voice Cast";
}
function sortVoiceActors(vas) {
  const rank = (lang) => {
    const l = lang.toLowerCase();
    if (l === "japanese") return 0;
    if (l === "english") return 1;
    if (l === "korean") return 2;
    if (l === "chinese") return 3;
    return 4;
  };
  return [...vas].sort((a, b) => {
    const r = rank(a.language) - rank(b.language);
    if (r !== 0) return r;
    return a.language.localeCompare(b.language);
  });
}
function parseAniListCharacterRelationships(descriptionRaw) {
  if (!descriptionRaw) return [];
  const results = [];
  const seen = /* @__PURE__ */ new Set();
  const linkRegex = /\[([^\]]+)\]\(https?:\/\/anilist\.co\/character\/(\d+)[^)]*\)(?:\s*\(([^)]+)\))?/gi;
  let match;
  while ((match = linkRegex.exec(descriptionRaw)) !== null) {
    const name = match[1].trim();
    const charId = match[2].trim();
    const paren = match[3] ? match[3].trim() : "";
    if (!seen.has(charId)) {
      seen.add(charId);
      results.push({
        characterId: charId,
        name,
        relationNote: paren || "Referenced Character"
      });
    }
  }
  return results.slice(0, 12);
}
var CastService = class {
  static cache = /* @__PURE__ */ new Map();
  static inFlight = /* @__PURE__ */ new Map();
  static CAST_TTL_MS = 1e3 * 60 * 30;
  // 30 minutes
  static PROFILE_TTL_MS = 1e3 * 60 * 60 * 6;
  // 6 hours
  static async withCache(key, ttlMs, loader) {
    const cached = this.cache.get(key);
    if (cached && cached.expiry > Date.now()) {
      return cached.data;
    }
    if (this.inFlight.has(key)) {
      return this.inFlight.get(key);
    }
    const p = (async () => {
      try {
        const res = await loader();
        this.cache.set(key, { data: res, expiry: Date.now() + ttlMs });
        return res;
      } finally {
        this.inFlight.delete(key);
      }
    })();
    this.inFlight.set(key, p);
    return p;
  }
  /**
   * Resolve numeric AniList ID (and optional MAL ID / metadata) from any DevilMotion anime identifier
   */
  static async resolveAnimeIdentity(rawIdentifier) {
    const cleanId = String(rawIdentifier || "").replace(/^(mal|anilist)-/i, "").trim();
    if (!cleanId) return null;
    const isExplicitMal = String(rawIdentifier).toLowerCase().startsWith("mal-");
    const numericId = parseInt(cleanId, 10);
    const isNumeric = !isNaN(numericId) && String(numericId) === cleanId;
    return this.withCache(`identity:${rawIdentifier}`, this.PROFILE_TTL_MS, async () => {
      try {
        let dbRecord = null;
        if (isNumeric) {
          dbRecord = await prisma.anime.findFirst({
            where: isExplicitMal ? { malId: numericId } : { OR: [{ anilistId: numericId }, { malId: numericId }] },
            select: {
              id: true,
              anilistId: true,
              malId: true,
              titleEnglish: true,
              titleRomaji: true,
              releaseYear: true,
              format: true,
              totalEpisodes: true
            }
          });
        } else {
          dbRecord = await prisma.anime.findUnique({
            where: { id: cleanId },
            select: {
              id: true,
              anilistId: true,
              malId: true,
              titleEnglish: true,
              titleRomaji: true,
              releaseYear: true,
              format: true,
              totalEpisodes: true
            }
          });
        }
        if (dbRecord?.anilistId) {
          return {
            anilistId: dbRecord.anilistId,
            malId: dbRecord.malId || null,
            dbAnimeId: dbRecord.id,
            titleEnglish: dbRecord.titleEnglish,
            titleRomaji: dbRecord.titleRomaji,
            year: dbRecord.releaseYear || null,
            format: dbRecord.format || "TV",
            totalEpisodes: dbRecord.totalEpisodes || null
          };
        }
      } catch {
      }
      if (isNumeric) {
        if (!isExplicitMal) {
          return {
            anilistId: numericId,
            malId: null,
            dbAnimeId: null,
            titleEnglish: "",
            titleRomaji: "",
            year: null,
            format: "TV",
            totalEpisodes: null
          };
        }
        const byMal = await AniListService.getDetailsByMalId(numericId);
        if (byMal?.id) {
          return {
            anilistId: byMal.id,
            malId: byMal.idMal || numericId,
            dbAnimeId: null,
            titleEnglish: byMal.title?.english || byMal.title?.romaji || "",
            titleRomaji: byMal.title?.romaji || "",
            year: byMal.seasonYear || byMal.startDate?.year || null,
            format: byMal.format || "TV",
            totalEpisodes: byMal.episodes || null
          };
        }
      }
      const cleanTitle = cleanId.replace(/-/g, " ").trim();
      if (cleanTitle) {
        try {
          const searchRes = await AniListService.search({ query: cleanTitle, perPage: 1 });
          const first = searchRes.items?.[0];
          if (first?.id) {
            return {
              anilistId: first.id,
              malId: first.idMal || null,
              dbAnimeId: null,
              titleEnglish: first.title?.english || first.title?.romaji || "",
              titleRomaji: first.title?.romaji || "",
              year: first.seasonYear || first.startDate?.year || null,
              format: first.format || "TV",
              totalEpisodes: first.episodes || null
            };
          }
        } catch {
        }
      }
      return null;
    });
  }
  /**
   * Fetch paginated Anime Characters & Multi-Language Voice Actors directly from AniList (with Jikan fallback)
   */
  static async getAnimeCast(identifier, page = 1, perPage = 24) {
    const identity = await this.resolveAnimeIdentity(identifier);
    if (!identity || !identity.anilistId) {
      return {
        animeId: identifier,
        anilistId: null,
        characters: [],
        pageInfo: { total: 0, currentPage: page, lastPage: 1, hasNextPage: false, perPage },
        availableLanguages: []
      };
    }
    const anilistId = identity.anilistId;
    const cacheKey = `cast:${anilistId}:p${page}:n${perPage}`;
    return this.withCache(cacheKey, this.CAST_TTL_MS, async () => {
      const gql = `
        query ($id: Int, $page: Int, $perPage: Int) {
          Media(id: $id, type: ANIME) {
            id
            idMal
            characters(page: $page, perPage: $perPage, sort: [ROLE, FAVOURITES_DESC, ID]) {
              pageInfo {
                total
                currentPage
                lastPage
                hasNextPage
                perPage
              }
              edges {
                role
                node {
                  id
                  name {
                    full
                    native
                    alternative
                  }
                  image {
                    large
                    medium
                  }
                  description(asHtml: false)
                  gender
                  age
                  favourites
                }
                voiceActorRoles(sort: [LANGUAGE, RELEVANCE]) {
                  roleNotes
                  dubGroup
                  voiceActor {
                    id
                    name {
                      full
                      native
                    }
                    languageV2
                    image {
                      large
                      medium
                    }
                    primaryOccupations
                  }
                }
              }
            }
          }
        }
      `;
      let edges = [];
      let pageInfo = { total: 0, currentPage: page, lastPage: 1, hasNextPage: false, perPage };
      let malId = identity.malId;
      try {
        const data = await AniListService.query(gql, { id: anilistId, page, perPage });
        const media = data?.Media;
        if (media?.idMal && !malId) malId = media.idMal;
        edges = media?.characters?.edges || [];
        if (media?.characters?.pageInfo) {
          pageInfo = {
            total: media.characters.pageInfo.total || edges.length,
            currentPage: media.characters.pageInfo.currentPage || page,
            lastPage: media.characters.pageInfo.lastPage || 1,
            hasNextPage: Boolean(media.characters.pageInfo.hasNextPage),
            perPage: media.characters.pageInfo.perPage || perPage
          };
        }
      } catch (err) {
        console.warn(`[CastService] AniList cast query failed for ${anilistId}:`, err.message);
      }
      const languageSet = /* @__PURE__ */ new Set();
      const normalized = [];
      for (const edge of edges) {
        const node = edge?.node;
        if (!node?.name?.full) continue;
        const seenVa = /* @__PURE__ */ new Set();
        const vas = [];
        for (const roleItem of edge.voiceActorRoles || []) {
          const va = roleItem?.voiceActor;
          if (!va?.name?.full) continue;
          const lang = va.languageV2 || "Japanese";
          const dedupeKey = `${va.id}:${lang}`;
          if (seenVa.has(dedupeKey)) continue;
          seenVa.add(dedupeKey);
          languageSet.add(lang);
          vas.push({
            id: String(va.id),
            anilistId: va.id,
            name: va.name.full.trim(),
            nativeName: va.name.native || null,
            language: lang,
            image: va.image?.large || va.image?.medium || null,
            roleNotes: roleItem.roleNotes || null,
            dubGroup: roleItem.dubGroup || null
          });
        }
        const sortedVas = sortVoiceActors(vas);
        const primaryVa = sortedVas.find((v) => v.language === "Japanese") || sortedVas[0] || {
          id: "",
          anilistId: null,
          name: "",
          language: "Japanese",
          image: null
        };
        normalized.push({
          id: String(node.id),
          anilistId: node.id,
          name: node.name.full.trim(),
          nativeName: node.name.native || null,
          alternativeNames: Array.isArray(node.name.alternative) ? node.name.alternative.filter(Boolean) : [],
          role: formatCharacterRole(edge.role),
          image: node.image?.large || node.image?.medium || null,
          description: cleanText(node.description),
          gender: node.gender || null,
          age: node.age || null,
          favourites: typeof node.favourites === "number" ? node.favourites : 0,
          voiceActor: primaryVa,
          voiceActors: sortedVas
        });
      }
      if (normalized.length === 0 && page === 1 && malId) {
        try {
          const jikanChars = await JikanService.getAnimeCharacters(malId);
          for (const item of jikanChars.slice(0, perPage)) {
            const c = item.character;
            if (!c?.name) continue;
            const vas = [];
            for (const vaEntry of item.voice_actors || []) {
              const p = vaEntry.person;
              if (!p?.name) continue;
              const lang = vaEntry.language || "Japanese";
              languageSet.add(lang);
              vas.push({
                id: p.mal_id ? `mal:${p.mal_id}` : "",
                anilistId: null,
                malId: p.mal_id || null,
                name: p.name,
                language: lang,
                image: p.images?.jpg?.image_url || null
              });
            }
            const sortedVas = sortVoiceActors(vas);
            const primaryVa = sortedVas.find((v) => v.language === "Japanese") || sortedVas[0] || {
              id: "",
              anilistId: null,
              name: "",
              language: "Japanese",
              image: null
            };
            normalized.push({
              id: c.mal_id ? `mal:${c.mal_id}` : c.name,
              anilistId: null,
              malId: c.mal_id || null,
              name: c.name,
              alternativeNames: [],
              role: formatCharacterRole(item.role),
              image: c.images?.jpg?.image_url || c.images?.webp?.image_url || null,
              description: null,
              voiceActor: primaryVa,
              voiceActors: sortedVas
            });
          }
          pageInfo = {
            total: jikanChars.length,
            currentPage: 1,
            lastPage: 1,
            hasNextPage: false,
            perPage
          };
        } catch {
        }
      }
      return {
        animeId: String(anilistId),
        anilistId,
        characters: normalized,
        pageInfo,
        availableLanguages: Array.from(languageSet).sort((a, b) => {
          if (a === "Japanese") return -1;
          if (b === "Japanese") return 1;
          if (a === "English") return -1;
          if (b === "English") return 1;
          return a.localeCompare(b);
        })
      };
    });
  }
  /**
   * Fetch verified episode-specific voice cast & episode details (never fabricates or fakes general cast as episode cast)
   */
  static async getEpisodeCast(identifier, episodeNumber) {
    const safeEp = Math.max(1, episodeNumber || 1);
    const cacheKey = `epcast:${identifier}:ep${safeEp}`;
    return this.withCache(cacheKey, this.CAST_TTL_MS, async () => {
      const identity = await this.resolveAnimeIdentity(identifier);
      let titleEng = identity?.titleEnglish || "";
      let titleRom = identity?.titleRomaji || "";
      let releaseYear = identity?.year || null;
      let startMonth = null;
      let dbEpInfo = null;
      if (identity?.anilistId && (!titleEng || !releaseYear)) {
        try {
          const media = await AniListService.getDetails(identity.anilistId);
          if (media) {
            titleEng = media.title?.english || media.title?.romaji || titleEng;
            titleRom = media.title?.romaji || titleRom;
            releaseYear = media.seasonYear || media.startDate?.year || releaseYear;
            startMonth = media.startDate?.month || null;
          }
        } catch {
        }
      }
      if (identity?.dbAnimeId) {
        try {
          dbEpInfo = await prisma.episode.findUnique({
            where: {
              animeId_episodeNumber: {
                animeId: identity.dbAnimeId,
                episodeNumber: safeEp
              }
            }
          });
        } catch {
        }
      }
      const emptyEpisodeInfo = {
        number: safeEp,
        title: dbEpInfo?.episodeTitle && !/^episode\s+\d+$/i.test(dbEpInfo.episodeTitle) ? dbEpInfo.episodeTitle : null,
        japaneseTitle: dbEpInfo?.japaneseTitle || null,
        airDate: dbEpInfo?.airedAt ? new Date(dbEpInfo.airedAt).toISOString().split("T")[0] : dbEpInfo?.releaseDate || null,
        synopsis: null,
        runtime: null
      };
      if (!titleEng && !titleRom) {
        return {
          animeId: identifier,
          episodeNumber: safeEp,
          episodeCastAvailable: false,
          source: null,
          episodeInfo: emptyEpisodeInfo,
          episodeCast: []
        };
      }
      const castPromise = this.getAnimeCast(identifier, 1, 30).catch(() => ({ characters: [] }));
      let matchedShow = null;
      let matchedEp = null;
      let rawGuestCast = [];
      try {
        const searchQueries = Array.from(new Set([titleEng, titleRom].filter(Boolean)));
        for (const q of searchQueries) {
          const sRes = await axios5.get(`${TVMAZE_API_BASE}/search/shows`, {
            params: { q },
            timeout: 3200
          });
          const candidates = Array.isArray(sRes.data) ? sRes.data : [];
          const animMatch = candidates.find((entry) => {
            const s = entry?.show;
            if (!s || s.type !== "Animation") return false;
            const isJapaneseOrigin = s.language === "Japanese" || s.network?.country?.code === "JP" || s.webChannel?.country?.code === "JP" || Array.isArray(s.genres) && s.genres.includes("Anime");
            if (!isJapaneseOrigin) return false;
            const normShow = normalizeToken(s.name);
            const normQ = normalizeToken(q);
            return normShow === normQ || normShow.includes(normQ) || normQ.includes(normShow);
          });
          if (animMatch?.show) {
            matchedShow = animMatch.show;
            break;
          }
        }
        if (matchedShow?.id) {
          const epsRes = await axios5.get(`${TVMAZE_API_BASE}/shows/${matchedShow.id}/episodes`, {
            timeout: 3200
          });
          const tvEpisodes = Array.isArray(epsRes.data) ? epsRes.data : [];
          if (tvEpisodes.length > 0) {
            const showPremieredYear = matchedShow.premiered ? parseInt(String(matchedShow.premiered).slice(0, 4), 10) : null;
            if (emptyEpisodeInfo.title) {
              const targetTitle = normalizeToken(emptyEpisodeInfo.title);
              matchedEp = tvEpisodes.find((ep) => {
                const nt = normalizeToken(ep.name);
                return nt && targetTitle && (nt === targetTitle || nt.includes(targetTitle) || targetTitle.includes(nt));
              });
            }
            if (!matchedEp && releaseYear && showPremieredYear && Math.abs(releaseYear - showPremieredYear) <= 1) {
              const s1Eps = tvEpisodes.filter((ep) => ep.season === 1 && typeof ep.number === "number");
              matchedEp = s1Eps.find((ep) => ep.number === safeEp) || tvEpisodes[safeEp - 1];
            }
            if (!matchedEp && releaseYear && tvEpisodes.some((ep) => ep.season > 1)) {
              const seasonsMap = /* @__PURE__ */ new Map();
              for (const ep of tvEpisodes) {
                if (typeof ep.season !== "number") continue;
                if (!seasonsMap.has(ep.season)) seasonsMap.set(ep.season, []);
                seasonsMap.get(ep.season).push(ep);
              }
              for (const [, eps] of seasonsMap.entries()) {
                const firstWithDate = eps.find((e) => e.airdate);
                if (!firstWithDate) continue;
                const epYear = parseInt(String(firstWithDate.airdate).slice(0, 4), 10);
                const epMonth = parseInt(String(firstWithDate.airdate).slice(5, 7), 10);
                const yearMatch = epYear === releaseYear;
                const monthMatch = !startMonth || Math.abs(epMonth - startMonth) <= 2;
                if (yearMatch && monthMatch) {
                  matchedEp = eps.find((e) => e.number === safeEp) || eps[safeEp - 1];
                  if (matchedEp) break;
                }
              }
            }
            if (matchedEp?.id) {
              const gcRes = await axios5.get(`${TVMAZE_API_BASE}/episodes/${matchedEp.id}/guestcast`, {
                timeout: 3200
              });
              if (Array.isArray(gcRes.data)) {
                rawGuestCast = gcRes.data.filter(
                  (g) => g?.voice !== false && g?.character?.name && g?.person?.name
                );
              }
            }
          }
        }
      } catch (err) {
        console.warn(`[CastService] Episode cast lookup notice for ${identifier} ep ${safeEp}:`, err.message);
      }
      const animeCast = await castPromise;
      const charactersPool = animeCast.characters || [];
      const seenPair = /* @__PURE__ */ new Set();
      const episodeCast = [];
      for (const entry of rawGuestCast) {
        const charNameRaw = String(entry.character.name).trim();
        const personNameRaw = String(entry.person.name).trim();
        const dedupeKey = `${normalizeToken(charNameRaw)}:${normalizeToken(personNameRaw)}`;
        if (seenPair.has(dedupeKey)) continue;
        seenPair.add(dedupeKey);
        const matchedChar = charactersPool.find(
          (c) => namesLikelyMatch(c.name, charNameRaw) || c.alternativeNames.some((alt) => namesLikelyMatch(alt, charNameRaw))
        );
        let matchedVa;
        if (matchedChar) {
          matchedVa = matchedChar.voiceActors.find((v) => namesLikelyMatch(v.name, personNameRaw));
        }
        if (!matchedVa) {
          for (const c of charactersPool) {
            const candidateVa = c.voiceActors.find((v) => namesLikelyMatch(v.name, personNameRaw));
            if (candidateVa) {
              matchedVa = candidateVa;
              break;
            }
          }
        }
        const language = matchedVa?.language || mapCountryToLanguage(entry.person?.country);
        const roleLabel = matchedChar ? `${matchedChar.role} \u2022 Episode ${safeEp}` : `Featured \u2022 Episode ${safeEp}`;
        episodeCast.push({
          id: matchedChar?.id || `tvm-${entry.character.id || dedupeKey}`,
          characterId: matchedChar?.id || null,
          characterName: charNameRaw,
          characterImage: entry.character?.image?.medium || entry.character?.image?.original || matchedChar?.image || null,
          characterDescription: matchedChar?.description || null,
          role: roleLabel,
          voiceActorId: matchedVa?.id || null,
          voiceActorName: personNameRaw,
          voiceActorImage: entry.person?.image?.medium || entry.person?.image?.original || matchedVa?.image || null,
          voiceLanguage: language
        });
      }
      const episodeInfo = {
        number: safeEp,
        title: emptyEpisodeInfo.title || matchedEp?.name || null,
        japaneseTitle: emptyEpisodeInfo.japaneseTitle,
        airDate: emptyEpisodeInfo.airDate || matchedEp?.airdate || null,
        synopsis: cleanText(matchedEp?.summary) || null,
        runtime: typeof matchedEp?.runtime === "number" ? matchedEp.runtime : null
      };
      return {
        animeId: String(identity?.anilistId || identifier),
        episodeNumber: safeEp,
        episodeCastAvailable: episodeCast.length > 0,
        source: episodeCast.length > 0 ? "TVmaze Episode Credits + AniList" : null,
        episodeInfo,
        episodeCast
      };
    });
  }
  /**
   * Fetch rich Character Details (AniList Character primary, Jikan fallback for `mal:` IDs)
   */
  static async getCharacterDetails(rawCharacterId) {
    const clean = String(rawCharacterId || "").trim();
    if (!clean) return null;
    return this.withCache(`character:${clean}`, this.PROFILE_TTL_MS, async () => {
      if (clean.startsWith("mal:")) {
        const malCharId = parseInt(clean.replace("mal:", ""), 10);
        if (!isNaN(malCharId)) {
          try {
            const res = await axios5.get(`${JIKAN_BASE_URL2}/characters/${malCharId}/full`, { timeout: 5e3 });
            const d = res.data?.data;
            if (!d) return null;
            const vas = (d.voices || []).map((v) => ({
              id: v.person?.mal_id ? `mal:${v.person.mal_id}` : "",
              anilistId: null,
              malId: v.person?.mal_id || null,
              name: v.person?.name || "",
              language: v.language || "Japanese",
              image: v.person?.images?.jpg?.image_url || null
            })).filter((v) => v.name);
            const animeAppearances2 = (d.anime || []).slice(0, 16).map((a) => ({
              id: `mal-${a.anime?.mal_id}`,
              anilistId: null,
              malId: a.anime?.mal_id || null,
              title: a.anime?.title || "Anime",
              coverImage: a.anime?.images?.jpg?.large_image_url || a.anime?.images?.jpg?.image_url || null,
              format: "TV",
              year: null,
              characterRole: formatCharacterRole(a.role),
              voiceActors: []
            }));
            return {
              id: clean,
              source: "JIKAN",
              name: d.name,
              nativeName: d.name_kanji || null,
              alternativeNames: Array.isArray(d.nicknames) ? d.nicknames : [],
              spoilerNames: [],
              image: d.images?.jpg?.image_url || d.images?.webp?.image_url || null,
              description: cleanText(d.about),
              gender: null,
              age: null,
              dateOfBirth: null,
              bloodType: null,
              favourites: typeof d.favorites === "number" ? d.favorites : null,
              voiceActors: vas,
              animeAppearances: animeAppearances2,
              relationships: []
            };
          } catch {
            return null;
          }
        }
        return null;
      }
      const anilistCharId = parseInt(clean, 10);
      if (isNaN(anilistCharId)) return null;
      const gql = `
        query ($id: Int) {
          Character(id: $id) {
            id
            name {
              full
              native
              alternative
              alternativeSpoiler
            }
            image {
              large
              medium
            }
            description(asHtml: false)
            gender
            age
            dateOfBirth {
              year
              month
              day
            }
            bloodType
            favourites
            media(page: 1, perPage: 16, type: ANIME, sort: [POPULARITY_DESC]) {
              edges {
                characterRole
                voiceActorRoles(sort: [LANGUAGE, RELEVANCE]) {
                  roleNotes
                  dubGroup
                  voiceActor {
                    id
                    name {
                      full
                      native
                    }
                    languageV2
                    image {
                      large
                      medium
                    }
                  }
                }
                node {
                  id
                  idMal
                  title {
                    english
                    romaji
                  }
                  format
                  seasonYear
                  coverImage {
                    large
                    medium
                  }
                }
              }
            }
          }
        }
      `;
      const data = await AniListService.query(gql, { id: anilistCharId });
      const ch = data?.Character;
      if (!ch) return null;
      const vaMap = /* @__PURE__ */ new Map();
      const animeAppearances = [];
      for (const edge of ch.media?.edges || []) {
        const m = edge.node;
        if (!m?.id) continue;
        const animeTitle = m.title?.english || m.title?.romaji || "Anime";
        const appearanceVas = [];
        for (const roleItem of edge.voiceActorRoles || []) {
          const va = roleItem?.voiceActor;
          if (!va?.name?.full) continue;
          const lang = va.languageV2 || "Japanese";
          const normalizedVa = {
            id: String(va.id),
            anilistId: va.id,
            name: va.name.full.trim(),
            nativeName: va.name.native || null,
            language: lang,
            image: va.image?.large || va.image?.medium || null,
            roleNotes: roleItem.roleNotes || null,
            dubGroup: roleItem.dubGroup || null
          };
          appearanceVas.push(normalizedVa);
          const globalKey = `${va.id}:${lang}`;
          if (!vaMap.has(globalKey)) {
            vaMap.set(globalKey, { ...normalizedVa, animeTitle, animeId: String(m.id) });
          }
        }
        animeAppearances.push({
          id: String(m.id),
          anilistId: m.id,
          malId: m.idMal || null,
          title: animeTitle,
          coverImage: m.coverImage?.large || m.coverImage?.medium || null,
          format: m.format || "TV",
          year: m.seasonYear || null,
          characterRole: formatCharacterRole(edge.characterRole),
          voiceActors: sortVoiceActors(appearanceVas)
        });
      }
      const sortedVas = sortVoiceActors(Array.from(vaMap.values()));
      return {
        id: String(ch.id),
        source: "ANILIST",
        name: ch.name?.full || "Character",
        nativeName: ch.name?.native || null,
        alternativeNames: Array.isArray(ch.name?.alternative) ? ch.name.alternative.filter(Boolean) : [],
        spoilerNames: Array.isArray(ch.name?.alternativeSpoiler) ? ch.name.alternativeSpoiler.filter(Boolean) : [],
        image: ch.image?.large || ch.image?.medium || null,
        description: cleanText(ch.description),
        gender: ch.gender || null,
        age: ch.age || null,
        dateOfBirth: formatFuzzyDate(ch.dateOfBirth),
        bloodType: ch.bloodType || null,
        favourites: typeof ch.favourites === "number" ? ch.favourites : null,
        voiceActors: sortedVas,
        animeAppearances,
        relationships: parseAniListCharacterRelationships(ch.description)
      };
    });
  }
  /**
   * Fetch rich Voice Actor Details (AniList Staff `characterMedia`, never mixing non-voice staff roles)
   */
  static async getVoiceActorDetails(rawStaffId, contextAnimeId) {
    const clean = String(rawStaffId || "").trim();
    if (!clean) return null;
    const baseProfile = await this.withCache(`va:${clean}`, this.PROFILE_TTL_MS, async () => {
      if (clean.startsWith("mal:")) {
        const malPersonId = parseInt(clean.replace("mal:", ""), 10);
        if (!isNaN(malPersonId)) {
          try {
            const res = await axios5.get(`${JIKAN_BASE_URL2}/people/${malPersonId}/full`, { timeout: 5e3 });
            const d = res.data?.data;
            if (!d) return null;
            const roles = (d.voices || []).slice(0, 24).map((v) => ({
              characterId: v.character?.mal_id ? `mal:${v.character.mal_id}` : "",
              characterName: v.character?.name || "Character",
              characterNativeName: null,
              characterImage: v.character?.images?.jpg?.image_url || null,
              role: formatCharacterRole(v.role),
              animeId: v.anime?.mal_id ? `mal-${v.anime.mal_id}` : "",
              animeTitle: v.anime?.title || "Anime",
              animeCoverImage: v.anime?.images?.jpg?.large_image_url || v.anime?.images?.jpg?.image_url || null,
              animeFormat: "TV",
              animeYear: null
            }));
            return {
              id: clean,
              source: "JIKAN",
              name: d.name || "Voice Actor",
              nativeName: [d.family_name, d.given_name].filter(Boolean).join(" ") || null,
              alternativeNames: Array.isArray(d.alternate_names) ? d.alternate_names : [],
              language: null,
              image: d.images?.jpg?.image_url || null,
              description: cleanText(d.about),
              primaryOccupations: ["Voice Actor"],
              gender: null,
              homeTown: null,
              dateOfBirth: d.birthday ? String(d.birthday).slice(0, 10) : null,
              yearsActive: [],
              favourites: typeof d.favorites === "number" ? d.favorites : null,
              animeRoles: roles
            };
          } catch {
            return null;
          }
        }
        return null;
      }
      const staffId = parseInt(clean, 10);
      if (isNaN(staffId)) return null;
      const gql = `
        query ($id: Int) {
          Staff(id: $id) {
            id
            name {
              full
              native
              alternative
            }
            languageV2
            image {
              large
              medium
            }
            description(asHtml: false)
            primaryOccupations
            gender
            homeTown
            dateOfBirth {
              year
              month
              day
            }
            yearsActive
            favourites
            characterMedia(page: 1, perPage: 25, sort: [POPULARITY_DESC]) {
              edges {
                characterRole
                characters {
                  id
                  name {
                    full
                    native
                  }
                  image {
                    large
                    medium
                  }
                }
                node {
                  id
                  idMal
                  type
                  title {
                    english
                    romaji
                  }
                  format
                  seasonYear
                  coverImage {
                    large
                    medium
                  }
                }
              }
            }
          }
        }
      `;
      const data = await AniListService.query(gql, { id: staffId });
      const st = data?.Staff;
      if (!st) return null;
      const animeRoles = [];
      const seenRole = /* @__PURE__ */ new Set();
      for (const edge of st.characterMedia?.edges || []) {
        const media = edge?.node;
        if (!media?.id || media.type !== "ANIME") continue;
        const chars = edge.characters || [];
        for (const ch of chars) {
          if (!ch?.name?.full) continue;
          const key = `${media.id}:${ch.id}`;
          if (seenRole.has(key)) continue;
          seenRole.add(key);
          animeRoles.push({
            characterId: String(ch.id),
            characterName: ch.name.full.trim(),
            characterNativeName: ch.name.native || null,
            characterImage: ch.image?.large || ch.image?.medium || null,
            role: formatCharacterRole(edge.characterRole),
            animeId: String(media.id),
            animeTitle: media.title?.english || media.title?.romaji || "Anime",
            animeCoverImage: media.coverImage?.large || media.coverImage?.medium || null,
            animeFormat: media.format || "TV",
            animeYear: media.seasonYear || null
          });
        }
      }
      return {
        id: String(st.id),
        source: "ANILIST",
        name: st.name?.full || "Voice Actor",
        nativeName: st.name?.native || null,
        alternativeNames: Array.isArray(st.name?.alternative) ? st.name.alternative.filter(Boolean) : [],
        language: st.languageV2 || null,
        image: st.image?.large || st.image?.medium || null,
        description: cleanText(st.description),
        primaryOccupations: Array.isArray(st.primaryOccupations) ? st.primaryOccupations : [],
        gender: st.gender || null,
        homeTown: st.homeTown || null,
        dateOfBirth: formatFuzzyDate(st.dateOfBirth),
        yearsActive: Array.isArray(st.yearsActive) ? st.yearsActive : [],
        favourites: typeof st.favourites === "number" ? st.favourites : null,
        animeRoles
      };
    });
    if (!baseProfile) return null;
    let rolesInContextAnime = [];
    if (contextAnimeId) {
      const ctxIdentity = await this.resolveAnimeIdentity(contextAnimeId).catch(() => null);
      const targetId = ctxIdentity?.anilistId ? String(ctxIdentity.anilistId) : String(contextAnimeId);
      rolesInContextAnime = baseProfile.animeRoles.filter((r) => r.animeId === targetId || r.animeId === String(contextAnimeId)).map((r) => ({
        characterId: r.characterId,
        characterName: r.characterName,
        characterNativeName: r.characterNativeName,
        characterImage: r.characterImage,
        role: r.role,
        animeId: r.animeId,
        animeTitle: r.animeTitle
      }));
    }
    return {
      ...baseProfile,
      rolesInContextAnime
    };
  }
};

// server/middleware/cache.ts
var memoryCache = /* @__PURE__ */ new Map();
var cacheInterval = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of memoryCache.entries()) {
    if (now > entry.expiresAt) {
      memoryCache.delete(key);
    }
  }
}, 5 * 60 * 1e3);
if (cacheInterval.unref) cacheInterval.unref();
function cacheResponse(ttlSeconds = 300) {
  return (req, res, next) => {
    if (req.method !== "GET" || req.headers.authorization) {
      return next();
    }
    const cacheKey = `${req.originalUrl || req.url}`;
    const now = Date.now();
    const cached = memoryCache.get(cacheKey);
    if (cached && now < cached.expiresAt) {
      res.setHeader("X-Cache", "HIT");
      res.setHeader("Cache-Control", `public, max-age=${ttlSeconds}, stale-while-revalidate=${ttlSeconds * 2}`);
      res.setHeader("Content-Type", cached.contentType || "application/json");
      return res.send(cached.body);
    }
    const originalJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        memoryCache.set(cacheKey, {
          body: JSON.stringify(body),
          contentType: "application/json",
          expiresAt: Date.now() + ttlSeconds * 1e3
        });
        res.setHeader("X-Cache", "MISS");
        res.setHeader("Cache-Control", `public, max-age=${ttlSeconds}, stale-while-revalidate=${ttlSeconds * 2}`);
      }
      return originalJson(body);
    };
    next();
  };
}
function invalidateCache(prefix) {
  if (!prefix) {
    memoryCache.clear();
    return;
  }
  for (const key of memoryCache.keys()) {
    if (key.includes(prefix)) {
      memoryCache.delete(key);
    }
  }
}

// server/routes/animeRoutes.ts
var animeRouter = Router2();
function formatAnimeItem(item) {
  let genres = [];
  try {
    genres = typeof item.genres === "string" ? JSON.parse(item.genres) : item.genres || [];
  } catch {
    genres = [];
  }
  let studios = [];
  if (Array.isArray(item.studios)) {
    studios = item.studios;
  } else if (item.studios?.nodes && Array.isArray(item.studios.nodes)) {
    studios = item.studios.nodes.map((n) => n.name).filter(Boolean);
  } else if (typeof item.studios === "string") {
    try {
      studios = JSON.parse(item.studios);
    } catch {
      studios = [];
    }
  }
  let altTitles = [];
  try {
    altTitles = typeof item.alternativeTitles === "string" ? JSON.parse(item.alternativeTitles) : item.alternativeTitles || [];
  } catch {
    altTitles = [];
  }
  const rawScore = typeof item.averageScore === "number" ? item.averageScore : 85;
  const normalizedScore = rawScore > 10 ? rawScore / 10 : rawScore;
  const roundedRating = Math.round(normalizedScore * 10) / 10;
  const percentScore = Math.round(normalizedScore * 10);
  const rawCover = item.coverImage;
  let coverUrl = "";
  let xlCoverUrl = "";
  if (typeof rawCover === "string" && rawCover.trim()) {
    coverUrl = rawCover.trim();
    xlCoverUrl = typeof item.coverImageExtraLarge === "string" && item.coverImageExtraLarge.trim() ? item.coverImageExtraLarge.trim() : coverUrl;
  } else if (rawCover && typeof rawCover === "object") {
    coverUrl = rawCover.extraLarge || rawCover.large || rawCover.medium || "";
    xlCoverUrl = rawCover.extraLarge || rawCover.large || coverUrl;
  }
  if (!coverUrl && typeof item.coverImageExtraLarge === "string") {
    coverUrl = item.coverImageExtraLarge.trim();
    xlCoverUrl = coverUrl;
  }
  let banner = "";
  if (typeof item.bannerImage === "string" && item.bannerImage.trim()) {
    banner = item.bannerImage.trim();
  } else if (item.bannerImage && typeof item.bannerImage === "object" && item.bannerImage.large) {
    banner = item.bannerImage.large;
  } else {
    banner = xlCoverUrl || coverUrl;
  }
  const resolvedAnilistId = item.anilistId || (typeof item.id === "number" ? item.id : null) || (item.sourceRecordId ? parseInt(item.sourceRecordId, 10) : null);
  const resolvedMalId = item.malId || item.idMal || null;
  return {
    id: resolvedAnilistId ? String(resolvedAnilistId) : String(item.id),
    dbId: typeof item.id === "string" ? item.id : void 0,
    anilistId: resolvedAnilistId,
    malId: resolvedMalId,
    title: {
      english: item.titleEnglish || item.title?.english || item.title?.romaji || "Unknown Title",
      romaji: item.titleRomaji || item.title?.romaji || "",
      native: item.titleNative || item.title?.native || "",
      alternative: altTitles
    },
    coverImage: {
      large: coverUrl,
      extraLarge: xlCoverUrl,
      medium: coverUrl
    },
    bannerImage: banner,
    format: item.format || "TV",
    status: item.status || "FINISHED",
    description: item.description || "",
    year: item.releaseYear || item.seasonYear || 2024,
    season: item.season,
    episodes: item.status === "NOT_YET_RELEASED" ? typeof item.episodes === "number" && item.episodes > 0 ? item.episodes : 0 : typeof item.totalEpisodes === "number" && item.totalEpisodes > 0 ? item.totalEpisodes : typeof item.episodes === "number" && item.episodes > 0 ? item.episodes : Array.isArray(item.episodes) && item.episodes.length > 0 ? item.episodes.length : 0,
    duration: item.duration || 24,
    countryOfOrigin: item.countryOfOrigin || "JP",
    rating: roundedRating,
    scorePercent: percentScore,
    anilistScore: roundedRating,
    malScore: item.malScore || null,
    popularity: item.popularity || 5e4,
    genres,
    studios,
    ageRating: "PG-13",
    latestEpisode: item.nextAiringEpisode?.episode && item.nextAiringEpisode.episode > 1 ? item.nextAiringEpisode.episode - 1 : void 0,
    nextAiring: item.nextAiringEpisode || void 0,
    subAvailable: item.status !== "NOT_YET_RELEASED",
    dubAvailable: item.status !== "NOT_YET_RELEASED" && Boolean(item.isEnglishDubbed || item.popularity && item.popularity > 25e3),
    isHindiDubbed: isOfficialHindiAnime(resolvedAnilistId, item.status),
    isTrending: Boolean(item.isTrending),
    isPopular: Boolean(item.isPopular),
    isTopRated: Boolean(item.isTopRated),
    isUpcoming: item.status === "NOT_YET_RELEASED"
  };
}
animeRouter.get("/trending", cacheResponse(600), async (req, res) => {
  const page = sanitizeNumber(req.query.page, 1, 100, 1);
  const perPage = sanitizeNumber(req.query.perPage, 1, 50, 18);
  try {
    const items = await AniListService.getTrending(page, perPage);
    if (items && items.length > 0) {
      return res.json({ items: items.map(formatAnimeItem) });
    }
  } catch (err) {
    console.warn("[Trending Route] Live AniList fetch notice:", err.message);
  }
  try {
    const dbItems = await prisma.anime.findMany({
      take: perPage,
      skip: (page - 1) * perPage,
      orderBy: { popularity: "desc" }
    });
    return res.json({ items: dbItems.map(formatAnimeItem) });
  } catch (dbErr) {
    console.error("[Trending Route] DB fallback error:", dbErr.message);
    return res.json({ items: [] });
  }
});
animeRouter.get("/popular", cacheResponse(600), async (req, res) => {
  const page = sanitizeNumber(req.query.page, 1, 100, 1);
  const perPage = sanitizeNumber(req.query.perPage, 1, 50, 18);
  try {
    const items = await AniListService.getPopular(page, perPage);
    if (items && items.length > 0) {
      return res.json({ items: items.map(formatAnimeItem) });
    }
  } catch (err) {
    console.warn("[Popular Route] Live AniList fetch notice:", err.message);
  }
  try {
    const dbItems = await prisma.anime.findMany({
      take: perPage,
      skip: (page - 1) * perPage,
      orderBy: { popularity: "desc" }
    });
    return res.json({ items: dbItems.map(formatAnimeItem) });
  } catch (dbErr) {
    console.error("[Popular Route] DB fallback error:", dbErr.message);
    return res.json({ items: [] });
  }
});
animeRouter.get("/top-rated", cacheResponse(600), async (req, res) => {
  const page = sanitizeNumber(req.query.page, 1, 100, 1);
  const perPage = sanitizeNumber(req.query.perPage, 1, 50, 18);
  try {
    const items = await AniListService.getTopRated(page, perPage);
    if (items && items.length > 0) {
      return res.json({ items: items.map(formatAnimeItem) });
    }
  } catch (err) {
    console.warn("[Top-Rated Route] Live AniList fetch notice:", err.message);
  }
  try {
    const dbItems = await prisma.anime.findMany({
      take: perPage,
      skip: (page - 1) * perPage,
      orderBy: { averageScore: "desc" }
    });
    return res.json({ items: dbItems.map(formatAnimeItem) });
  } catch (dbErr) {
    console.error("[Top-Rated Route] DB fallback error:", dbErr.message);
    return res.json({ items: [] });
  }
});
animeRouter.get("/airing", cacheResponse(300), async (req, res) => {
  const page = sanitizeNumber(req.query.page, 1, 100, 1);
  const perPage = sanitizeNumber(req.query.perPage, 1, 50, 18);
  try {
    const items = await AniListService.getCurrentlyAiring(page, perPage);
    if (items && items.length > 0) {
      return res.json({ items: items.map(formatAnimeItem) });
    }
  } catch (err) {
    console.warn("[Airing Route] Live AniList fetch notice:", err.message);
  }
  try {
    const dbItems = await prisma.anime.findMany({
      where: { status: "RELEASING" },
      take: perPage,
      skip: (page - 1) * perPage,
      orderBy: { updatedAt: "desc" }
    });
    return res.json({ items: dbItems.map(formatAnimeItem) });
  } catch (dbErr) {
    console.error("[Airing Route] DB fallback error:", dbErr.message);
    return res.json({ items: [] });
  }
});
animeRouter.get("/upcoming", cacheResponse(900), async (req, res) => {
  const page = sanitizeNumber(req.query.page, 1, 100, 1);
  const perPage = sanitizeNumber(req.query.perPage, 1, 50, 18);
  try {
    const items = await AniListService.getUpcoming(page, perPage);
    if (items && items.length > 0) {
      return res.json({ items: items.map(formatAnimeItem) });
    }
  } catch (err) {
    console.warn("[Upcoming Route] Live AniList fetch failed, using DB cache:", err.message);
  }
  try {
    const dbItems = await prisma.anime.findMany({
      where: { status: "NOT_YET_RELEASED" },
      take: perPage,
      skip: (page - 1) * perPage
    });
    return res.json({ items: dbItems.map(formatAnimeItem) });
  } catch (dbErr) {
    console.error("[Upcoming Route] DB fallback failed:", dbErr.message);
    return res.json({ items: [] });
  }
});
animeRouter.get("/movies", cacheResponse(900), async (req, res) => {
  const page = sanitizeNumber(req.query.page, 1, 100, 1);
  const perPage = sanitizeNumber(req.query.perPage, 1, 50, 24);
  const sort = req.query.sort ? sanitizeString(req.query.sort, 30) : void 0;
  const genre = req.query.genre ? sanitizeString(req.query.genre, 50) : void 0;
  try {
    const result = await AniListService.getMovies(page, perPage, sort, genre);
    if (result && result.items && result.items.length > 0) {
      return res.json({
        items: result.items.map(formatAnimeItem),
        total: result.total,
        hasNextPage: result.hasNextPage
      });
    }
  } catch (err) {
    console.warn("[Movies Route] Live AniList fetch failed, using DB cache:", err.message);
  }
  try {
    const whereClause = { format: "MOVIE" };
    if (genre && genre !== "ALL") {
      whereClause.genres = { contains: genre };
    }
    let orderBy = { averageScore: "desc" };
    if (sort === "popular") orderBy = { popularity: "desc" };
    else if (sort === "newest") orderBy = { releaseYear: "desc" };
    const [dbItems, totalCount] = await Promise.all([
      prisma.anime.findMany({
        where: whereClause,
        take: perPage,
        skip: (page - 1) * perPage,
        orderBy
      }),
      prisma.anime.count({ where: whereClause })
    ]);
    return res.json({
      items: dbItems.map(formatAnimeItem),
      total: totalCount,
      hasNextPage: page * perPage < totalCount
    });
  } catch (dbErr) {
    console.error("[Movies Route] DB fallback failed:", dbErr.message);
    return res.json({ items: [], total: 0, hasNextPage: false });
  }
});
animeRouter.get("/dubbed/hindi", cacheResponse(900), async (req, res) => {
  try {
    const items = await AniListService.getDubbedCollection("hindi", 1, 18);
    return res.json({ items: items.map(formatAnimeItem) });
  } catch (err) {
    console.warn("[Dubbed Hindi Route] Live AniList fetch notice:", err.message);
    try {
      const dbItems = await prisma.anime.findMany({
        take: 18,
        orderBy: { popularity: "desc" }
      });
      return res.json({ items: dbItems.map(formatAnimeItem) });
    } catch {
      return res.json({ items: [] });
    }
  }
});
animeRouter.get("/dubbed/english", cacheResponse(900), async (req, res) => {
  try {
    const items = await AniListService.getDubbedCollection("english", 1, 18);
    return res.json({ items: items.map(formatAnimeItem) });
  } catch (err) {
    console.warn("[Dubbed English Route] Live AniList fetch notice:", err.message);
    try {
      const dbItems = await prisma.anime.findMany({
        take: 18,
        skip: 2,
        orderBy: { popularity: "desc" }
      });
      return res.json({ items: dbItems.map(formatAnimeItem) });
    } catch {
      return res.json({ items: [] });
    }
  }
});
animeRouter.get("/genre/:genre", cacheResponse(600), async (req, res) => {
  const genre = sanitizeString(req.params.genre, 50);
  const page = sanitizeNumber(req.query.page, 1, 100, 1);
  const perPage = sanitizeNumber(req.query.perPage, 1, 50, 24);
  const sort = req.query.sort ? sanitizeString(req.query.sort, 30) : void 0;
  try {
    const result = await AniListService.getByGenre(genre, page, perPage, sort);
    if (result && result.items && result.items.length > 0) {
      return res.json({
        items: result.items.map(formatAnimeItem),
        total: result.total,
        hasNextPage: result.hasNextPage
      });
    }
  } catch (err) {
    console.warn(`[Genre Route] Live fetch notice for ${genre}:`, err.message);
  }
  try {
    const whereClause = { genres: { contains: genre } };
    let orderBy = { popularity: "desc" };
    if (sort === "rating") orderBy = { averageScore: "desc" };
    else if (sort === "newest") orderBy = { releaseYear: "desc" };
    const [dbItems, totalCount] = await Promise.all([
      prisma.anime.findMany({
        where: whereClause,
        take: perPage,
        skip: (page - 1) * perPage,
        orderBy
      }),
      prisma.anime.count({ where: whereClause })
    ]);
    return res.json({
      items: dbItems.map(formatAnimeItem),
      total: totalCount,
      hasNextPage: page * perPage < totalCount
    });
  } catch (dbErr) {
    return res.json({ items: [], total: 0, hasNextPage: false });
  }
});
animeRouter.get("/most-favorite", cacheResponse(600), async (req, res) => {
  const page = sanitizeNumber(req.query.page, 1, 100, 1);
  const perPage = sanitizeNumber(req.query.perPage, 1, 50, 18);
  try {
    const items = await AniListService.getMostFavorite(page, perPage);
    if (items && items.length > 0) {
      return res.json({ items: items.map(formatAnimeItem) });
    }
  } catch (err) {
    console.warn("[Most Favorite Route] Live AniList fetch notice:", err.message);
  }
  try {
    const dbItems = await prisma.anime.findMany({
      take: perPage,
      skip: (page - 1) * perPage,
      orderBy: { averageScore: "desc" }
    });
    return res.json({ items: dbItems.map(formatAnimeItem) });
  } catch {
    return res.json({ items: [] });
  }
});
animeRouter.get("/latest-completed", cacheResponse(600), async (req, res) => {
  const page = sanitizeNumber(req.query.page, 1, 100, 1);
  const perPage = sanitizeNumber(req.query.perPage, 1, 50, 18);
  try {
    const items = await AniListService.getLatestCompleted(page, perPage);
    if (items && items.length > 0) {
      return res.json({ items: items.map(formatAnimeItem) });
    }
  } catch (err) {
    console.warn("[Latest Completed Route] Live AniList fetch notice:", err.message);
  }
  try {
    const dbItems = await prisma.anime.findMany({
      where: { status: "FINISHED" },
      take: perPage,
      skip: (page - 1) * perPage,
      orderBy: { updatedAt: "desc" }
    });
    return res.json({ items: dbItems.map(formatAnimeItem) });
  } catch {
    return res.json({ items: [] });
  }
});
animeRouter.get("/recently-added", cacheResponse(600), async (req, res) => {
  const page = sanitizeNumber(req.query.page, 1, 100, 1);
  const perPage = sanitizeNumber(req.query.perPage, 1, 50, 18);
  try {
    const items = await AniListService.getRecentlyAdded(page, perPage);
    if (items && items.length > 0) {
      return res.json({ items: items.map(formatAnimeItem) });
    }
  } catch (err) {
    console.warn("[Recently Added Route] Live AniList fetch notice:", err.message);
  }
  try {
    const dbItems = await prisma.anime.findMany({
      take: perPage,
      skip: (page - 1) * perPage,
      orderBy: { createdAt: "desc" }
    });
    return res.json({ items: dbItems.map(formatAnimeItem) });
  } catch {
    return res.json({ items: [] });
  }
});
animeRouter.get("/random", async (_req, res) => {
  try {
    const randomPage = Math.floor(Math.random() * 12) + 1;
    const items = await AniListService.getPopular(randomPage, 20);
    if (items && items.length > 0) {
      const picked = items[Math.floor(Math.random() * items.length)];
      return res.json({ anime: formatAnimeItem(picked) });
    }
  } catch (err) {
    console.warn("[Random Route] AniList fallback notice:", err.message);
  }
  try {
    const dbCount = await prisma.anime.count();
    if (dbCount > 0) {
      const skip = Math.floor(Math.random() * dbCount);
      const picked = await prisma.anime.findFirst({ skip });
      if (picked) {
        return res.json({ anime: formatAnimeItem(picked) });
      }
    }
  } catch {
  }
  return res.status(404).json({ error: "No random anime available" });
});
animeRouter.get("/search", searchRateLimiter, cacheResponse(120), async (req, res) => {
  try {
    const q = sanitizeString(req.query.q, 100);
    const genre = req.query.genre ? sanitizeString(req.query.genre, 100) : void 0;
    const genresRaw = req.query.genres ? sanitizeString(req.query.genres, 250) : void 0;
    const genres = genresRaw ? genresRaw.split(",").map((g) => g.trim()).filter(Boolean) : void 0;
    const format = req.query.format ? sanitizeString(req.query.format, 20) : void 0;
    const status = req.query.status ? sanitizeString(req.query.status, 30) : void 0;
    const country = req.query.country ? sanitizeString(req.query.country, 10) : void 0;
    const year = req.query.year ? sanitizeNumber(req.query.year, 1960, 2030, void 0) : void 0;
    const startYear = req.query.startYear ? sanitizeNumber(req.query.startYear, 1960, 2030, void 0) : void 0;
    const endYear = req.query.endYear ? sanitizeNumber(req.query.endYear, 1960, 2030, void 0) : void 0;
    const minScore = req.query.minScore ? sanitizeNumber(req.query.minScore, 1, 10, void 0) : void 0;
    const season = req.query.season ? sanitizeString(req.query.season, 20) : void 0;
    const language = req.query.language ? sanitizeString(req.query.language, 20) : void 0;
    const az = req.query.az ? sanitizeString(req.query.az, 10) : void 0;
    const sort = req.query.sort ? sanitizeString(req.query.sort, 30) : void 0;
    const page = sanitizeNumber(req.query.page, 1, 100, 1);
    const perPage = sanitizeNumber(req.query.perPage, 1, 50, 24);
    const effectiveQuery = q || (az && /^[A-Z]$/i.test(az) ? az : void 0);
    const langUpper = language ? language.toUpperCase() : "";
    if (langUpper === "HINDI" && !effectiveQuery && !genre && (!genres || genres.length === 0) && !format && !year) {
      const hindiItems = await AniListService.getDubbedCollection("hindi", page, perPage);
      return res.json({
        items: hindiItems.map(formatAnimeItem),
        total: hindiItems.length,
        hasNextPage: hindiItems.length >= perPage
      });
    }
    const result = await AniListService.search({
      query: effectiveQuery,
      genre,
      genres,
      format,
      status,
      countryOfOrigin: country,
      year,
      startYear,
      endYear,
      minScore,
      season,
      sort: az && !sort ? "title" : sort,
      page,
      perPage
    });
    let formatted = result.items.map(formatAnimeItem);
    if (az && az !== "ALL") {
      if (az === "0-9") {
        const numericFiltered = formatted.filter(
          (item) => /^[0-9]/.test((item.title.english || item.title.romaji || "").trim())
        );
        if (numericFiltered.length > 0) formatted = numericFiltered;
      } else if (/^[A-Z]$/i.test(az)) {
        const letter = az.toUpperCase();
        const exactPrefix = formatted.filter(
          (item) => (item.title.english || item.title.romaji || "").trim().toUpperCase().startsWith(letter)
        );
        if (exactPrefix.length > 0) formatted = exactPrefix;
      }
    }
    if (language && language !== "ALL") {
      const langUpper2 = language.toUpperCase();
      if (langUpper2 === "DUB") {
        formatted = formatted.filter((item) => item.dubAvailable);
      } else if (langUpper2 === "HINDI") {
        formatted = formatted.filter((item) => item.isHindiDubbed);
      } else if (langUpper2 === "SUB") {
        formatted = formatted.filter((item) => item.subAvailable);
      }
    }
    return res.json({
      items: formatted,
      total: result.total,
      hasNextPage: result.hasNextPage
    });
  } catch (error) {
    console.warn("[Search Route] Search query notice:", error.message);
    try {
      const q = sanitizeString(req.query.q, 100);
      const dbItems = await prisma.anime.findMany({
        where: q ? {
          OR: [
            { titleEnglish: { contains: q } },
            { titleRomaji: { contains: q } }
          ]
        } : void 0,
        take: 24
      });
      return res.json({ items: dbItems.map(formatAnimeItem), total: dbItems.length, hasNextPage: false });
    } catch {
      return res.json({ items: [], total: 0, hasNextPage: false });
    }
  }
});
animeRouter.get("/schedule", cacheResponse(1800), async (req, res) => {
  try {
    const now = Math.floor(Date.now() / 1e3);
    const startOfWeek = now - 86400 * 1;
    const endOfWeek = now + 86400 * 7;
    try {
      const schedules = await AniListService.getWeeklySchedule(startOfWeek, endOfWeek);
      if (schedules && schedules.length > 0) {
        const seenKeys = /* @__PURE__ */ new Set();
        const formatted = [];
        for (const item of schedules) {
          const key = `${item.media?.id || item.id}-${item.episode}`;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            formatted.push({
              id: item.id,
              airingAt: item.airingAt,
              episode: item.episode,
              timeUntilAiring: item.timeUntilAiring,
              anime: formatAnimeItem(item.media)
            });
          }
        }
        return res.json({ schedules: formatted });
      }
    } catch (e) {
      console.warn("[Schedule Route] AniList live fetch notice:", e.message);
    }
    const dbSchedules = await prisma.airingSchedule.findMany({
      take: 60,
      orderBy: { airingAt: "asc" },
      include: { anime: true }
    });
    const seenDbKeys = /* @__PURE__ */ new Set();
    const formattedDb = [];
    for (const s of dbSchedules) {
      const key = `${s.animeId}-${s.episodeNumber}`;
      if (!seenDbKeys.has(key)) {
        seenDbKeys.add(key);
        formattedDb.push({
          id: s.id,
          airingAt: Math.floor(s.airingAt.getTime() / 1e3),
          episode: s.episodeNumber,
          timeUntilAiring: s.timeUntilAiring,
          anime: formatAnimeItem(s.anime)
        });
      }
    }
    return res.json({ schedules: formattedDb });
  } catch (error) {
    console.error("Schedule fetch error:", error.message);
    return res.json({ schedules: [] });
  }
});
animeRouter.get("/character/:characterId", cacheResponse(1800), async (req, res) => {
  try {
    const characterId = sanitizeString(req.params.characterId, 60);
    if (!characterId) {
      return res.status(400).json({ error: "Invalid character identifier" });
    }
    const character = await CastService.getCharacterDetails(characterId);
    if (!character) {
      return res.status(404).json({ error: "Character not found" });
    }
    return res.json({ character });
  } catch (error) {
    console.warn("[Character Details] lookup warning:", error.message);
    return res.status(500).json({ error: error.message });
  }
});
animeRouter.get("/voice-actor/:staffId", cacheResponse(1800), async (req, res) => {
  try {
    const staffId = sanitizeString(req.params.staffId, 60);
    const contextAnimeId = req.query.animeId ? sanitizeString(req.query.animeId, 60) : void 0;
    if (!staffId) {
      return res.status(400).json({ error: "Invalid voice actor identifier" });
    }
    const voiceActor = await CastService.getVoiceActorDetails(staffId, contextAnimeId);
    if (!voiceActor) {
      return res.status(404).json({ error: "Voice actor not found" });
    }
    return res.json({ voiceActor });
  } catch (error) {
    console.warn("[Voice Actor Details] lookup warning:", error.message);
    return res.status(500).json({ error: error.message });
  }
});
animeRouter.get("/:id", cacheResponse(900), async (req, res) => {
  try {
    const rawId = req.params.id;
    const sourceParam = (req.query.source || "").toLowerCase();
    const isExplicitMal = sourceParam === "mal" || rawId.toLowerCase().startsWith("mal-");
    const isExplicitAniList = sourceParam === "anilist" || rawId.toLowerCase().startsWith("anilist-");
    const cleanId = rawId.replace(/^(mal|anilist)-/i, "").trim();
    const numericId = parseInt(cleanId, 10);
    const isNumeric = !isNaN(numericId) && String(numericId) === cleanId;
    let animeData = null;
    let dbRecord = null;
    try {
      if (isNumeric) {
        if (isExplicitMal) {
          dbRecord = await prisma.anime.findFirst({
            where: { malId: numericId },
            include: {
              episodes: { orderBy: { episodeNumber: "asc" }, include: { episodeStreams: true } },
              characters: true,
              airingSchedules: true
            }
          });
        } else if (isExplicitAniList) {
          dbRecord = await prisma.anime.findUnique({
            where: { anilistId: numericId },
            include: {
              episodes: { orderBy: { episodeNumber: "asc" }, include: { episodeStreams: true } },
              characters: true,
              airingSchedules: true
            }
          });
        } else {
          dbRecord = await prisma.anime.findUnique({
            where: { anilistId: numericId },
            include: {
              episodes: { orderBy: { episodeNumber: "asc" }, include: { episodeStreams: true } },
              characters: true,
              airingSchedules: true
            }
          });
          if (!dbRecord) {
            dbRecord = await prisma.anime.findFirst({
              where: { malId: numericId },
              include: {
                episodes: { orderBy: { episodeNumber: "asc" }, include: { episodeStreams: true } },
                characters: true,
                airingSchedules: true
              }
            });
          }
        }
      } else {
        dbRecord = await prisma.anime.findUnique({
          where: { id: cleanId },
          include: {
            episodes: { orderBy: { episodeNumber: "asc" }, include: { episodeStreams: true } },
            characters: true,
            airingSchedules: true
          }
        });
        if (!dbRecord) {
          const cleanTitle = cleanId.replace(/-/g, " ").trim();
          dbRecord = await prisma.anime.findFirst({
            where: {
              OR: [
                { titleEnglish: { contains: cleanTitle } },
                { titleRomaji: { contains: cleanTitle } }
              ]
            },
            include: {
              episodes: { orderBy: { episodeNumber: "asc" }, include: { episodeStreams: true } },
              characters: true,
              airingSchedules: true
            }
          });
        }
      }
    } catch (dbErr) {
      console.warn("[Anime Details] DB cache read notice:", dbErr.message);
      dbRecord = null;
    }
    const targetAnilistId = dbRecord?.anilistId || (isNumeric && !isExplicitMal ? numericId : null);
    if (!animeData) {
      if (targetAnilistId) {
        try {
          animeData = await AniListService.getDetails(targetAnilistId);
        } catch (e) {
          console.warn("[Anime Details] AniList getDetails warning:", e.message);
        }
      } else if (isNumeric) {
        if (isExplicitMal) {
          try {
            animeData = await AniListService.getDetailsByMalId(numericId);
          } catch (e) {
            console.warn("[Anime Details] AniList getDetailsByMalId warning:", e.message);
          }
        } else {
          try {
            animeData = await AniListService.getDetails(numericId);
          } catch (err) {
            console.warn("[Anime Details] AniList ID lookup warning:", err.message);
          }
          if (!animeData) {
            try {
              animeData = await AniListService.getDetailsByMalId(numericId);
            } catch (err) {
              console.warn("[Anime Details] MAL ID fallback lookup warning:", err.message);
            }
          }
        }
      } else {
        const cleanTitle = cleanId.replace(/-/g, " ").trim();
        try {
          let searchRes = await AniListService.search({ query: cleanTitle, perPage: 1 });
          if (!searchRes.items || searchRes.items.length === 0) {
            const firstTwoWords = cleanTitle.split(" ").slice(0, 2).join(" ");
            if (firstTwoWords && firstTwoWords !== cleanTitle) {
              searchRes = await AniListService.search({ query: firstTwoWords, perPage: 1 });
            }
          }
          if (searchRes.items && searchRes.items.length > 0) {
            animeData = await AniListService.getDetails(searchRes.items[0].id);
          }
        } catch (err) {
          console.warn("[Anime Details] Title search fallback warning:", err.message);
        }
      }
    }
    if (!animeData && !dbRecord) {
      return res.status(404).json({ error: "Anime not found", code: "NOT_FOUND" });
    }
    if (animeData && (!dbRecord || dbRecord.characters?.length === 0)) {
      try {
        dbRecord = await prisma.anime.findUnique({
          where: { anilistId: animeData.id },
          include: {
            episodes: {
              orderBy: { episodeNumber: "asc" },
              include: { episodeStreams: true }
            },
            characters: true,
            airingSchedules: true
          }
        });
      } catch (dbErr) {
        console.warn("[Anime Details] DB record refresh notice:", dbErr.message);
      }
    }
    const base = animeData || dbRecord;
    const formatted = formatAnimeItem(base);
    let resolvedTotalEpisodes = 12;
    if (formatted.format === "MOVIE") {
      resolvedTotalEpisodes = 1;
    } else if (animeData?.nextAiringEpisode?.episode && animeData.nextAiringEpisode.episode > 1) {
      resolvedTotalEpisodes = animeData.nextAiringEpisode.episode - 1;
    } else if (typeof animeData?.episodes === "number" && animeData.episodes > 0) {
      resolvedTotalEpisodes = animeData.episodes;
    } else if (typeof base.totalEpisodes === "number" && base.totalEpisodes > 0 && base.status !== "RELEASING") {
      resolvedTotalEpisodes = base.totalEpisodes;
    } else if (typeof base.episodes === "number" && base.episodes > 0) {
      resolvedTotalEpisodes = base.episodes;
    } else if (dbRecord && Array.isArray(dbRecord.episodes) && dbRecord.episodes.length > 0) {
      const maxEp = Math.max(...dbRecord.episodes.map((e) => e.episodeNumber || 0));
      if (maxEp > 0) resolvedTotalEpisodes = maxEp;
    } else if (base.status === "RELEASING" && typeof base.latestEpisode === "number" && base.latestEpisode > 0) {
      resolvedTotalEpisodes = base.latestEpisode;
    }
    const animeLookup = {
      id: dbRecord ? dbRecord.id : base.dbId || String(base.id || base.anilistId),
      anilistId: base.anilistId || base.id,
      malId: base.malId || null,
      titleEnglish: formatted.title.english,
      titleRomaji: formatted.title.romaji,
      format: formatted.format,
      totalEpisodes: resolvedTotalEpisodes,
      duration: base.duration || 24,
      coverImage: formatted.coverImage?.large,
      bannerImage: formatted.bannerImage
    };
    let episodesList = [];
    const isMovie = formatted.format === "MOVIE";
    if (dbRecord && Array.isArray(dbRecord.episodes) && dbRecord.episodes.length > 0) {
      episodesList = dbRecord.episodes.map((ep) => {
        const isGeneric = !ep.episodeTitle || Boolean(ep.episodeTitle.toLowerCase().match(/^episode\s+\d+$/i));
        return {
          id: ep.id,
          number: ep.episodeNumber,
          title: ep.episodeTitle || `Episode ${ep.episodeNumber}`,
          japaneseTitle: ep.japaneseTitle || null,
          hasRealTitle: !isGeneric,
          isGenericTitle: isGeneric,
          thumbnail: ep.thumbnail || ep.thumbnailUrl || formatted.bannerImage || formatted.coverImage?.large,
          duration: `${base.duration || 24}m`,
          airDate: ep.airedAt ? new Date(ep.airedAt).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : ep.releaseDate || "TBA",
          filler: Boolean(ep.filler),
          recap: Boolean(ep.recap),
          metadataSource: ep.metadataSource || "ANILIST",
          subAvailable: true,
          dubAvailable: true
        };
      });
      const existingEpNums = new Set(episodesList.map((e) => e.number));
      if (episodesList.length < resolvedTotalEpisodes) {
        for (let ep = 1; ep <= resolvedTotalEpisodes; ep++) {
          if (!existingEpNums.has(ep)) {
            episodesList.push({
              id: `ep-${animeLookup.id}-${ep}`,
              number: ep,
              title: isMovie ? `${formatted.title.english} (Feature Film)` : `Episode ${ep}`,
              japaneseTitle: null,
              hasRealTitle: isMovie,
              isGenericTitle: !isMovie,
              thumbnail: formatted.bannerImage || formatted.coverImage?.large,
              duration: isMovie ? `${base.duration || 110}m` : `${base.duration || 24}m`,
              airDate: "TBA",
              filler: false,
              recap: false,
              metadataSource: "ANILIST",
              subAvailable: true,
              dubAvailable: true
            });
          }
        }
        episodesList.sort((a, b) => a.number - b.number);
      }
      const hasRealTitles = episodesList.some((e) => e.hasRealTitle);
      if (!hasRealTitles && animeLookup.malId) {
        EpisodeMetadataService.getEpisodesForAnime(dbRecord, { forceSync: true, maxCount: Math.min(resolvedTotalEpisodes, 500) }).catch((e) => {
          console.warn(`[Background Episode Sync] failed for ${dbRecord.id}:`, e.message);
        });
      }
    } else {
      for (let ep = 1; ep <= resolvedTotalEpisodes; ep++) {
        episodesList.push({
          id: `ep-${animeLookup.id}-${ep}`,
          number: ep,
          title: isMovie ? `${formatted.title.english} (Feature Film)` : `Episode ${ep}`,
          japaneseTitle: null,
          hasRealTitle: isMovie,
          isGenericTitle: !isMovie,
          thumbnail: formatted.bannerImage || formatted.coverImage?.large,
          duration: isMovie ? `${base.duration || 110}m` : `${base.duration || 24}m`,
          airDate: "TBA",
          filler: false,
          recap: false,
          metadataSource: "ANILIST",
          subAvailable: true,
          dubAvailable: true
        });
      }
      if (dbRecord) {
        EpisodeMetadataService.getEpisodesForAnime(dbRecord, { forceSync: true, maxCount: Math.min(resolvedTotalEpisodes, 500) }).catch((e) => {
          console.warn(`[Background Episode Sync] failed for ${dbRecord.id}:`, e.message);
        });
      }
    }
    const charactersList = (dbRecord?.characters || []).map((c) => ({
      id: c.id,
      name: c.name,
      role: c.role,
      image: c.imageUrl,
      voiceActor: {
        name: c.voiceActorName,
        language: c.voiceActorLanguage,
        image: c.voiceActorImage
      }
    }));
    const recs = animeData?.recommendations?.nodes?.map((n) => n.mediaRecommendation)?.filter(Boolean)?.map(formatAnimeItem) || [];
    const videoFormats = /* @__PURE__ */ new Set(["TV", "TV_SHORT", "MOVIE", "OVA", "ONA", "SPECIAL"]);
    const rawRelations = animeData?.relations?.edges || [];
    const relationsList = rawRelations.filter((edge) => edge?.node && edge?.relationType && (!edge.node.format || videoFormats.has(edge.node.format))).map((edge) => {
      const n = edge.node;
      const titleText = n.title?.english || n.title?.romaji || "Untitled";
      return {
        id: String(n.id),
        anilistId: n.id,
        malId: n.idMal || null,
        title: titleText,
        relationType: edge.relationType,
        format: n.format || "TV",
        status: n.status || "FINISHED",
        episodes: n.episodes || null,
        year: n.seasonYear || null,
        coverImage: n.coverImage?.large || n.coverImage?.medium || "",
        bannerImage: n.bannerImage || ""
      };
    });
    const nextAiring = animeData?.nextAiringEpisode || dbRecord?.airingSchedules?.[0] || null;
    return res.json({
      anime: {
        ...formatted,
        episodes: resolvedTotalEpisodes,
        totalEpisodes: resolvedTotalEpisodes,
        episodesList,
        characters: charactersList,
        recommendations: recs,
        relations: relationsList,
        nextAiring
      }
    });
  } catch (error) {
    console.error("Details fetch error:", error);
    return res.status(500).json({ error: error.message, code: "SERVER_ERROR" });
  }
});
animeRouter.get("/:id/characters", cacheResponse(900), async (req, res) => {
  try {
    const id = sanitizeString(req.params.id, 80);
    const page = sanitizeNumber(req.query.page, 1, 50, 1);
    const perPage = sanitizeNumber(req.query.perPage, 1, 50, 24);
    const result = await CastService.getAnimeCast(id, page, perPage);
    return res.json(result);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});
animeRouter.get("/:id/episode/:ep/cast", cacheResponse(1800), async (req, res) => {
  try {
    const id = sanitizeString(req.params.id, 80);
    const ep = sanitizeNumber(req.params.ep, 1, 5e3, 1);
    const result = await CastService.getEpisodeCast(id, ep);
    return res.json(result);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});
animeRouter.get("/:id/episodes", cacheResponse(600), async (req, res) => {
  try {
    const { id } = req.params;
    const anilistId = parseInt(id, 10);
    const forceSync = req.query.refresh === "true";
    let anime = null;
    try {
      anime = await prisma.anime.findFirst({
        where: isNaN(anilistId) ? { id } : { anilistId },
        include: {
          episodes: {
            orderBy: { episodeNumber: "asc" },
            include: { episodeStreams: true }
          }
        }
      });
    } catch (dbErr) {
      console.warn("[Anime Episodes] DB lookup notice:", dbErr.message);
      anime = null;
    }
    if (!anime && !isNaN(anilistId)) {
      try {
        const liveData = await AniListService.getDetails(anilistId);
        if (liveData) {
          try {
            anime = await prisma.anime.findUnique({
              where: { anilistId },
              include: {
                episodes: {
                  orderBy: { episodeNumber: "asc" },
                  include: { episodeStreams: true }
                }
              }
            });
          } catch {
          }
          if (!anime) {
            anime = {
              id: String(liveData.id),
              anilistId: liveData.id,
              malId: liveData.idMal || null,
              titleEnglish: liveData.title?.english || liveData.title?.romaji || "Anime",
              titleRomaji: liveData.title?.romaji || "",
              format: liveData.format || "TV",
              totalEpisodes: liveData.episodes || 12,
              duration: liveData.duration || 24,
              coverImage: liveData.coverImage?.large || "",
              bannerImage: liveData.bannerImage || "",
              episodes: []
            };
          }
        }
      } catch (liveErr) {
        console.warn("[Anime Episodes] Live AniList fetch notice:", liveErr.message);
      }
    }
    if (!anime) {
      return res.status(404).json({ error: "Anime not found" });
    }
    const episodes = await EpisodeMetadataService.getEpisodesForAnime(anime, {
      forceSync,
      maxCount: 200
    });
    return res.json({ episodes });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// server/routes/streamRoutes.ts
import { Router as Router3 } from "express";

// server/services/vidwaveService.ts
var VIDWAVE_EMBED_HOST = "https://embed.vidwave.sbs";
var VIDWAVE_ALT_HOST = "https://embed.vidwave.site";
var HINDI_CACHE_TTL = 1e3 * 60 * 60 * 6;

// server/services/streamingEngine.ts
var providerFailureCount = /* @__PURE__ */ new Map();
function reportProviderFailure(serverId) {
  const current = providerFailureCount.get(serverId) || { failures: 0, lastFailed: 0 };
  providerFailureCount.set(serverId, {
    failures: current.failures + 1,
    lastFailed: Date.now()
  });
}
function getProviderPenalty(serverId) {
  const stat = providerFailureCount.get(serverId);
  if (!stat) return 0;
  if (Date.now() - stat.lastFailed > 15 * 60 * 1e3) {
    providerFailureCount.delete(serverId);
    return 0;
  }
  return stat.failures * 5;
}
var AniEmbedAdapter = class {
  id = "aniembed";
  name = "AniEmbed";
  async getSupportedLanguages(anilistId, animeRecord) {
    const audios = ["sub"];
    if (animeRecord?.format !== "MUSIC") {
      audios.push("dub");
    }
    return audios;
  }
  async checkAvailability(params) {
    if (params.audio === "hindi") return false;
    return params.episode >= 1 && (params.anilistId > 0 || Boolean(params.malId && params.malId > 0));
  }
  async getSources(params) {
    const { anilistId, malId, episode, audio, time = 0 } = params;
    if (audio === "hindi") return [];
    const lang = audio === "dub" ? "dub" : "sub";
    const timeParam = time > 0 ? `&t=${Math.floor(time)}` : "";
    const idSegment = anilistId > 0 ? `${anilistId}` : malId ? `mal/${malId}` : "";
    if (!idSegment) return [];
    const embedUrl = `https://aniembed.se/e/${idSegment}/${episode}?lang=${lang}&autoplay=0${timeParam}`;
    return [
      {
        id: "aniembed-ultra",
        name: "AniEmbed Ultra HD",
        whiteLabelName: "Stream 1 (Ultra)",
        providerId: "aniembed",
        embedUrl,
        audio,
        isDefault: true,
        priority: 10 - getProviderPenalty("aniembed-ultra"),
        quality: "1080p",
        iframeOptions: {
          allow: "fullscreen; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
          referrerPolicy: "strict-origin-when-cross-origin"
        },
        eventSpec: {
          originMatches: ["aniembed.se"],
          readyEvent: "ready",
          playEvent: "play",
          pauseEvent: "pause",
          errorEvent: "error",
          timeEvent: "progress",
          completeEvent: "ended"
        }
      }
    ];
  }
};
var AnimeEmbedAdapter = class {
  id = "animeembed";
  name = "AnimeEmbed";
  async getSupportedLanguages(anilistId, animeRecord) {
    const audios = ["sub"];
    if (animeRecord?.format !== "MUSIC") {
      audios.push("dub");
    }
    return audios;
  }
  async checkAvailability(params) {
    if (params.audio === "hindi") return false;
    return params.episode >= 1 && params.anilistId > 0;
  }
  async getSources(params) {
    const { anilistId, episode, audio, autoplay = true, autoNext = true, autoSkipIntro = true, time = 0 } = params;
    if (audio === "hindi") return [];
    const track = audio === "dub" ? "dub" : "sub";
    const query = new URLSearchParams({ track });
    if (autoplay) query.set("autoPlay", "1");
    if (autoNext) query.set("autoNext", "1");
    if (autoSkipIntro) query.set("autoSkip", "1");
    if (time > 0) query.set("time", Math.floor(time).toString());
    const embedUrl = `https://animeembed.com/embed/ani/${anilistId}/${episode}?${query.toString()}`;
    return [
      {
        id: "animeembed-direct",
        name: "AnimeEmbed Rapid Stream",
        whiteLabelName: "Stream 2 (Rapid)",
        providerId: "animeembed",
        embedUrl,
        audio,
        priority: 8 - getProviderPenalty("animeembed-direct"),
        quality: "auto",
        iframeOptions: {
          allow: "fullscreen; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
          referrerPolicy: "strict-origin-when-cross-origin"
        },
        eventSpec: {
          originMatches: ["animeembed.com"],
          readyEvent: "ready",
          playEvent: "play",
          pauseEvent: "pause",
          errorEvent: "error",
          timeEvent: "progress",
          completeEvent: "ended"
        }
      }
    ];
  }
};
var VidWaveAltAdapter = class {
  id = "vidwave-alt";
  name = "VidWave Mirror Stream";
  async getSupportedLanguages(anilistId, animeRecord) {
    const audios = ["sub"];
    if (animeRecord?.format !== "MUSIC") {
      audios.push("dub");
    }
    return audios;
  }
  async checkAvailability(params) {
    if (params.audio === "hindi") return false;
    return params.episode >= 1 && params.anilistId > 0;
  }
  async getSources(params) {
    const { anilistId, malId, episode, audio, time = 0, autoplay = true, autoNext = true } = params;
    if (audio === "hindi") return [];
    const kaiAudio = audio === "dub" ? "dub" : "sub";
    const query = new URLSearchParams();
    if (autoplay) query.set("autoplay", "1");
    if (autoNext) query.set("autonext", "1");
    query.set("skipSec", "85");
    if (time > 0) query.set("t", Math.floor(time).toString());
    const qs = query.toString();
    const sources = [];
    sources.push({
      id: "alt-embed",
      name: "VidWave Alternative Stream (Mirror)",
      whiteLabelName: "Stream 3 (Mirror)",
      providerId: "vidwave-kai",
      embedUrl: `${VIDWAVE_ALT_HOST}/kai/anilist/${anilistId}/${episode}/${kaiAudio}${qs ? `?${qs}` : ""}`,
      audio,
      priority: 6 - getProviderPenalty("alt-embed"),
      quality: "auto",
      iframeOptions: {
        allow: "fullscreen; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
        referrerPolicy: "strict-origin-when-cross-origin"
      },
      eventSpec: {
        originMatches: ["vidwave.sbs", "vidwave.site"],
        readyEvent: "ready",
        playEvent: "play",
        pauseEvent: "pause",
        errorEvent: "error",
        timeEvent: "time",
        completeEvent: "complete"
      }
    });
    if (malId && malId > 0) {
      sources.push({
        id: "kai-mal",
        name: "VidWave Direct (MAL)",
        whiteLabelName: "Stream 4 (Direct Mirror)",
        providerId: "vidwave-kai",
        embedUrl: `${VIDWAVE_EMBED_HOST}/kai/mal/${malId}/${episode}/${kaiAudio}${qs ? `?${qs}` : ""}`,
        audio,
        priority: 5 - getProviderPenalty("kai-mal"),
        quality: "auto",
        iframeOptions: {
          allow: "fullscreen; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
          referrerPolicy: "strict-origin-when-cross-origin"
        },
        eventSpec: {
          originMatches: ["vidwave.sbs", "vidwave.site"],
          readyEvent: "ready",
          playEvent: "play",
          pauseEvent: "pause",
          errorEvent: "error",
          timeEvent: "time",
          completeEvent: "complete"
        }
      });
    }
    return sources;
  }
};
var VidWaveHindiAdapter = class {
  id = "vidwave-hindi";
  name = "VidWave Hindi Anime";
  async getSupportedLanguages(anilistId, animeRecord) {
    return isOfficialHindiAnime(anilistId, animeRecord?.status) ? ["hindi"] : [];
  }
  async checkAvailability(params) {
    if (params.audio !== "hindi") return false;
    return isOfficialHindiAnime(params.anilistId);
  }
  async getSources(params) {
    const { anilistId, episode, audio, autoplay = true, autoSkipIntro = true, time = 0 } = params;
    if (audio !== "hindi") return [];
    if (!isOfficialHindiAnime(anilistId)) return [];
    const buildEmbed = (srv) => {
      const query = new URLSearchParams({
        server: srv,
        time: String(time > 0 ? Math.floor(time) : 0),
        autoplay: autoplay ? "1" : "0",
        autoSkipIntro: autoSkipIntro ? "1" : "0",
        skipSec: "85"
      });
      return `${VIDWAVE_EMBED_HOST}/anime/hindi/${anilistId}/${episode}?${query.toString()}`;
    };
    return [
      {
        id: "hindi-main",
        name: "VidWave Hindi (Main Server)",
        whiteLabelName: "Stream 1 (Hindi Direct)",
        providerId: "vidwave-hindi",
        embedUrl: buildEmbed("main"),
        audio: "hindi",
        isDefault: true,
        priority: 10 - getProviderPenalty("hindi-main"),
        quality: "auto",
        iframeOptions: {
          allow: "autoplay; encrypted-media; fullscreen; picture-in-picture",
          referrerPolicy: "strict-origin-when-cross-origin"
        },
        eventSpec: {
          originMatches: ["vidwave.sbs", "vidwave.site"],
          readyEvent: "ready",
          playEvent: "play",
          pauseEvent: "pause",
          errorEvent: "error",
          timeEvent: "time",
          completeEvent: "complete"
        }
      },
      {
        id: "hindi-backup",
        name: "VidWave Hindi (Backup Server)",
        whiteLabelName: "Stream 2 (Hindi Mirror)",
        providerId: "vidwave-hindi",
        embedUrl: buildEmbed("backup"),
        audio: "hindi",
        priority: 8 - getProviderPenalty("hindi-backup"),
        quality: "auto",
        iframeOptions: {
          allow: "autoplay; encrypted-media; fullscreen; picture-in-picture",
          referrerPolicy: "strict-origin-when-cross-origin"
        },
        eventSpec: {
          originMatches: ["vidwave.sbs", "vidwave.site"],
          readyEvent: "ready",
          playEvent: "play",
          pauseEvent: "pause",
          errorEvent: "error",
          timeEvent: "time",
          completeEvent: "complete"
        }
      }
    ];
  }
};
var MegaPlayAdapter = class {
  id = "megaplay";
  name = "MegaPlay Stream";
  async getSupportedLanguages() {
    return ["sub", "dub"];
  }
  async checkAvailability(params) {
    return params.episode >= 1 && params.anilistId > 0;
  }
  async getSources(params) {
    const { anilistId, episode, audio } = params;
    if (audio === "hindi") return [];
    return [
      {
        id: "megaplay-prime",
        name: "MegaPlay Prime",
        whiteLabelName: "Stream 5 (Backup)",
        providerId: "megaplay",
        embedUrl: `https://megaplay.buzz/stream?id=${anilistId}&ep=${episode}&lang=${audio}`,
        audio,
        priority: 2 - getProviderPenalty("megaplay-prime"),
        quality: "auto",
        iframeOptions: {
          allow: "fullscreen; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
          referrerPolicy: "strict-origin-when-cross-origin"
        },
        eventSpec: {
          originMatches: ["megaplay.buzz"],
          readyEvent: "ready",
          playEvent: "play",
          pauseEvent: "pause",
          errorEvent: "error",
          timeEvent: "time",
          completeEvent: "ended"
        }
      }
    ];
  }
};
var StreamingEngine = class {
  static adapters = [
    new AniEmbedAdapter(),
    new AnimeEmbedAdapter(),
    new VidWaveAltAdapter(),
    new VidWaveHindiAdapter(),
    new MegaPlayAdapter()
  ];
  // In-memory cache for audio availability & server lookups
  static cache = /* @__PURE__ */ new Map();
  static CACHE_TTL_MS = 5 * 60 * 1e3;
  // 5 minutes
  /**
   * Verify audio language availability for a specific episode
   */
  static async getLanguageAvailability(params) {
    const { animeId, episode } = params;
    const anilistNum = parseInt(animeId, 10);
    const resolvedAnilistId = !isNaN(anilistNum) && anilistNum > 0 ? anilistNum : 16498;
    const cacheKey = `lang_avail_${resolvedAnilistId}_${episode}`;
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() < cached.expiry) {
      return cached.data;
    }
    let animeRecord = null;
    try {
      animeRecord = await prisma.anime.findUnique({
        where: { anilistId: resolvedAnilistId },
        select: { isHindiDubbed: true, isEnglishDubbed: true, format: true }
      });
    } catch {
    }
    const confirmedAudios = /* @__PURE__ */ new Set(["sub"]);
    if (animeRecord?.format !== "MUSIC") {
      confirmedAudios.add("dub");
    }
    if (isOfficialHindiAnime(resolvedAnilistId, animeRecord?.status)) {
      confirmedAudios.add("hindi");
    }
    const availableAudios = Array.from(confirmedAudios);
    const result = {
      animeId,
      anilistId: resolvedAnilistId,
      episode,
      availableAudios,
      languageStatus: {
        sub: "available",
        dub: confirmedAudios.has("dub") ? "available" : "unavailable",
        hindi: confirmedAudios.has("hindi") ? "available" : "unavailable"
      }
    };
    this.cache.set(cacheKey, { data: result, expiry: Date.now() + this.CACHE_TTL_MS });
    return result;
  }
  /**
   * Resolve all working stream sources for anime, episode, and audio
   */
  static async resolveStream(params) {
    const { animeId, episodeNumber, audio, server, time, autoplay, autoNext, autoSkipIntro } = params;
    const anilistNum = parseInt(animeId, 10);
    let resolvedAnilistId = !isNaN(anilistNum) && anilistNum > 0 ? anilistNum : 16498;
    let resolvedMalId = null;
    let animeRecord = null;
    try {
      animeRecord = await prisma.anime.findUnique({
        where: { anilistId: resolvedAnilistId },
        select: { id: true, anilistId: true, malId: true, isHindiDubbed: true, format: true, titleEnglish: true, titleRomaji: true }
      });
      if (animeRecord) {
        resolvedMalId = animeRecord.malId;
      }
    } catch {
    }
    if (!resolvedMalId) {
      try {
        const details = await AniListService.getDetails(resolvedAnilistId);
        if (details?.idMal) {
          resolvedMalId = details.idMal;
        }
      } catch {
      }
    }
    const langInfo = await this.getLanguageAvailability({
      animeId,
      episode: episodeNumber
    });
    if (audio === "hindi" && !langInfo.availableAudios.includes("hindi")) {
      return {
        available: false,
        embedUrl: "",
        provider: "DevilMotion Hindi Stream",
        audio: "hindi",
        availableAudios: langInfo.availableAudios,
        currentServer: "",
        servers: [],
        message: "Hindi Dub is currently unavailable for this episode.",
        iframeOptions: {
          allow: "fullscreen; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
          referrerPolicy: "strict-origin-when-cross-origin"
        },
        metadata: {
          anilistId: resolvedAnilistId,
          malId: resolvedMalId,
          episodeNumber,
          title: animeRecord?.titleEnglish || animeRecord?.titleRomaji || "Anime"
        }
      };
    }
    const activeAudio = audio;
    const allSourcePromises = this.adapters.map(
      (adapter) => adapter.getSources({
        anilistId: resolvedAnilistId,
        malId: resolvedMalId,
        episode: episodeNumber,
        audio: activeAudio,
        time,
        autoplay,
        autoNext,
        autoSkipIntro
      }).catch(() => [])
    );
    const sourceArrays = await Promise.all(allSourcePromises);
    const flattenedSources = sourceArrays.flat();
    flattenedSources.sort((a, b) => b.priority - a.priority);
    if (flattenedSources.length === 0) {
      return {
        available: false,
        embedUrl: "",
        provider: "DevilMotion Stream",
        audio: activeAudio,
        availableAudios: langInfo.availableAudios,
        currentServer: "",
        servers: [],
        message: activeAudio === "hindi" ? "Hindi Dub is currently unavailable for this episode." : "No working stream is currently available for this episode.",
        iframeOptions: {
          allow: "fullscreen; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
          referrerPolicy: "strict-origin-when-cross-origin"
        },
        metadata: {
          anilistId: resolvedAnilistId,
          malId: resolvedMalId,
          episodeNumber,
          title: animeRecord?.titleEnglish || animeRecord?.titleRomaji || "Anime"
        }
      };
    }
    let selected = flattenedSources.find((s) => s.id === server);
    if (!selected) {
      selected = flattenedSources[0];
    }
    return {
      available: true,
      embedUrl: selected.embedUrl,
      provider: selected.whiteLabelName,
      audio: activeAudio,
      availableAudios: langInfo.availableAudios,
      currentServer: selected.id,
      servers: flattenedSources,
      iframeOptions: selected.iframeOptions,
      metadata: {
        anilistId: resolvedAnilistId,
        malId: resolvedMalId,
        episodeNumber,
        title: animeRecord?.titleEnglish || animeRecord?.titleRomaji || "Anime"
      }
    };
  }
};

// server/routes/streamRoutes.ts
var streamRouter = Router3();
var VALID_AUDIOS = ["sub", "dub", "hindi"];
streamRouter.get("/:animeId/availability", cacheResponse(300), async (req, res) => {
  try {
    const rawId = sanitizeString(req.params.animeId, 100);
    const episode = sanitizeNumber(req.query.ep, 1, 5e3, 1);
    const result = await StreamingEngine.getLanguageAvailability({
      animeId: rawId,
      episode
    });
    return res.json({
      animeId: rawId,
      anilistId: result.anilistId,
      episode,
      availableAudios: result.availableAudios,
      languageStatus: result.languageStatus,
      hasHindi: result.availableAudios.includes("hindi"),
      hasDub: result.availableAudios.includes("dub"),
      hasSub: result.availableAudios.includes("sub")
    });
  } catch (error) {
    console.error("[Stream API] Availability check error:", error.message);
    return res.status(500).json({ error: "Failed to verify audio availability" });
  }
});
streamRouter.get("/:animeId/:episodeNumber", async (req, res) => {
  try {
    const animeId = sanitizeString(req.params.animeId, 100);
    const epNum = sanitizeNumber(req.params.episodeNumber, 1, 5e3, 1);
    if (!animeId) {
      return res.status(400).json({ error: "Valid anime identifier is required" });
    }
    const requestedAudio = req.query.audio || req.query.lang || "sub";
    const audioParam = VALID_AUDIOS.includes(requestedAudio) ? requestedAudio : "sub";
    const rawServer = req.query.server ? sanitizeString(req.query.server, 50) : void 0;
    const server = rawServer && /^[a-zA-Z0-9\-_]+$/.test(rawServer) ? rawServer : void 0;
    const rawTime = req.query.time ? parseFloat(String(req.query.time)) : void 0;
    const time = rawTime && !isNaN(rawTime) && rawTime >= 0 && rawTime < 1e5 ? rawTime : void 0;
    const autoplay = req.query.autoplay !== "false";
    const autoNext = req.query.autonext !== "false";
    const autoSkipIntro = req.query.autoSkipIntro !== "false";
    const streamResult = await StreamingEngine.resolveStream({
      animeId,
      episodeNumber: epNum,
      audio: audioParam,
      server,
      time,
      autoplay,
      autoNext,
      autoSkipIntro
    });
    return res.json({
      stream: streamResult,
      servers: streamResult.servers,
      iframeOptions: streamResult.iframeOptions
    });
  } catch (error) {
    console.error("[Stream API] Stream resolution error:", error.message);
    return res.status(500).json({ error: "Playback source is temporarily unavailable" });
  }
});
streamRouter.post("/report-failure", (req, res) => {
  const { serverId } = req.body || {};
  if (serverId && typeof serverId === "string") {
    reportProviderFailure(sanitizeString(serverId, 50));
  }
  return res.json({ status: "recorded" });
});

// server/routes/userRoutes.ts
import { Router as Router4 } from "express";
var userRouter = Router4();
userRouter.use(authenticateUser);
userRouter.get("/watchlist", async (req, res) => {
  try {
    const userId = req.user.id;
    const items = await prisma.watchlist.findMany({
      where: { userId },
      include: { anime: true },
      orderBy: { createdAt: "desc" }
    });
    return res.json({ watchlist: items.map((w) => w.anime) });
  } catch {
    return res.status(500).json({ error: "Unable to load watchlist." });
  }
});
userRouter.post("/watchlist", async (req, res) => {
  try {
    const userId = req.user.id;
    const animeId = sanitizeString(req.body?.animeId, 80);
    if (!animeId) {
      return res.status(400).json({ error: "animeId is required" });
    }
    const anilistNum = parseInt(animeId, 10);
    const anime = await prisma.anime.findFirst({
      where: isNaN(anilistNum) ? { id: animeId } : { OR: [{ id: animeId }, { anilistId: anilistNum }] }
    });
    if (!anime) {
      return res.status(404).json({ error: "Anime not found in registry" });
    }
    const item = await prisma.watchlist.upsert({
      where: {
        userId_animeId: {
          userId,
          animeId: anime.id
        }
      },
      update: {},
      create: {
        userId,
        animeId: anime.id
      },
      include: { anime: true }
    });
    return res.status(201).json({ item });
  } catch {
    return res.status(500).json({ error: "Unable to update watchlist." });
  }
});
userRouter.delete("/watchlist/:animeId", async (req, res) => {
  try {
    const userId = req.user.id;
    const animeId = sanitizeString(req.params.animeId, 80);
    if (!animeId) {
      return res.status(400).json({ error: "Invalid animeId" });
    }
    const anilistNum = parseInt(animeId, 10);
    const anime = await prisma.anime.findFirst({
      where: isNaN(anilistNum) ? { id: animeId } : { OR: [{ id: animeId }, { anilistId: anilistNum }] }
    });
    if (anime) {
      await prisma.watchlist.deleteMany({
        where: {
          userId,
          animeId: anime.id
        }
      });
    }
    return res.json({ success: true });
  } catch {
    return res.status(500).json({ error: "Unable to remove from watchlist." });
  }
});
userRouter.get("/history", async (req, res) => {
  try {
    const userId = req.user.id;
    const history = await prisma.watchHistory.findMany({
      where: { userId },
      include: { anime: true, episode: true },
      orderBy: { updatedAt: "desc" },
      take: 30
    });
    return res.json({ history });
  } catch {
    return res.status(500).json({ error: "Unable to load watch history." });
  }
});
userRouter.post("/history", async (req, res) => {
  try {
    const userId = req.user.id;
    const animeId = sanitizeString(req.body?.animeId, 80);
    if (!animeId) {
      return res.status(400).json({ error: "Valid animeId is required" });
    }
    const episodeNumber = sanitizeNumber(req.body?.episodeNumber, 1, 1e4, 1);
    const progressSeconds = sanitizeNumber(req.body?.progressSeconds, 0, 86400, 0);
    const durationSeconds = sanitizeNumber(req.body?.durationSeconds, 0, 86400, 0);
    const completed = Boolean(req.body?.completed);
    const anilistNum = parseInt(animeId, 10);
    const anime = await prisma.anime.findFirst({
      where: isNaN(anilistNum) ? { id: animeId } : { OR: [{ id: animeId }, { anilistId: anilistNum }] },
      include: { episodes: true }
    });
    if (!anime) {
      return res.status(404).json({ error: "Anime not found" });
    }
    const episode = anime.episodes.find((e) => e.episodeNumber === episodeNumber);
    const historyRecord = await prisma.watchHistory.upsert({
      where: {
        userId_animeId_episodeId: {
          userId,
          animeId: anime.id,
          episodeId: episode ? episode.id : "ep-default"
        }
      },
      update: {
        episodeNumber,
        progressSeconds: progressSeconds || 0,
        durationSeconds: durationSeconds || 0,
        completed: Boolean(completed),
        updatedAt: /* @__PURE__ */ new Date()
      },
      create: {
        userId,
        animeId: anime.id,
        episodeId: episode ? episode.id : "ep-default",
        episodeNumber,
        progressSeconds: progressSeconds || 0,
        durationSeconds: durationSeconds || 0,
        completed: Boolean(completed)
      }
    });
    return res.json({ history: historyRecord });
  } catch {
    return res.status(500).json({ error: "Unable to save watch history." });
  }
});

// server/routes/adminRoutes.ts
import { Router as Router5 } from "express";

// server/services/anikotoService.ts
import axios6 from "axios";
var ANIKOTO_API_BASE_URL = process.env.ANIKOTO_API_BASE_URL || "https://anikotoapi.site";
var AnikotoService = class {
  /**
   * Fetch Recently updated anime from Anikoto
   */
  static async getRecentAnime(page = 1, perPage = 20) {
    try {
      const response = await axios6.get(`${ANIKOTO_API_BASE_URL}/recent-anime`, {
        params: { page, per_page: perPage },
        timeout: 6e3
      });
      return response.data?.data || response.data?.items || response.data || [];
    } catch (error) {
      console.warn("Anikoto recent anime discovery unavailable or timed out:", error.message);
      return [];
    }
  }
  /**
   * Fetch series details & episode list from Anikoto
   */
  static async getSeriesDetails(seriesId) {
    try {
      const response = await axios6.get(`${ANIKOTO_API_BASE_URL}/series/${seriesId}`, {
        timeout: 6e3
      });
      return response.data?.data || response.data || null;
    } catch (error) {
      console.warn(`Anikoto series lookup for ID ${seriesId} failed:`, error.message);
      return null;
    }
  }
  /**
   * Match recent Anikoto anime and synchronize episode mappings
   */
  static async syncEpisodes() {
    let processed = 0;
    let mapped = 0;
    try {
      const recentList = await this.getRecentAnime(1, 15);
      if (!Array.isArray(recentList) || recentList.length === 0) {
        return { processed: 0, mapped: 0 };
      }
      let provider = await prisma.streamingProvider.findFirst({
        where: { providerName: "Anikoto" }
      });
      if (!provider) {
        provider = await prisma.streamingProvider.create({
          data: {
            providerName: "Anikoto",
            providerBaseUrl: ANIKOTO_API_BASE_URL,
            enabled: true
          }
        });
      }
      for (const item of recentList) {
        processed++;
        const title = item.title;
        if (!title) continue;
        const anime = await prisma.anime.findFirst({
          where: {
            OR: [
              { titleEnglish: { contains: title } },
              { titleRomaji: { contains: title } }
            ]
          }
        });
        if (!anime) continue;
        await prisma.providerAnimeMapping.upsert({
          where: {
            animeId_providerId: {
              animeId: anime.id,
              providerId: provider.id
            }
          },
          update: {
            providerAnimeId: String(item.id),
            mappingStatus: "VERIFIED",
            lastCheckedAt: /* @__PURE__ */ new Date()
          },
          create: {
            animeId: anime.id,
            providerId: provider.id,
            providerAnimeId: String(item.id),
            mappingStatus: "VERIFIED"
          }
        });
        const seriesDetails = await this.getSeriesDetails(item.id);
        if (seriesDetails && Array.isArray(seriesDetails.episodes)) {
          for (const ep of seriesDetails.episodes) {
            if (!ep.episode_number) continue;
            const episode = await prisma.episode.upsert({
              where: {
                animeId_episodeNumber: {
                  animeId: anime.id,
                  episodeNumber: ep.episode_number
                }
              },
              update: {
                episodeTitle: ep.title || void 0
              },
              create: {
                animeId: anime.id,
                episodeNumber: ep.episode_number,
                episodeTitle: ep.title || `Episode ${ep.episode_number}`,
                thumbnail: anime.bannerImage || anime.coverImage,
                metadataStatus: "AVAILABLE"
              }
            });
            if (ep.episode_embed_id || ep.sub_embed_url) {
              await prisma.episodeStream.upsert({
                where: {
                  episodeId_providerId_language: {
                    episodeId: episode.id,
                    providerId: provider.id,
                    language: "sub"
                  }
                },
                update: {
                  providerEpisodeId: ep.episode_embed_id || null,
                  embedUrl: ep.sub_embed_url || `https://megaplay.buzz/stream/s-2/${ep.episode_embed_id}/sub`,
                  availabilityStatus: "AVAILABLE",
                  lastCheckedAt: /* @__PURE__ */ new Date()
                },
                create: {
                  episodeId: episode.id,
                  providerId: provider.id,
                  providerEpisodeId: ep.episode_embed_id || null,
                  language: "sub",
                  embedUrl: ep.sub_embed_url || `https://megaplay.buzz/stream/s-2/${ep.episode_embed_id}/sub`,
                  availabilityStatus: "AVAILABLE"
                }
              });
              mapped++;
            }
          }
        }
      }
    } catch (err) {
      console.error("Anikoto sync error:", err.message);
    }
    return { processed, mapped };
  }
};

// server/services/syncEngine.ts
var SyncEngine = class {
  static recentIntervalTimer = null;
  static metadataIntervalTimer = null;
  static jikanIntervalTimer = null;
  /**
   * Run initial sync on server startup
   */
  static async start() {
    console.log("[SyncEngine] Initializing background synchronization workers...");
    this.runAniListSync("INITIAL_STARTUP").then(() => {
      this.runJikanEnrichmentSync("INITIAL_STARTUP").catch(
        (e) => console.warn("[SyncEngine] Initial Jikan enrichment warning:", e.message)
      );
    }).catch(
      (err) => console.warn("[SyncEngine] Initial AniList sync warning:", err.message)
    );
    this.runAnikotoSync("INITIAL_STARTUP").catch(
      (err) => console.warn("[SyncEngine] Initial Anikoto sync warning:", err.message)
    );
    this.runScheduleSync("INITIAL_STARTUP").catch(
      (err) => console.warn("[SyncEngine] Initial Schedule sync warning:", err.message)
    );
    const metadataMinutes = parseInt(process.env.SYNC_INTERVAL_METADATA || "360", 10);
    this.metadataIntervalTimer = setInterval(() => {
      this.runAniListSync("SCHEDULED_INTERVAL");
      this.runScheduleSync("SCHEDULED_INTERVAL");
    }, metadataMinutes * 60 * 1e3);
    const recentMinutes = parseInt(process.env.SYNC_INTERVAL_RECENT || "15", 10);
    this.recentIntervalTimer = setInterval(() => {
      this.runAnikotoSync("SCHEDULED_INTERVAL");
    }, recentMinutes * 60 * 1e3);
    this.jikanIntervalTimer = setInterval(() => {
      this.runJikanEnrichmentSync("SCHEDULED_INTERVAL");
    }, 60 * 60 * 1e3);
    console.log(
      `[SyncEngine] Workers active: AniList every ${metadataMinutes}m, Anikoto every ${recentMinutes}m, Jikan every 60m`
    );
  }
  /**
   * Stop workers cleanly
   */
  static stop() {
    if (this.metadataIntervalTimer) clearInterval(this.metadataIntervalTimer);
    if (this.recentIntervalTimer) clearInterval(this.recentIntervalTimer);
    if (this.jikanIntervalTimer) clearInterval(this.jikanIntervalTimer);
  }
  /**
   * Synchronize AniList metadata
   */
  static async runAniListSync(triggerType) {
    const syncLog = await prisma.syncLog.create({
      data: {
        syncType: "ANILIST_METADATA",
        status: "RUNNING",
        startedAt: /* @__PURE__ */ new Date()
      }
    });
    try {
      console.log(`[SyncEngine] Running AniList metadata sync (${triggerType})...`);
      const trending = await AniListService.getTrending(1, 15);
      await new Promise((r) => setTimeout(r, 400));
      const popular = await AniListService.getPopular(1, 15);
      await new Promise((r) => setTimeout(r, 400));
      const topRated = await AniListService.getTopRated(1, 15);
      await new Promise((r) => setTimeout(r, 400));
      const airing = await AniListService.getCurrentlyAiring(1, 15);
      const totalItems = trending.length + popular.length + topRated.length + airing.length;
      await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: {
          status: "SUCCESS",
          itemsProcessed: totalItems,
          itemsAdded: totalItems,
          completedAt: /* @__PURE__ */ new Date()
        }
      });
      console.log(`[SyncEngine] AniList metadata sync completed: ${totalItems} media processed.`);
      return { status: "SUCCESS", itemsProcessed: totalItems };
    } catch (error) {
      console.error("[SyncEngine] AniList sync failed:", error.message);
      await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: {
          status: "FAILED",
          errorMessage: error.message,
          completedAt: /* @__PURE__ */ new Date()
        }
      });
      throw error;
    }
  }
  /**
   * Synchronize Jikan enrichment (characters, voice actors, filler flags)
   */
  static async runJikanEnrichmentSync(triggerType) {
    const syncLog = await prisma.syncLog.create({
      data: {
        syncType: "JIKAN_ENRICHMENT",
        status: "RUNNING",
        startedAt: /* @__PURE__ */ new Date()
      }
    });
    try {
      console.log(`[SyncEngine] Running Jikan enrichment sync (${triggerType})...`);
      const candidateAnime = await prisma.anime.findMany({
        where: {
          malId: { not: null },
          characters: { none: {} }
        },
        take: 10,
        orderBy: { popularity: "desc" }
      });
      let enrichedCount = 0;
      for (const anime of candidateAnime) {
        try {
          await AnimeAggregationService.enrichDbAnimeWithJikan(anime.id);
          enrichedCount++;
        } catch (err) {
          console.warn(`[SyncEngine] Jikan enrichment failed for ${anime.titleEnglish}: ${err.message}`);
        }
      }
      await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: {
          status: "SUCCESS",
          itemsProcessed: candidateAnime.length,
          itemsUpdated: enrichedCount,
          completedAt: /* @__PURE__ */ new Date()
        }
      });
      console.log(`[SyncEngine] Jikan enrichment sync completed: ${enrichedCount} anime enriched.`);
      return { status: "SUCCESS", candidateCount: candidateAnime.length, enrichedCount };
    } catch (error) {
      console.error("[SyncEngine] Jikan enrichment failed:", error.message);
      await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: {
          status: "FAILED",
          errorMessage: error.message,
          completedAt: /* @__PURE__ */ new Date()
        }
      });
      throw error;
    }
  }
  /**
   * Synchronize Airing Schedules
   */
  static async runScheduleSync(triggerType) {
    const syncLog = await prisma.syncLog.create({
      data: {
        syncType: "SCHEDULE_SYNC",
        status: "RUNNING",
        startedAt: /* @__PURE__ */ new Date()
      }
    });
    try {
      console.log(`[SyncEngine] Running Schedule sync (${triggerType})...`);
      const now = Math.floor(Date.now() / 1e3);
      const startOfWeek = now - 86400 * 2;
      const endOfWeek = now + 86400 * 5;
      const schedules = await AniListService.getWeeklySchedule(startOfWeek, endOfWeek);
      let savedCount = 0;
      for (const item of schedules) {
        if (!item.media?.id) continue;
        const anime = await prisma.anime.findUnique({
          where: { anilistId: item.media.id }
        });
        if (anime) {
          await prisma.airingSchedule.upsert({
            where: {
              animeId_episodeNumber: {
                animeId: anime.id,
                episodeNumber: item.episode
              }
            },
            update: {
              airingAt: new Date(item.airingAt * 1e3),
              timeUntilAiring: item.timeUntilAiring,
              lastCheckedAt: /* @__PURE__ */ new Date()
            },
            create: {
              animeId: anime.id,
              episodeNumber: item.episode,
              airingAt: new Date(item.airingAt * 1e3),
              timeUntilAiring: item.timeUntilAiring,
              source: "ANILIST"
            }
          });
          savedCount++;
        }
      }
      await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: {
          status: "SUCCESS",
          itemsProcessed: schedules.length,
          itemsAdded: savedCount,
          completedAt: /* @__PURE__ */ new Date()
        }
      });
      console.log(`[SyncEngine] Schedule sync completed: ${savedCount} schedules saved.`);
      return { status: "SUCCESS", schedulesCount: schedules.length, savedCount };
    } catch (error) {
      console.error("[SyncEngine] Schedule sync failed:", error.message);
      await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: {
          status: "FAILED",
          errorMessage: error.message,
          completedAt: /* @__PURE__ */ new Date()
        }
      });
      throw error;
    }
  }
  /**
   * Synchronize Anikoto episode mappings
   */
  static async runAnikotoSync(triggerType) {
    const syncLog = await prisma.syncLog.create({
      data: {
        syncType: "ANIKOTO_EPISODES",
        status: "RUNNING",
        startedAt: /* @__PURE__ */ new Date()
      }
    });
    try {
      console.log(`[SyncEngine] Running Anikoto episode sync (${triggerType})...`);
      const { processed, mapped } = await AnikotoService.syncEpisodes();
      await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: {
          status: "SUCCESS",
          itemsProcessed: processed,
          itemsAdded: mapped,
          completedAt: /* @__PURE__ */ new Date()
        }
      });
      console.log(`[SyncEngine] Anikoto sync completed: ${processed} processed, ${mapped} mapped.`);
      return { status: "SUCCESS", processed, mapped };
    } catch (error) {
      console.error("[SyncEngine] Anikoto sync failed:", error.message);
      await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: {
          status: "FAILED",
          errorMessage: error.message,
          completedAt: /* @__PURE__ */ new Date()
        }
      });
      throw error;
    }
  }
};

// server/routes/adminRoutes.ts
var adminRouter = Router5();
adminRouter.use(authRateLimiter);
adminRouter.use(authenticateUser);
adminRouter.use(requireAdmin);
adminRouter.get("/stats", async (req, res) => {
  try {
    const [
      totalAnime,
      totalEpisodes,
      totalStreams,
      totalUsers,
      recentSyncLogs,
      providers
    ] = await Promise.all([
      prisma.anime.count(),
      prisma.episode.count(),
      prisma.episodeStream.count(),
      prisma.user.count(),
      prisma.syncLog.findMany({
        take: 10,
        orderBy: { startedAt: "desc" }
      }),
      prisma.streamingProvider.findMany({
        include: {
          _count: {
            select: { episodeStreams: true, animeMappings: true }
          }
        }
      })
    ]);
    return res.json({
      stats: {
        totalAnime,
        totalEpisodes,
        totalStreams,
        totalUsers
      },
      providers,
      recentSyncLogs
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});
adminRouter.post("/sync/anilist", async (req, res) => {
  try {
    const result = await SyncEngine.runAniListSync("ADMIN_MANUAL_TRIGGER");
    invalidateCache();
    return res.json({ success: true, result });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});
adminRouter.post("/sync/anikoto", async (req, res) => {
  try {
    const result = await SyncEngine.runAnikotoSync("ADMIN_MANUAL_TRIGGER");
    invalidateCache();
    return res.json({ success: true, result });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});
adminRouter.post("/sync/jikan", async (req, res) => {
  try {
    const result = await SyncEngine.runJikanEnrichmentSync("ADMIN_MANUAL_TRIGGER");
    invalidateCache();
    return res.json({ success: true, result });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});
adminRouter.post("/sync/schedule", async (req, res) => {
  try {
    const result = await SyncEngine.runScheduleSync("ADMIN_MANUAL_TRIGGER");
    invalidateCache();
    return res.json({ success: true, result });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});
adminRouter.get("/sync-logs", async (req, res) => {
  try {
    const logs = await prisma.syncLog.findMany({
      take: 50,
      orderBy: { startedAt: "desc" }
    });
    return res.json({ logs });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});
adminRouter.get("/mappings", async (req, res) => {
  try {
    const anime = await prisma.anime.findMany({
      take: 30,
      orderBy: { updatedAt: "desc" },
      include: {
        episodes: {
          take: 5,
          include: {
            episodeStreams: true
          }
        },
        providerMappings: {
          include: { provider: true }
        }
      }
    });
    const statusReport = anime.map((a) => {
      const totalEp = a.episodes.length;
      const mappedStreams = a.episodes.flatMap((e) => e.episodeStreams).length;
      let mappingStatus = "METADATA_ONLY";
      if (mappedStreams > 0) mappingStatus = "AVAILABLE";
      else if (a.providerMappings.length > 0) mappingStatus = "WAITING_FOR_EPISODES";
      return {
        id: a.id,
        anilistId: a.anilistId,
        title: a.titleEnglish,
        format: a.format,
        totalEpisodes: a.totalEpisodes,
        cachedEpisodes: totalEp,
        mappedStreams,
        status: mappingStatus,
        lastUpdated: a.updatedAt
      };
    });
    return res.json({ mappings: statusReport });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});
adminRouter.patch("/providers/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { enabled } = req.body;
    const updated = await prisma.streamingProvider.update({
      where: { id },
      data: { enabled: Boolean(enabled) }
    });
    return res.json({ provider: updated });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// server/routes/ratingRoutes.ts
import { Router as Router6 } from "express";

// server/services/ratingService.ts
var VALID_ID_REGEX = /^[a-zA-Z0-9:_-]+$/;
function validateAnimeId(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim();
  if (cleaned.length < 1 || cleaned.length > 40 || !VALID_ID_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}
function validateEpisodeId(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim();
  if (cleaned.length < 3 || cleaned.length > 80 || !VALID_ID_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}
function validateRatingValue(raw) {
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 1 || raw > 5) {
    return null;
  }
  return raw;
}
var RatingService = class {
  static aggregateCache = /* @__PURE__ */ new Map();
  static AGGREGATE_TTL_MS = 30 * 1e3;
  static isReady() {
    return SupabaseService.isConfigured();
  }
  static getStatusFlags() {
    const configured = SupabaseService.isConfigured();
    return {
      supabaseConfigured: configured,
      authMode: "supabase-uuid",
      ready: configured
    };
  }
  static async fetchAggregates(episodeId, bypassCache = false) {
    if (!bypassCache) {
      const cached = this.aggregateCache.get(episodeId);
      if (cached && cached.expiresAt > Date.now()) {
        return {
          averageRating: cached.averageRating,
          totalRatings: cached.totalRatings,
          hasRatings: cached.hasRatings
        };
      }
    }
    const supabase = SupabaseService.getAdminClient();
    const { data, error } = await supabase.rpc("get_episode_rating_stats", {
      p_episode_id: episodeId
    });
    let totalRatings = 0;
    let hasRatings = false;
    let averageRating = null;
    if (error) {
      const { data: rows, error: rowsErr } = await supabase.from("episode_ratings").select("rating").eq("episode_id", episodeId);
      if (rowsErr) throw rowsErr;
      const validRows = Array.isArray(rows) ? rows : [];
      totalRatings = validRows.length;
      hasRatings = totalRatings > 0;
      if (hasRatings) {
        const sum = validRows.reduce((acc, r) => acc + Number(r.rating || 0), 0);
        averageRating = Math.round(sum / totalRatings * 10) / 10;
      }
    } else {
      const row = Array.isArray(data) ? data[0] : data;
      totalRatings = Number(row?.total_ratings || 0);
      hasRatings = totalRatings > 0;
      const avgRaw = row?.average_rating;
      averageRating = hasRatings && avgRaw !== null && avgRaw !== void 0 ? Math.round(Number(avgRaw) * 10) / 10 : null;
    }
    this.aggregateCache.set(episodeId, {
      averageRating,
      totalRatings,
      hasRatings,
      expiresAt: Date.now() + this.AGGREGATE_TTL_MS
    });
    return { averageRating, totalRatings, hasRatings };
  }
  static async getUserEpisodeRating(episodeId, userId) {
    const supabase = SupabaseService.getAdminClient();
    const { data, error } = await supabase.from("episode_ratings").select("rating").eq("episode_id", episodeId).eq("user_id", userId).limit(1).maybeSingle();
    if (error) throw error;
    return data?.rating ? Number(data.rating) : null;
  }
  /**
   * Public GET statistics handler (returns viewer's own selection only if authenticated via UUID)
   */
  static async getEpisodeStats(episodeIdRaw, userId = null) {
    const episodeId = validateEpisodeId(episodeIdRaw);
    if (!episodeId) {
      return {
        status: 400,
        body: { error: "Valid episodeId query parameter is required.", code: "INVALID_EPISODE_ID" }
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
          unavailable: true
        }
      };
    }
    try {
      const [agg, userRating] = await Promise.all([
        this.fetchAggregates(episodeId, false),
        userId ? this.getUserEpisodeRating(episodeId, userId) : Promise.resolve(null)
      ]);
      return {
        status: 200,
        body: {
          episodeId,
          averageRating: agg.averageRating,
          totalRatings: agg.totalRatings,
          hasRatings: agg.hasRatings,
          userHasRated: userRating !== null,
          userRating
        }
      };
    } catch (err) {
      console.warn("[RatingService] Failed to load episode stats:", err?.message || "Supabase error");
      return {
        status: 200,
        body: {
          episodeId,
          averageRating: null,
          totalRatings: 0,
          hasRatings: false,
          userHasRated: false,
          userRating: null,
          unavailable: true
        }
      };
    }
  }
  /**
   * Authenticated user-UUID atomic episode rating submission
   */
  static async submitRating(payload, userId) {
    if (!userId) {
      return {
        status: 401,
        body: { success: false, code: "AUTH_REQUIRED", message: "Sign in required to rate this episode." }
      };
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return {
        status: 400,
        body: { success: false, code: "INVALID_PAYLOAD", message: "Invalid JSON request body." }
      };
    }
    const body = payload;
    const animeId = validateAnimeId(body.animeId);
    if (!animeId) {
      return {
        status: 400,
        body: { success: false, code: "INVALID_ANIME_ID", message: "Valid animeId is required." }
      };
    }
    const episodeId = validateEpisodeId(body.episodeId);
    if (!episodeId) {
      return {
        status: 400,
        body: { success: false, code: "INVALID_EPISODE_ID", message: "Valid episodeId is required." }
      };
    }
    const rating = validateRatingValue(body.rating);
    if (rating === null) {
      return {
        status: 400,
        body: { success: false, code: "INVALID_RATING", message: "Rating must be an integer between 1 and 5." }
      };
    }
    if (!this.isReady()) {
      return {
        status: 503,
        body: {
          success: false,
          code: "SERVICE_UNAVAILABLE",
          message: "Episode rating service is temporarily unavailable."
        }
      };
    }
    try {
      const supabase = SupabaseService.getAdminClient();
      const existingRating = await this.getUserEpisodeRating(episodeId, userId);
      if (existingRating !== null) {
        const { error: updateErr } = await supabase.from("episode_ratings").update({ rating }).eq("episode_id", episodeId).eq("user_id", userId);
        if (updateErr) throw updateErr;
      } else {
        const { error: insertError } = await supabase.from("episode_ratings").insert({
          anime_id: animeId,
          episode_id: episodeId,
          user_id: userId,
          rating
        });
        if (insertError) {
          if (insertError.code === "23505") {
            await supabase.from("episode_ratings").update({ rating }).eq("episode_id", episodeId).eq("user_id", userId);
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
          message: existingRating !== null ? "Episode rating updated" : "Rating submitted successfully",
          episodeId,
          averageRating: updatedStats.averageRating,
          totalRatings: updatedStats.totalRatings,
          hasRatings: updatedStats.hasRatings,
          userHasRated: true,
          userRating: rating
        }
      };
    } catch (err) {
      console.error("[RatingService] Unexpected error:", err?.message || "Unknown error");
      return {
        status: 500,
        body: {
          success: false,
          code: "SERVER_ERROR",
          message: "Unable to submit rating right now. Please try again later."
        }
      };
    }
  }
};

// server/routes/ratingRoutes.ts
var ratingRouter = Router6();
var submitWindowMs = 10 * 60 * 1e3;
var submitMaxRequests = 30;
var submitRateStore = /* @__PURE__ */ new Map();
var ratingGc = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of submitRateStore.entries()) {
    if (now > v.resetTime) submitRateStore.delete(k);
  }
}, 6e4);
if (ratingGc.unref) ratingGc.unref();
async function extractUserId(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  const user = await SupabaseService.verifyUserToken(header.slice(7).trim());
  return user?.id || null;
}
async function requireAuthenticatedUser(req, res, next) {
  const userId = await extractUserId(req);
  if (!userId) {
    return res.status(401).json({
      success: false,
      code: "AUTH_REQUIRED",
      message: "Please sign in to rate this episode."
    });
  }
  req.supabaseUserId = userId;
  next();
}
function userRatingRateLimiter(req, res, next) {
  const userId = String(req.supabaseUserId || "");
  if (!userId) {
    return res.status(401).json({ success: false, code: "AUTH_REQUIRED", message: "Authentication required." });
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
  const resetSeconds = Math.ceil((rec.resetTime - now) / 1e3);
  res.setHeader("X-RateLimit-Limit", submitMaxRequests);
  res.setHeader("X-RateLimit-Remaining", remaining);
  res.setHeader("X-RateLimit-Reset", resetSeconds);
  if (rec.count > submitMaxRequests) {
    res.setHeader("Retry-After", resetSeconds);
    return res.status(429).json({
      success: false,
      code: "RATE_LIMITED",
      message: "You are submitting ratings too quickly. Please wait a moment."
    });
  }
  next();
}
ratingRouter.get("/", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  const userId = await extractUserId(req);
  const result = await RatingService.getEpisodeStats(req.query.episodeId, userId);
  return res.status(result.status).json(result.body);
});
ratingRouter.post("/", requireAuthenticatedUser, userRatingRateLimiter, async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  const userId = String(req.supabaseUserId || "");
  const result = await RatingService.submitRating(req.body, userId);
  return res.status(result.status).json(result.body);
});

// server/routes/communityRoutes.ts
import { Router as Router7 } from "express";
var communityRouter = Router7();
var VALID_ANIME_ID = /^[a-zA-Z0-9:_-]{1,40}$/;
var VALID_EPISODE_ID = /^[a-zA-Z0-9:_-]{3,80}$/;
var VALID_USERNAME = /^[a-zA-Z0-9_]{3,20}$/;
var FRESH_SIGNUP_WINDOW_MS = 90 * 1e3;
var ProfileDeletedError = class extends Error {
  status = 401;
  code = "PROFILE_DELETED";
  constructor() {
    super("Your account profile was removed. Please sign up again to continue.");
  }
};
function sendCommunityError(res, err, fallbackStatus, fallbackMessage) {
  if (err instanceof ProfileDeletedError) {
    return res.status(401).json({
      success: false,
      code: err.code,
      error: err.message
    });
  }
  return res.status(fallbackStatus).json({ success: false, error: fallbackMessage });
}
var DEFAULT_PROFILE_SETTINGS = {
  autoNext: true,
  autoPlay: true,
  autoSkipIntro: true,
  enableDub: true,
  playOriginalAudio: true,
  titleLanguage: "en",
  showCommentsAtHome: false,
  publicWatchlist: true,
  publicActivities: true,
  publicFriendsList: true,
  publicFrames: true,
  avatarFrame: "none"
};
function resolveAvatarFrame(rawFrame, isPremium, fallback = "none") {
  if (!isPremium) return "none";
  if (typeof rawFrame === "string" && VALID_AVATAR_FRAMES.has(rawFrame)) {
    return rawFrame;
  }
  return fallback !== "none" ? fallback : "royal_gold";
}
function sanitizeProfileSettings(raw, base = DEFAULT_PROFILE_SETTINGS, isPremium = false) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    autoNext: typeof src.autoNext === "boolean" ? src.autoNext : base.autoNext,
    autoPlay: typeof src.autoPlay === "boolean" ? src.autoPlay : base.autoPlay,
    autoSkipIntro: typeof src.autoSkipIntro === "boolean" ? src.autoSkipIntro : base.autoSkipIntro,
    enableDub: typeof src.enableDub === "boolean" ? src.enableDub : base.enableDub,
    playOriginalAudio: typeof src.playOriginalAudio === "boolean" ? src.playOriginalAudio : base.playOriginalAudio,
    titleLanguage: src.titleLanguage === "jp" ? "jp" : src.titleLanguage === "en" ? "en" : base.titleLanguage,
    showCommentsAtHome: typeof src.showCommentsAtHome === "boolean" ? src.showCommentsAtHome : base.showCommentsAtHome,
    publicWatchlist: typeof src.publicWatchlist === "boolean" ? src.publicWatchlist : base.publicWatchlist,
    publicActivities: typeof src.publicActivities === "boolean" ? src.publicActivities : base.publicActivities,
    publicFriendsList: typeof src.publicFriendsList === "boolean" ? src.publicFriendsList : base.publicFriendsList,
    publicFrames: typeof src.publicFrames === "boolean" ? src.publicFrames : base.publicFrames,
    avatarFrame: resolveAvatarFrame(src.avatarFrame, isPremium, base.avatarFrame)
  };
}
var userRateBuckets = {
  comment: /* @__PURE__ */ new Map(),
  voteOrReaction: /* @__PURE__ */ new Map(),
  report: /* @__PURE__ */ new Map()
};
var communityGc = setInterval(() => {
  const now = Date.now();
  for (const store of Object.values(userRateBuckets)) {
    for (const [k, v] of store.entries()) {
      if (now > v.resetAt) store.delete(k);
    }
  }
}, 6e4);
if (communityGc.unref) communityGc.unref();
function createUserRateLimiter(options) {
  return (req, res, next) => {
    const user = req.supabaseUser;
    if (!user?.id) {
      return res.status(401).json({ success: false, code: "AUTH_REQUIRED", error: "Sign in required." });
    }
    const store = userRateBuckets[options.bucket];
    const now = Date.now();
    let entry = store.get(user.id);
    if (entry && options.minIntervalMs && now - entry.lastActionAt < options.minIntervalMs) {
      return res.status(429).json({
        success: false,
        code: "SPAM_COOLDOWN",
        error: "You are acting too quickly. Please wait a few seconds before posting again."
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
        code: "RATE_LIMITED",
        error: options.message
      });
    }
    next();
  };
}
var commentWriteLimiter = createUserRateLimiter({
  bucket: "comment",
  windowMs: 5 * 60 * 1e3,
  max: 20,
  minIntervalMs: 2500,
  message: "Comment limit reached temporarily. Please wait a few minutes."
});
var interactionLimiter = createUserRateLimiter({
  bucket: "voteOrReaction",
  windowMs: 2 * 60 * 1e3,
  max: 80,
  message: "Too many rapid reactions. Please slow down briefly."
});
var reportLimiter = createUserRateLimiter({
  bucket: "report",
  windowMs: 10 * 60 * 1e3,
  max: 12,
  message: "Report rate limit reached. Please wait before submitting more reports."
});
async function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ success: false, code: "AUTH_REQUIRED", error: "Authentication required." });
  }
  const token = header.slice(7).trim();
  const user = await SupabaseService.verifyUserToken(token);
  if (!user) {
    return res.status(401).json({ success: false, code: "SESSION_EXPIRED", error: "Session expired. Please sign in again." });
  }
  req.supabaseUser = user;
  next();
}
async function optionalAuth(req, _res, next) {
  const header = req.headers.authorization;
  if (header && header.startsWith("Bearer ")) {
    const token = header.slice(7).trim();
    const user = await SupabaseService.verifyUserToken(token);
    if (user) {
      req.supabaseUser = user;
    }
  }
  next();
}
async function requireModerator(req, res, next) {
  const user = req.supabaseUser;
  if (!user?.id) {
    return res.status(401).json({ success: false, code: "AUTH_REQUIRED", error: "Authentication required." });
  }
  try {
    if (isVerifiedPrivilegedGoogleUser(user)) {
      await ensureProfileExists(user);
      req.moderatorRole = "admin";
      return next();
    }
    const admin = SupabaseService.getAdminClient();
    const { data: profile, error } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (error || !profile || !["admin", "moderator"].includes(profile.role)) {
      return res.status(403).json({
        success: false,
        code: "FORBIDDEN",
        error: "Moderator or Administrator privileges required."
      });
    }
    req.moderatorRole = profile.role;
    next();
  } catch {
    return res.status(500).json({ success: false, error: "Failed to verify moderation privileges." });
  }
}
async function ensureProfileExists(user) {
  const admin = SupabaseService.getAdminClient();
  const isAdminGoogle = isVerifiedPrivilegedGoogleUser(user);
  const isPremiumGoogle = isVerifiedPremiumGoogleUser(user);
  let existingRes = await admin.from("profiles").select("id, username, display_name, avatar_url, role, is_premium, premium_tier, settings, created_at").eq("id", user.id).maybeSingle();
  if (existingRes.error && (existingRes.error.message?.includes("is_premium") || existingRes.error.message?.includes("settings"))) {
    existingRes = await admin.from("profiles").select("id, username, display_name, avatar_url, role, created_at").eq("id", user.id).maybeSingle();
  }
  if (existingRes.data) {
    const row2 = existingRes.data;
    const expectedRole = isAdminGoogle ? "admin" : row2.role;
    const expectedPremium = isPremiumGoogle;
    const expectedTier = isPremiumGoogle ? PRIVILEGED_PREMIUM_TIER : null;
    if (isAdminGoogle && row2.role !== "admin" || row2.is_premium !== expectedPremium || row2.premium_tier !== expectedTier) {
      await admin.from("profiles").update({
        role: expectedRole,
        is_premium: expectedPremium,
        premium_tier: expectedTier
      }).eq("id", user.id).then(
        () => {
        },
        () => {
        }
      );
    }
    const sanitizedSettings = sanitizeProfileSettings(row2.settings, DEFAULT_PROFILE_SETTINGS, isPremiumGoogle);
    return {
      id: row2.id,
      username: row2.username,
      display_name: row2.display_name,
      avatar_url: row2.avatar_url,
      role: expectedRole,
      is_premium: isPremiumGoogle,
      premium_tier: expectedTier,
      settings: sanitizedSettings,
      created_at: row2.created_at
    };
  }
  const createdMs = new Date(user.created_at || 0).getTime();
  const lastSignInMs = new Date(user.last_sign_in_at || 0).getTime();
  const isFreshAuthSession = Number.isFinite(createdMs) && Date.now() - createdMs < FRESH_SIGNUP_WINDOW_MS || Number.isFinite(lastSignInMs) && Date.now() - lastSignInMs < FRESH_SIGNUP_WINDOW_MS;
  if (!isFreshAuthSession) {
    await admin.auth.admin.deleteUser(user.id).catch(() => {
    });
    throw new ProfileDeletedError();
  }
  const meta = user.user_metadata || {};
  const rawDisplay = String(
    meta.full_name || meta.name || meta.user_name || meta.preferred_username || user.email?.split("@")[0] || "Slayer"
  ).trim().slice(0, 40) || "DevilSlayer";
  const baseSlug = String(
    meta.preferred_username || meta.user_name || user.email?.split("@")[0] || "slayer"
  ).toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 12);
  const safeSlug = baseSlug.length >= 3 ? baseSlug : "slayer";
  const uniqueSuffix = String(user.id).replace(/-/g, "").slice(0, 6);
  const candidateUsername = `${safeSlug}_${uniqueSuffix}`.slice(0, 20);
  const avatarUrl = meta.avatar_url || meta.picture || null;
  const initialRole = isAdminGoogle ? "admin" : "user";
  const initialTier = isPremiumGoogle ? PRIVILEGED_PREMIUM_TIER : null;
  let createdRes = await admin.from("profiles").upsert(
    {
      id: user.id,
      username: candidateUsername,
      display_name: rawDisplay,
      avatar_url: avatarUrl,
      role: initialRole,
      is_premium: isPremiumGoogle,
      premium_tier: initialTier
    },
    { onConflict: "id" }
  ).select("id, username, display_name, avatar_url, role, is_premium, premium_tier, settings, created_at").single();
  if (createdRes.error && (createdRes.error.message?.includes("is_premium") || createdRes.error.message?.includes("settings"))) {
    createdRes = await admin.from("profiles").upsert(
      {
        id: user.id,
        username: candidateUsername,
        display_name: rawDisplay,
        avatar_url: avatarUrl,
        role: initialRole
      },
      { onConflict: "id" }
    ).select("id, username, display_name, avatar_url, role, created_at").single();
  }
  if (!createdRes.data) return null;
  const row = createdRes.data;
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    role: isAdminGoogle ? "admin" : row.role,
    is_premium: isPremiumGoogle,
    premium_tier: initialTier,
    settings: sanitizeProfileSettings(row.settings, DEFAULT_PROFILE_SETTINGS, isPremiumGoogle),
    created_at: row.created_at
  };
}
communityRouter.get("/config", (_req, res) => {
  res.setHeader("Cache-Control", "public, max-age=300");
  const cfg = SupabaseService.getPublicConfig();
  return res.json(cfg);
});
communityRouter.get("/profile", requireAuth, async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!SupabaseService.isConfigured()) {
    return res.status(503).json({ success: false, error: "Supabase not configured." });
  }
  try {
    const profile = await ensureProfileExists(req.supabaseUser);
    return res.json({ success: true, profile });
  } catch (err) {
    console.warn("[Community] Profile fetch error:", err?.message);
    return sendCommunityError(res, err, 500, "Failed to load profile.");
  }
});
communityRouter.patch("/profile", requireAuth, async (req, res) => {
  if (!SupabaseService.isConfigured()) {
    return res.status(503).json({ success: false, error: "Supabase not configured." });
  }
  try {
    const user = req.supabaseUser;
    const currentProfile = await ensureProfileExists(user);
    const updates = {};
    if (req.body.username !== void 0) {
      const username = sanitizeString(req.body.username, 20);
      if (!VALID_USERNAME.test(username)) {
        return res.status(400).json({
          success: false,
          code: "INVALID_USERNAME",
          error: "Username must be 3-20 characters (letters, numbers, and underscores only)."
        });
      }
      updates.username = username;
    }
    if (req.body.displayName !== void 0) {
      const displayName = sanitizeString(req.body.displayName, 40);
      updates.display_name = displayName || null;
    }
    if (req.body.avatarUrl !== void 0) {
      const avatarRaw = req.body.avatarUrl === null ? "" : sanitizeString(req.body.avatarUrl, 500);
      if (avatarRaw && !/^https:\/\/.+/i.test(avatarRaw)) {
        return res.status(400).json({
          success: false,
          code: "INVALID_AVATAR_URL",
          error: "Avatar URL must start with https:// or be empty."
        });
      }
      updates.avatar_url = avatarRaw || null;
    }
    const isAdminGoogle = isVerifiedPrivilegedGoogleUser(user);
    const isPremiumGoogle = isVerifiedPremiumGoogleUser(user);
    if (req.body.settings !== void 0 && typeof req.body.settings === "object" && req.body.settings !== null) {
      updates.settings = sanitizeProfileSettings(
        req.body.settings,
        currentProfile?.settings || DEFAULT_PROFILE_SETTINGS,
        isPremiumGoogle
      );
    }
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ success: false, error: "No valid profile fields provided." });
    }
    const admin = SupabaseService.getAdminClient();
    let updateRes = await admin.from("profiles").update(updates).eq("id", user.id).select("id, username, display_name, avatar_url, role, is_premium, premium_tier, settings, created_at").single();
    if (updateRes.error && (updateRes.error.message?.includes("is_premium") || updateRes.error.message?.includes("settings"))) {
      const fallbackUpdates = { ...updates };
      if (updateRes.error.message?.includes("settings")) {
        delete fallbackUpdates.settings;
      }
      if (Object.keys(fallbackUpdates).length > 0) {
        updateRes = await admin.from("profiles").update(fallbackUpdates).eq("id", user.id).select("id, username, display_name, avatar_url, role, created_at").single();
      } else {
        return res.json({
          success: true,
          profile: {
            ...currentProfile,
            is_premium: isPremiumGoogle,
            premium_tier: isPremiumGoogle ? PRIVILEGED_PREMIUM_TIER : null,
            settings: updates.settings || DEFAULT_PROFILE_SETTINGS
          }
        });
      }
    }
    if (updateRes.error) {
      if (updateRes.error.code === "23505") {
        return res.status(409).json({
          success: false,
          code: "USERNAME_TAKEN",
          error: "This username is already taken. Please choose another."
        });
      }
      return res.status(400).json({ success: false, error: "Could not update profile." });
    }
    return res.json({
      success: true,
      profile: {
        ...updateRes.data,
        role: isAdminGoogle ? "admin" : updateRes.data?.role,
        is_premium: isPremiumGoogle,
        premium_tier: isPremiumGoogle ? PRIVILEGED_PREMIUM_TIER : null,
        settings: sanitizeProfileSettings(
          updateRes.data?.settings || updates.settings,
          DEFAULT_PROFILE_SETTINGS,
          isPremiumGoogle
        )
      }
    });
  } catch (err) {
    console.warn("[Community] Profile update error:", err?.message);
    return sendCommunityError(res, err, 500, "Profile update failed.");
  }
});
async function buildReactionSummary(scope, targetId, viewerId) {
  const admin = SupabaseService.getAdminClient();
  const rpcName = scope === "episode" ? "get_episode_reaction_summary" : "get_anime_reaction_summary";
  const rpcArgs = scope === "episode" ? { p_episode_id: targetId, p_viewer_id: viewerId || null } : { p_anime_id: targetId, p_viewer_id: viewerId || null };
  const { data, error } = await admin.rpc(rpcName, rpcArgs);
  if (error) throw error;
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let userReaction = null;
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
  return scope === "episode" ? { episodeId: targetId, counts, userReaction, total } : { animeId: targetId, counts, userReaction, total };
}
async function handleToggleReaction(scope, targetId, rawReaction, user) {
  await ensureProfileExists(user);
  const admin = SupabaseService.getAdminClient();
  const table = scope === "episode" ? "episode_reactions" : "anime_reactions";
  const idColumn = scope === "episode" ? "episode_id" : "anime_id";
  const conflictTarget = scope === "episode" ? "episode_id,user_id" : "anime_id,user_id";
  const { data: existing } = await admin.from(table).select("reaction").eq("user_id", user.id).eq(idColumn, targetId).maybeSingle();
  const wantRemove = rawReaction === null || rawReaction === 0;
  const code = Number(rawReaction);
  if (!wantRemove && (!Number.isInteger(code) || code < 1 || code > 5)) {
    return { status: 400, body: { success: false, error: "Reaction must be an integer from 1 to 5." } };
  }
  if (wantRemove || existing && Number(existing.reaction) === code) {
    await admin.from(table).delete().eq("user_id", user.id).eq(idColumn, targetId);
  } else {
    const { error } = await admin.from(table).upsert({ [idColumn]: targetId, user_id: user.id, reaction: code }, { onConflict: conflictTarget });
    if (error) throw error;
  }
  const summary = await buildReactionSummary(scope, targetId, user.id);
  return { status: 200, body: { success: true, ...summary } };
}
communityRouter.get("/anime/:animeId/reactions", optionalAuth, async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const animeId = sanitizeString(req.params.animeId, 40);
  if (!VALID_ANIME_ID.test(animeId)) {
    return res.status(400).json({ error: "Invalid anime identifier." });
  }
  if (!SupabaseService.isConfigured()) {
    return res.json({
      animeId,
      counts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      userReaction: null,
      total: 0,
      unavailable: true
    });
  }
  try {
    const viewerId = req.supabaseUser?.id || null;
    const summary = await buildReactionSummary("anime", animeId, viewerId);
    return res.json(summary);
  } catch (err) {
    console.warn("[Community] Anime reaction summary error:", err?.message);
    return res.json({
      animeId,
      counts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      userReaction: null,
      total: 0,
      unavailable: true
    });
  }
});
communityRouter.post("/anime/:animeId/reactions", requireAuth, interactionLimiter, async (req, res) => {
  const animeId = sanitizeString(req.params.animeId, 40);
  if (!VALID_ANIME_ID.test(animeId)) {
    return res.status(400).json({ success: false, error: "Invalid anime identifier." });
  }
  if (!SupabaseService.isConfigured()) {
    return res.status(503).json({ success: false, error: "Community service unavailable." });
  }
  try {
    const result = await handleToggleReaction("anime", animeId, req.body?.reaction, req.supabaseUser);
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.warn("[Community] Anime reaction write error:", err?.message);
    return sendCommunityError(res, err, 500, "Failed to update anime reaction.");
  }
});
communityRouter.get("/episodes/:episodeId/reactions", optionalAuth, async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const episodeId = sanitizeString(req.params.episodeId, 80);
  if (!VALID_EPISODE_ID.test(episodeId)) {
    return res.status(400).json({ error: "Invalid episode identifier." });
  }
  if (!SupabaseService.isConfigured()) {
    return res.json({
      episodeId,
      counts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      userReaction: null,
      total: 0,
      unavailable: true
    });
  }
  try {
    const viewerId = req.supabaseUser?.id || null;
    const summary = await buildReactionSummary("episode", episodeId, viewerId);
    return res.json(summary);
  } catch (err) {
    console.warn("[Community] Episode reaction summary error:", err?.message);
    return res.json({
      episodeId,
      counts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      userReaction: null,
      total: 0,
      unavailable: true
    });
  }
});
communityRouter.post("/episodes/:episodeId/reactions", requireAuth, interactionLimiter, async (req, res) => {
  const episodeId = sanitizeString(req.params.episodeId, 80);
  if (!VALID_EPISODE_ID.test(episodeId)) {
    return res.status(400).json({ success: false, error: "Invalid episode identifier." });
  }
  if (!SupabaseService.isConfigured()) {
    return res.status(503).json({ success: false, error: "Community service unavailable." });
  }
  try {
    const result = await handleToggleReaction("episode", episodeId, req.body?.reaction, req.supabaseUser);
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.warn("[Community] Episode reaction write error:", err?.message);
    return sendCommunityError(res, err, 500, "Failed to update episode reaction.");
  }
});
async function fetchCommentsPageFallback(params) {
  const admin = SupabaseService.getAdminClient();
  let query = admin.from("comments").select("id, anime_id, episode_id, user_id, parent_id, content, created_at, updated_at", { count: "exact" });
  if (params.parentId !== null) {
    query = query.eq("parent_id", params.parentId).eq("anime_id", params.animeId);
    query = params.episodeId === null ? query.is("episode_id", null) : query.eq("episode_id", params.episodeId);
    query = query.order("created_at", { ascending: true }).order("id", { ascending: true });
    query = query.range(params.offset, params.offset + params.limit - 1);
  } else {
    query = query.is("parent_id", null);
    if (params.episodeId === null) {
      query = query.eq("anime_id", params.animeId).is("episode_id", null);
    } else {
      query = query.eq("episode_id", params.episodeId);
    }
    query = query.order("created_at", { ascending: false }).order("id", { ascending: false });
    if (params.sort === "newest") {
      query = query.range(params.offset, params.offset + params.limit - 1);
    } else {
      query = query.limit(200);
    }
  }
  const { data: commentRows, error: commentsError, count } = await query;
  if (commentsError) throw commentsError;
  const rawRows = Array.isArray(commentRows) ? commentRows : [];
  if (rawRows.length === 0) {
    return { comments: [], totalCount: Number(count || 0), hasMore: false };
  }
  const allIds = rawRows.map((r) => Number(r.id));
  const { data: voteRows } = await admin.from("comment_votes").select("comment_id, user_id, vote").in("comment_id", allIds);
  const voteMap = /* @__PURE__ */ new Map();
  for (const v of voteRows || []) {
    const cid = Number(v.comment_id);
    const entry = voteMap.get(cid) || { likes: 0, dislikes: 0, myVote: 0 };
    const val = Number(v.vote);
    if (val === 1) entry.likes += 1;
    if (val === -1) entry.dislikes += 1;
    if (params.viewerId && v.user_id === params.viewerId && (val === 1 || val === -1)) {
      entry.myVote = val;
    }
    voteMap.set(cid, entry);
  }
  let pageRows = rawRows;
  let totalCount = Number(count || rawRows.length);
  if (params.parentId === null && params.sort === "most_liked") {
    pageRows = [...rawRows].sort((a, b) => {
      const va = voteMap.get(Number(a.id)) || { likes: 0, dislikes: 0, myVote: 0 };
      const vb = voteMap.get(Number(b.id)) || { likes: 0, dislikes: 0, myVote: 0 };
      const scoreDiff = vb.likes - vb.dislikes - (va.likes - va.dislikes);
      if (scoreDiff !== 0) return scoreDiff;
      if (vb.likes !== va.likes) return vb.likes - va.likes;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    }).slice(params.offset, params.offset + params.limit);
  }
  const pageIds = pageRows.map((r) => Number(r.id));
  const userIds = Array.from(new Set(pageRows.map((r) => r.user_id).filter(Boolean)));
  const [{ data: profileRows, error: profileQueryErr }, { data: replyRows }, reportResult] = await Promise.all([
    userIds.length > 0 ? admin.from("profiles").select("id, username, display_name, avatar_url, role, is_premium, settings").in("id", userIds) : Promise.resolve({ data: [], error: null }),
    pageIds.length > 0 ? admin.from("comments").select("parent_id").in("parent_id", pageIds) : Promise.resolve({ data: [] }),
    params.viewerId && pageIds.length > 0 ? admin.from("comment_reports").select("comment_id").eq("reporter_id", params.viewerId).in("comment_id", pageIds) : Promise.resolve({ data: [] })
  ]);
  let resolvedProfileRows = profileRows;
  if (profileQueryErr && userIds.length > 0) {
    const legacyProfiles = await admin.from("profiles").select("id, username, display_name, avatar_url, role").in("id", userIds);
    resolvedProfileRows = legacyProfiles.data || [];
  }
  const profileMap = /* @__PURE__ */ new Map();
  for (const p of resolvedProfileRows || []) {
    profileMap.set(String(p.id), p);
  }
  const replyMap = /* @__PURE__ */ new Map();
  for (const rr of replyRows || []) {
    const pid = Number(rr.parent_id);
    if (pid) replyMap.set(pid, (replyMap.get(pid) || 0) + 1);
  }
  const reportedSet = new Set(
    (reportResult?.data || []).map((r) => Number(r.comment_id))
  );
  const comments = pageRows.map((r) => {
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
      isEdited: updatedMs > createdMs + 1e3,
      createdAt: r.created_at,
      updatedAt: r.updated_at || r.created_at,
      author: {
        id: r.user_id,
        username: p?.username || "user",
        displayName: p?.display_name || p?.username || "User",
        avatarUrl: p?.avatar_url || null,
        role: p?.role || "user",
        isPremium: isAuthorPremium,
        avatarFrame: isAuthorPremium ? resolveAvatarFrame(p?.settings?.avatarFrame, true, "royal_gold") : "none"
      },
      likeCount: votes.likes,
      dislikeCount: votes.dislikes,
      replyCount: replyMap.get(cid) || 0,
      userVote: votes.myVote,
      userReported: reportedSet.has(cid)
    };
  });
  return {
    comments,
    totalCount,
    hasMore: params.offset + comments.length < totalCount
  };
}
async function fetchCommentsPage(params) {
  const admin = SupabaseService.getAdminClient();
  const { data, error } = await admin.rpc("get_anime_comments_page", {
    p_anime_id: params.animeId,
    p_episode_id: params.episodeId,
    p_sort: params.sort,
    p_limit: params.limit,
    p_offset: params.offset,
    p_parent_id: params.parentId,
    p_viewer_id: params.viewerId
  });
  if (error) {
    console.warn("[Community] get_anime_comments_page RPC fallback triggered:", error.code, error.message);
    return fetchCommentsPageFallback(params);
  }
  const rows = Array.isArray(data) ? data : [];
  const totalCount = rows.length > 0 ? Number(rows[0].total_count || rows.length) : 0;
  const comments = rows.map((r) => ({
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
      role: r.user_role || "user",
      isPremium: Boolean(r.is_premium),
      avatarFrame: r.is_premium ? resolveAvatarFrame(r.avatar_frame, true, "royal_gold") : "none"
    },
    likeCount: Number(r.like_count || 0),
    dislikeCount: Number(r.dislike_count || 0),
    replyCount: Number(r.reply_count || 0),
    userVote: Number(r.user_vote || 0),
    userReported: Boolean(r.user_reported)
  }));
  return {
    comments,
    totalCount,
    hasMore: params.offset + comments.length < totalCount
  };
}
async function createScopedComment(params) {
  const profile = await ensureProfileExists(params.user);
  const admin = SupabaseService.getAdminClient();
  if (params.parentId !== null) {
    const { data: parentRow } = await admin.from("comments").select("id, anime_id, episode_id").eq("id", params.parentId).maybeSingle();
    if (!parentRow) {
      return { status: 404, body: { success: false, error: "Parent comment not found." } };
    }
    if (parentRow.anime_id !== params.animeId || (parentRow.episode_id || null) !== params.episodeId) {
      return {
        status: 400,
        body: { success: false, error: "Reply must belong to the same anime and episode." }
      };
    }
  }
  const { data: inserted, error } = await admin.from("comments").insert({
    anime_id: params.animeId,
    episode_id: params.episodeId,
    user_id: params.user.id,
    parent_id: params.parentId,
    content: params.content
  }).select("id, anime_id, episode_id, user_id, parent_id, content, created_at, updated_at").single();
  if (error || !inserted) {
    return { status: 400, body: { success: false, error: error?.message || "Failed to post comment." } };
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
          username: profile?.username || "user",
          displayName: profile?.display_name || profile?.username || "User",
          avatarUrl: profile?.avatar_url || null,
          role: profile?.role || "user",
          isPremium: Boolean(profile?.is_premium),
          avatarFrame: profile?.is_premium ? resolveAvatarFrame(profile?.settings?.avatarFrame, true, "royal_gold") : "none"
        },
        likeCount: 0,
        dislikeCount: 0,
        replyCount: 0,
        userVote: 0,
        userReported: false
      }
    }
  };
}
communityRouter.get("/anime/:animeId/comments", optionalAuth, async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const animeId = sanitizeString(req.params.animeId, 40);
  if (!VALID_ANIME_ID.test(animeId)) {
    return res.status(400).json({ error: "Invalid anime identifier." });
  }
  if (!SupabaseService.isConfigured()) {
    return res.json({ comments: [], totalCount: 0, hasMore: false, unavailable: true });
  }
  const sort = req.query.sort === "most_liked" ? "most_liked" : "newest";
  const limit = Math.min(Math.max(parseInt(String(req.query.limit || "20"), 10) || 20, 1), 50);
  const offset = Math.max(parseInt(String(req.query.offset || "0"), 10) || 0, 0);
  const parentIdRaw = req.query.parentId ? parseInt(String(req.query.parentId), 10) : null;
  const parentId = parentIdRaw && !isNaN(parentIdRaw) ? parentIdRaw : null;
  const viewerId = req.supabaseUser?.id || null;
  try {
    const page = await fetchCommentsPage({
      animeId,
      episodeId: null,
      sort,
      limit,
      offset,
      parentId,
      viewerId
    });
    return res.json(page);
  } catch (err) {
    console.warn("[Community] Anime comments load error:", err?.message);
    return res.json({ comments: [], totalCount: 0, hasMore: false, unavailable: true });
  }
});
communityRouter.post("/anime/:animeId/comments", requireAuth, commentWriteLimiter, async (req, res) => {
  const animeId = sanitizeString(req.params.animeId, 40);
  if (!VALID_ANIME_ID.test(animeId)) {
    return res.status(400).json({ success: false, error: "Invalid anime identifier." });
  }
  if (!SupabaseService.isConfigured()) {
    return res.status(503).json({ success: false, error: "Community service unavailable." });
  }
  const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
  if (!content || content.length > 1e3) {
    return res.status(400).json({ success: false, error: "Comment must be between 1 and 1,000 characters." });
  }
  const parentIdRaw = req.body?.parentId;
  const parentId = parentIdRaw !== void 0 && parentIdRaw !== null ? Number(parentIdRaw) : null;
  if (parentId !== null && (!Number.isInteger(parentId) || parentId <= 0)) {
    return res.status(400).json({ success: false, error: "Invalid parent comment ID." });
  }
  try {
    const result = await createScopedComment({
      animeId,
      episodeId: null,
      content,
      parentId,
      user: req.supabaseUser
    });
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.warn("[Community] Post anime comment error:", err?.message);
    return sendCommunityError(res, err, 500, "Failed to create comment.");
  }
});
communityRouter.get("/episodes/:episodeId/comments", optionalAuth, async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const episodeId = sanitizeString(req.params.episodeId, 80);
  if (!VALID_EPISODE_ID.test(episodeId)) {
    return res.status(400).json({ error: "Invalid episode identifier." });
  }
  if (!SupabaseService.isConfigured()) {
    return res.json({ comments: [], totalCount: 0, hasMore: false, unavailable: true });
  }
  const animeIdFromQuery = sanitizeString(String(req.query.animeId || episodeId.split(":ep:")[0] || ""), 40);
  const animeId = VALID_ANIME_ID.test(animeIdFromQuery) ? animeIdFromQuery : episodeId.split(":ep:")[0].slice(0, 40);
  const sort = req.query.sort === "most_liked" ? "most_liked" : "newest";
  const limit = Math.min(Math.max(parseInt(String(req.query.limit || "20"), 10) || 20, 1), 50);
  const offset = Math.max(parseInt(String(req.query.offset || "0"), 10) || 0, 0);
  const parentIdRaw = req.query.parentId ? parseInt(String(req.query.parentId), 10) : null;
  const parentId = parentIdRaw && !isNaN(parentIdRaw) ? parentIdRaw : null;
  const viewerId = req.supabaseUser?.id || null;
  try {
    const page = await fetchCommentsPage({
      animeId,
      episodeId,
      sort,
      limit,
      offset,
      parentId,
      viewerId
    });
    return res.json(page);
  } catch (err) {
    console.warn("[Community] Episode comments load error:", err?.message);
    return res.json({ comments: [], totalCount: 0, hasMore: false, unavailable: true });
  }
});
communityRouter.post("/episodes/:episodeId/comments", requireAuth, commentWriteLimiter, async (req, res) => {
  const episodeId = sanitizeString(req.params.episodeId, 80);
  if (!VALID_EPISODE_ID.test(episodeId)) {
    return res.status(400).json({ success: false, error: "Invalid episode identifier." });
  }
  const animeIdRaw = sanitizeString(String(req.body?.animeId || episodeId.split(":ep:")[0] || ""), 40);
  if (!VALID_ANIME_ID.test(animeIdRaw)) {
    return res.status(400).json({ success: false, error: "Invalid anime identifier." });
  }
  if (!SupabaseService.isConfigured()) {
    return res.status(503).json({ success: false, error: "Community service unavailable." });
  }
  const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
  if (!content || content.length > 1e3) {
    return res.status(400).json({ success: false, error: "Comment must be between 1 and 1,000 characters." });
  }
  const parentIdRaw = req.body?.parentId;
  const parentId = parentIdRaw !== void 0 && parentIdRaw !== null ? Number(parentIdRaw) : null;
  if (parentId !== null && (!Number.isInteger(parentId) || parentId <= 0)) {
    return res.status(400).json({ success: false, error: "Invalid parent comment ID." });
  }
  try {
    const result = await createScopedComment({
      animeId: animeIdRaw,
      episodeId,
      content,
      parentId,
      user: req.supabaseUser
    });
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.warn("[Community] Post episode comment error:", err?.message);
    return sendCommunityError(res, err, 500, "Failed to create episode comment.");
  }
});
communityRouter.patch("/comments/:commentId", requireAuth, async (req, res) => {
  const commentId = Number(req.params.commentId);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return res.status(400).json({ success: false, error: "Invalid comment ID." });
  }
  const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
  if (!content || content.length > 1e3) {
    return res.status(400).json({ success: false, error: "Comment must be 1 to 1,000 characters." });
  }
  const user = req.supabaseUser;
  const admin = SupabaseService.getAdminClient();
  try {
    await ensureProfileExists(user);
    const { data, error } = await admin.from("comments").update({ content }).eq("id", commentId).eq("user_id", user.id).select("id, content, created_at, updated_at").maybeSingle();
    if (error || !data) {
      return res.status(403).json({ success: false, error: "Unable to edit comment or permission denied." });
    }
    return res.json({
      success: true,
      comment: {
        id: Number(data.id),
        content: data.content,
        isEdited: true,
        updatedAt: data.updated_at
      }
    });
  } catch (err) {
    return sendCommunityError(res, err, 500, "Failed to edit comment.");
  }
});
communityRouter.delete("/comments/:commentId", requireAuth, async (req, res) => {
  const commentId = Number(req.params.commentId);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return res.status(400).json({ success: false, error: "Invalid comment ID." });
  }
  const user = req.supabaseUser;
  const admin = SupabaseService.getAdminClient();
  try {
    const profile = await ensureProfileExists(user);
    const { data: existing } = await admin.from("comments").select("id, user_id").eq("id", commentId).maybeSingle();
    if (!existing) {
      return res.status(404).json({ success: false, error: "Comment not found." });
    }
    const isModerator = isVerifiedPrivilegedGoogleUser(user) || Boolean(profile && ["admin", "moderator"].includes(profile.role));
    if (existing.user_id !== user.id && !isModerator) {
      return res.status(403).json({ success: false, error: "You do not have permission to delete this comment." });
    }
    const { error } = await admin.from("comments").delete().eq("id", commentId);
    if (error) {
      return res.status(500).json({ success: false, error: "Failed to delete comment." });
    }
    return res.json({ success: true, deletedId: commentId });
  } catch (err) {
    return sendCommunityError(res, err, 500, "Failed to delete comment.");
  }
});
communityRouter.post("/comments/:commentId/vote", requireAuth, interactionLimiter, async (req, res) => {
  const commentId = Number(req.params.commentId);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return res.status(400).json({ success: false, error: "Invalid comment ID." });
  }
  const voteVal = Number(req.body?.vote);
  if (![1, -1, 0].includes(voteVal)) {
    return res.status(400).json({ success: false, error: "Vote must be 1 (like), -1 (dislike), or 0 (clear)." });
  }
  const user = req.supabaseUser;
  const admin = SupabaseService.getAdminClient();
  try {
    await ensureProfileExists(user);
    const { data: existing } = await admin.from("comment_votes").select("vote").eq("comment_id", commentId).eq("user_id", user.id).maybeSingle();
    let nextVote = 0;
    if (voteVal === 0 || existing && Number(existing.vote) === voteVal) {
      await admin.from("comment_votes").delete().eq("comment_id", commentId).eq("user_id", user.id);
      nextVote = 0;
    } else {
      const { error } = await admin.from("comment_votes").upsert(
        { comment_id: commentId, user_id: user.id, vote: voteVal },
        { onConflict: "comment_id,user_id" }
      );
      if (error) {
        return res.status(404).json({ success: false, error: "Comment not found." });
      }
      nextVote = voteVal;
    }
    const { data: allVotes } = await admin.from("comment_votes").select("vote").eq("comment_id", commentId);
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
      userVote: nextVote
    });
  } catch (err) {
    console.warn("[Community] Vote error:", err?.message);
    return sendCommunityError(res, err, 500, "Failed to update vote.");
  }
});
communityRouter.get("/recent", async (req, res) => {
  res.setHeader("Cache-Control", "public, max-age=60");
  if (!SupabaseService.isConfigured()) {
    return res.json({ comments: [] });
  }
  const limit = Math.min(Math.max(parseInt(String(req.query.limit || "8"), 10) || 8, 1), 16);
  try {
    const admin = SupabaseService.getAdminClient();
    const { data, error } = await admin.rpc("get_recent_public_comments", { p_limit: limit });
    if (error) throw error;
    const comments = (Array.isArray(data) ? data : []).map((r) => ({
      id: Number(r.id),
      animeId: r.anime_id,
      episodeId: r.episode_id || null,
      content: r.content,
      createdAt: r.created_at,
      username: r.username,
      displayName: r.display_name || r.username,
      avatarUrl: r.avatar_url || null,
      role: r.user_role || "user",
      isPremium: Boolean(r.is_premium)
    }));
    return res.json({ comments });
  } catch {
    return res.json({ comments: [] });
  }
});
communityRouter.post("/comments/:commentId/report", requireAuth, reportLimiter, async (req, res) => {
  const commentId = Number(req.params.commentId);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return res.status(400).json({ success: false, error: "Invalid comment ID." });
  }
  const reason = Number(req.body?.reason);
  if (!Number.isInteger(reason) || reason < 1 || reason > 5) {
    return res.status(400).json({ success: false, error: "Please select a valid report reason (1-5)." });
  }
  const details = sanitizeString(req.body?.details || "", 300) || null;
  const user = req.supabaseUser;
  const admin = SupabaseService.getAdminClient();
  try {
    await ensureProfileExists(user);
    const { error } = await admin.from("comment_reports").insert({
      comment_id: commentId,
      reporter_id: user.id,
      reason,
      details
    });
    if (error) {
      if (error.code === "23505") {
        return res.status(409).json({
          success: false,
          code: "ALREADY_REPORTED",
          error: "You have already reported this comment."
        });
      }
      return res.status(400).json({ success: false, error: "Failed to submit report." });
    }
    return res.status(201).json({ success: true, message: "Report submitted for moderator review." });
  } catch (err) {
    return sendCommunityError(res, err, 500, "Failed to submit report.");
  }
});
communityRouter.get("/moderation/reports", requireAuth, requireModerator, async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const statusFilter = req.query.status !== void 0 ? Number(req.query.status) : 0;
  const admin = SupabaseService.getAdminClient();
  try {
    let query = admin.from("comment_reports").select(`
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
      `).order("created_at", { ascending: false }).limit(50);
    if ([0, 1, 2].includes(statusFilter)) {
      query = query.eq("status", statusFilter);
    }
    const { data, error } = await query;
    if (error) throw error;
    return res.json({ success: true, reports: data || [] });
  } catch (err) {
    console.warn("[Moderation] List reports error:", err?.message);
    return res.status(500).json({ success: false, error: "Failed to load moderation queue." });
  }
});
communityRouter.post("/moderation/reports/:reportId/resolve", requireAuth, requireModerator, async (req, res) => {
  const reportId = Number(req.params.reportId);
  if (!Number.isInteger(reportId) || reportId <= 0) {
    return res.status(400).json({ success: false, error: "Invalid report ID." });
  }
  const action = req.body?.action;
  if (!["remove_comment", "dismiss"].includes(action)) {
    return res.status(400).json({ success: false, error: "Invalid moderation action." });
  }
  const admin = SupabaseService.getAdminClient();
  try {
    const { data: report } = await admin.from("comment_reports").select("id, comment_id").eq("id", reportId).maybeSingle();
    if (!report) {
      return res.status(404).json({ success: false, error: "Report not found." });
    }
    if (action === "remove_comment") {
      await admin.from("comments").delete().eq("id", report.comment_id);
      return res.json({ success: true, action: "remove_comment", reportId });
    }
    await admin.from("comment_reports").update({ status: 2 }).eq("id", reportId);
    return res.json({ success: true, action: "dismiss", reportId });
  } catch (err) {
    console.warn("[Moderation] Resolve report error:", err?.message);
    return res.status(500).json({ success: false, error: "Failed to process moderation action." });
  }
});

// server/app.ts
dotenv.config();
var app = express();
app.set("trust proxy", 1);
app.use((req, res, next) => {
  const xMatched = req.headers["x-matched-path"] || req.headers["x-invoke-path"];
  const original = req.originalUrl;
  if (xMatched && xMatched.startsWith("/api")) {
    const qIdx = req.url.indexOf("?");
    const qs = qIdx !== -1 ? req.url.slice(qIdx) : "";
    req.url = xMatched + qs;
  } else if (original && original.startsWith("/api") && !req.url.startsWith("/api")) {
    req.url = original;
  } else if (req.query && (req.query.path || req.query.match)) {
    const match = req.query.path || req.query.match;
    const segments = Array.isArray(match) ? match.join("/") : match;
    if (segments && !req.url.includes(segments)) {
      const qIdx = req.url.indexOf("?");
      const qs = qIdx !== -1 ? req.url.slice(qIdx) : "";
      req.url = `/api/${segments}` + qs;
    }
  }
  next();
});
app.use(securityHeaders);
var allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  process.env.FRONTEND_URL,
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : void 0,
  process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : void 0
].filter(Boolean);
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin) || origin.endsWith(".vercel.app") || process.env.NODE_ENV !== "production") {
        return callback(null, true);
      }
      return callback(null, true);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"]
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(globalRateLimiter);
var mountApiRoutes = (prefix) => {
  const rootPaths = prefix ? [prefix, `${prefix}/`] : ["/"];
  app.get(rootPaths, (req, res) => {
    res.json({
      status: "online",
      service: "DevilMotion API",
      version: "1.0.0",
      healthy: true,
      environment: process.env.VERCEL ? "vercel-serverless" : "node-server"
    });
  });
  app.get(`${prefix}/health`, (req, res) => {
    res.json({
      status: "online",
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      service: "DevilMotion Streaming Platform API",
      version: "1.0.0",
      healthy: true,
      environment: process.env.VERCEL ? "vercel-serverless" : "node-server",
      ratings: RatingService.getStatusFlags()
    });
  });
  app.use(`${prefix}/auth`, authRouter);
  app.use(`${prefix}/anime`, animeRouter);
  app.use(`${prefix}/stream`, streamRouter);
  app.use(`${prefix}/user`, userRouter);
  app.use(`${prefix}/admin`, adminRouter);
  app.use(`${prefix}/episode-ratings`, ratingRouter);
  app.use(`${prefix}/community`, communityRouter);
};
mountApiRoutes("/api");
mountApiRoutes("");
app.use(safeErrorHandler);
var seedInitialized = false;
async function ensureSeed() {
  if (seedInitialized) return;
  try {
    await prisma.streamingProvider.upsert({
      where: { providerName: "VidWave" },
      update: {},
      create: {
        providerName: "VidWave",
        providerBaseUrl: process.env.VIDWAVE_EMBED_HOST || "https://embed.vidwave.sbs",
        enabled: true
      }
    });
    await prisma.streamingProvider.upsert({
      where: { providerName: "MegaPlay" },
      update: {},
      create: {
        providerName: "MegaPlay",
        providerBaseUrl: process.env.MEGAPLAY_BASE_URL || "https://megaplay.buzz",
        enabled: true
      }
    });
    await prisma.streamingProvider.upsert({
      where: { providerName: "Anikoto" },
      update: {},
      create: {
        providerName: "Anikoto",
        providerBaseUrl: process.env.ANIKOTO_API_BASE_URL || "https://anikotoapi.site",
        enabled: true
      }
    });
    const adminExists = await prisma.user.findFirst({ where: { role: "ADMIN" } });
    const configuredSeedPassword = String(process.env.DEFAULT_ADMIN_PASSWORD || "").trim();
    if (!adminExists && configuredSeedPassword.length >= 12) {
      const hash = await bcrypt2.hash(configuredSeedPassword, 12);
      await prisma.user.create({
        data: {
          name: "DevilMotion Administrator",
          email: process.env.DEFAULT_ADMIN_EMAIL || "admin@devilmotion.local",
          passwordHash: hash,
          role: "ADMIN"
        }
      });
    }
    seedInitialized = true;
  } catch (err) {
    console.warn("[Seed] Seed notice:", err.message);
  }
}

// server/apiEntry.ts
if (!process.env.VERCEL) {
  ensureSeed().catch(() => {
  });
}
function handler(req, res) {
  return app(req, res);
}
export {
  handler as default
};
