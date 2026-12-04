import { createClient, SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let clientPromise: Promise<SupabaseClient | null> | null = null;

function readEnvPublicConfig(): { url: string; key: string } {
  const env = (import.meta as any).env || {};
  const url = String(env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '')
    .trim()
    .replace(/^['"]|['"]$/g, '');
  const key = String(
    env.VITE_SUPABASE_ANON_KEY ||
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      ''
  )
    .trim()
    .replace(/^['"]|['"]$/g, '');
  return { url, key };
}

export function getSyncSupabaseClient(): SupabaseClient | null {
  if (cachedClient) return cachedClient;
  const { url, key } = readEnvPublicConfig();
  if (url && key && url.startsWith('http')) {
    cachedClient = createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    return cachedClient;
  }
  return null;
}

export async function getSupabaseClient(): Promise<SupabaseClient | null> {
  const sync = getSyncSupabaseClient();
  if (sync) return sync;

  if (clientPromise) return clientPromise;

  clientPromise = (async () => {
    try {
      const res = await fetch('/api/community/config', { cache: 'no-store' });
      if (!res.ok) return null;
      const cfg = await res.json();
      if (cfg?.configured && cfg.url && cfg.publishableKey) {
        cachedClient = createClient(cfg.url, cfg.publishableKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        });
        return cachedClient;
      }
      return null;
    } catch {
      return null;
    }
  })();

  return clientPromise;
}
