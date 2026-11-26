import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './types';

export type TypedSupabaseClient = SupabaseClient<Database>;

/**
 * Creates a Supabase client using the anonymous or publishable key.
 * Use for browser/frontend contexts where RLS is enforced.
 */
export function createSupabaseClient(
  url: string,
  anonKey: string,
  accessToken?: string,
): TypedSupabaseClient {
  return createClient<Database>(url, anonKey, {
    auth: {
      autoRefreshToken: !accessToken,
      persistSession: !accessToken,
    },
    global: accessToken
      ? {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      : undefined,
  });
}

/**
 * Creates a stateless per-request Supabase client bound to an authenticated user's JWT.
 * All queries run under PostgreSQL Row Level Security without mutating shared server state.
 */
export function createSupabaseServerClient(
  url: string,
  anonKey: string,
  accessToken: string,
): TypedSupabaseClient {
  return createClient<Database>(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

/**
 * Creates a Supabase admin client using the service role key.
 * NEVER use this in browser/frontend code.
 * Only for tightly controlled server-side operations that explicitly require admin privileges.
 */
export function createSupabaseAdmin(
  url: string,
  serviceRoleKey: string,
): TypedSupabaseClient {
  return createClient<Database>(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
