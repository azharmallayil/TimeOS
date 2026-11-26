import type { ConfigService } from '@nestjs/config';

export const DEV_ONLY_ENCRYPTION_FALLBACK = 'timeos-dev-fallback-secret-key';

function readSetting(
  key: string,
  configService?: Pick<ConfigService, 'get'>,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  const fromConfig = configService?.get<string>(key);
  if (typeof fromConfig === 'string' && fromConfig.trim().length > 0) {
    return fromConfig.trim();
  }
  const fromEnv = env[key];
  if (typeof fromEnv === 'string' && fromEnv.trim().length > 0) {
    return fromEnv.trim();
  }
  return undefined;
}

export function isProductionRuntime(
  configService?: Pick<ConfigService, 'get'>,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return readSetting('NODE_ENV', configService, env) === 'production';
}

/**
 * Resolves the symmetric secret used to encrypt/decrypt integration API keys,
 * webhook signing secrets, notification secrets, and AI provider credentials.
 *
 * Fails closed when `NODE_ENV === 'production'` if no real key is configured
 * or if the local development fallback string was left in place.
 */
export function resolveServerEncryptionKey(
  configService?: Pick<ConfigService, 'get'>,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const production = isProductionRuntime(configService, env);
  const candidate =
    readSetting('DEVICE_CREDENTIAL_ENCRYPTION_KEY', configService, env) ??
    readSetting('SUPABASE_JWT_SECRET', configService, env);

  if (candidate) {
    if (
      production &&
      (candidate === DEV_ONLY_ENCRYPTION_FALLBACK || candidate.startsWith('replace-with-'))
    ) {
      throw new Error(
        'Production configuration error: development fallback or placeholder secret cannot be used as an encryption key.',
      );
    }
    if (production && candidate.length < 16) {
      throw new Error(
        'Production configuration error: DEVICE_CREDENTIAL_ENCRYPTION_KEY / SUPABASE_JWT_SECRET must be at least 16 characters.',
      );
    }
    return candidate;
  }

  if (production) {
    throw new Error(
      'Production configuration error: DEVICE_CREDENTIAL_ENCRYPTION_KEY (or SUPABASE_JWT_SECRET) is required.',
    );
  }

  return DEV_ONLY_ENCRYPTION_FALLBACK;
}

/**
 * Verifies critical environment variables before accepting HTTP traffic in production.
 */
export function assertProductionRuntimeConfig(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV !== 'production') {
    return;
  }

  const missing: string[] = [];
  if (!env.SUPABASE_URL?.trim()) missing.push('SUPABASE_URL');
  if (!env.SUPABASE_ANON_KEY?.trim()) missing.push('SUPABASE_ANON_KEY');
  if (!env.CORS_ORIGIN?.trim() || env.CORS_ORIGIN.trim() === '*') {
    missing.push('CORS_ORIGIN (explicit origin list, not *)');
  }

  if (missing.length > 0) {
    throw new Error(`Production configuration error: missing ${missing.join(', ')}.`);
  }

  // Ensures encryption key meets production requirements on startup.
  resolveServerEncryptionKey(undefined, env);
}
