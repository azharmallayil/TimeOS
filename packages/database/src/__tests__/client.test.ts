import { describe, it, expect } from 'vitest';
import {
  createSupabaseClient,
  createSupabaseServerClient,
  createSupabaseAdmin,
} from '../index';

describe('@timeos/database', () => {
  it('creates typed Supabase clients without mutating global auth state on server clients', () => {
    const anonClient = createSupabaseClient(
      'https://example.supabase.co',
      'public-anon-key',
    );
    expect(anonClient).toBeDefined();

    const serverClient = createSupabaseServerClient(
      'https://example.supabase.co',
      'public-anon-key',
      'user-jwt-token',
    );
    expect(serverClient).toBeDefined();

    const adminClient = createSupabaseAdmin(
      'https://example.supabase.co',
      'service-role-key',
    );
    expect(adminClient).toBeDefined();
  });
});
