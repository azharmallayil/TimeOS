import {
  DEV_ONLY_ENCRYPTION_FALLBACK,
  assertProductionRuntimeConfig,
  resolveServerEncryptionKey,
} from './encryption-key.helper';

describe('resolveServerEncryptionKey & assertProductionRuntimeConfig', () => {
  it('allows the development fallback key outside production', () => {
    const key = resolveServerEncryptionKey(undefined, { NODE_ENV: 'test' });
    expect(key).toBe(DEV_ONLY_ENCRYPTION_FALLBACK);
  });

  it('prefers DEVICE_CREDENTIAL_ENCRYPTION_KEY from ConfigService in any environment', () => {
    const mockConfig = {
      get: <T = string>(name: string) =>
        (name === 'DEVICE_CREDENTIAL_ENCRYPTION_KEY'
          ? 'prod-32-byte-encryption-secret-value'
          : name === 'NODE_ENV'
            ? 'production'
            : undefined) as T | undefined,
    };

    expect(resolveServerEncryptionKey(mockConfig, {})).toBe(
      'prod-32-byte-encryption-secret-value',
    );
  });

  it('fails closed in production when no encryption key is configured', () => {
    expect(() => resolveServerEncryptionKey(undefined, { NODE_ENV: 'production' })).toThrow(
      /DEVICE_CREDENTIAL_ENCRYPTION_KEY/i,
    );
  });

  it('fails closed in production when the development fallback key is explicitly configured', () => {
    expect(() =>
      resolveServerEncryptionKey(undefined, {
        NODE_ENV: 'production',
        DEVICE_CREDENTIAL_ENCRYPTION_KEY: DEV_ONLY_ENCRYPTION_FALLBACK,
      }),
    ).toThrow(/development fallback/i);
  });

  it('validates critical startup environment variables only in production', () => {
    expect(() => assertProductionRuntimeConfig({ NODE_ENV: 'development' })).not.toThrow();

    expect(() =>
      assertProductionRuntimeConfig({
        NODE_ENV: 'production',
        SUPABASE_URL: 'https://demo.supabase.co',
        SUPABASE_ANON_KEY: 'anon-key',
        CORS_ORIGIN: '*',
        DEVICE_CREDENTIAL_ENCRYPTION_KEY: 'strong-production-secret-key-1234',
      }),
    ).toThrow(/CORS_ORIGIN/i);

    expect(() =>
      assertProductionRuntimeConfig({
        NODE_ENV: 'production',
        SUPABASE_URL: 'https://demo.supabase.co',
        SUPABASE_ANON_KEY: 'anon-key',
        CORS_ORIGIN: 'https://app.timeos.example.com',
        DEVICE_CREDENTIAL_ENCRYPTION_KEY: 'strong-production-secret-key-1234',
      }),
    ).not.toThrow();
  });
});
