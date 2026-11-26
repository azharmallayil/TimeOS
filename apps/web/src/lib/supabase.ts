import { createSupabaseClient, type TypedSupabaseClient } from '@timeos/database';

let cachedClient: TypedSupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const anonKey =
    import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  return Boolean(url && anonKey);
}

export function getSupabaseClient(): TypedSupabaseClient | null {
  if (cachedClient) {
    return cachedClient;
  }

  const url = import.meta.env.VITE_SUPABASE_URL;
  const anonKey =
    import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !anonKey) {
    return null;
  }

  cachedClient = createSupabaseClient(url, anonKey);
  return cachedClient;
}
