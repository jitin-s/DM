import { createClient, SupabaseClient } from '@supabase/supabase-js';

let adminClient: SupabaseClient | null = null;

function getSupabaseUrl(): string {
  return (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  ).trim();
}

function getServiceRoleKey(): string {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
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
