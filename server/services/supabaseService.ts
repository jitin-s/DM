import { createClient, SupabaseClient } from '@supabase/supabase-js';

let adminClient: SupabaseClient | null = null;

function cleanEnvValue(raw?: string): string {
  return String(raw || '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim();
}

function getSupabaseUrl(): string {
  return (
    cleanEnvValue(process.env.SUPABASE_URL) ||
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL) ||
    cleanEnvValue(process.env.VITE_SUPABASE_URL)
  );
}

function getServiceRoleKey(): string {
  return (
    cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY) ||
    cleanEnvValue(process.env.SUPABASE_SECRET_KEY) ||
    cleanEnvValue(process.env.SUPABASE_SERVICE_KEY)
  );
}

export class SupabaseService {
  /**
   * Check whether Supabase server-side credentials are configured.
   */
  static isConfigured(): boolean {
    const url = getSupabaseUrl();
    const key = getServiceRoleKey();
    return Boolean(url && key && url.startsWith('http'));
  }

  /**
   * Server-only Supabase admin client using SUPABASE_SERVICE_ROLE_KEY.
   * NEVER expose this client or key to frontend/browser code.
   */
  static getAdminClient(): SupabaseClient {
    if (adminClient) return adminClient;

    const url = getSupabaseUrl();
    const serviceRoleKey = getServiceRoleKey();

    if (!url || !serviceRoleKey) {
      throw new Error('Supabase server configuration is missing.');
    }

    adminClient = createClient(url, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    return adminClient;
  }
}
