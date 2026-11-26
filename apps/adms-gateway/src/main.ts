import { createSupabaseAdmin } from '@timeos/database';
import { SupabaseGatewayRepository } from './repository/supabase-gateway.repository';
import { createGatewayServer } from './server';

const port = Number(process.env.PORT || 4100);
const host = process.env.HOST || '127.0.0.1';
const isProduction = process.env.NODE_ENV === 'production';
const supabaseUrl = process.env.SUPABASE_URL?.trim();
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const encryptionKey =
  process.env.DEVICE_CREDENTIAL_ENCRYPTION_KEY?.trim() ??
  process.env.ADMS_GATEWAY_INTERNAL_SECRET?.trim();
const internalSecret = process.env.ADMS_GATEWAY_INTERNAL_SECRET?.trim();
const sweepIntervalMs = Number(process.env.HEARTBEAT_SWEEP_INTERVAL_MS || 60_000);

if (isProduction) {
  const missing: string[] = [];
  if (!supabaseUrl) missing.push('SUPABASE_URL');
  if (!serviceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  if (
    !encryptionKey ||
    encryptionKey.length < 16 ||
    encryptionKey.startsWith('timeos-dev-fallback') ||
    encryptionKey.startsWith('replace-with-')
  ) {
    missing.push('DEVICE_CREDENTIAL_ENCRYPTION_KEY');
  }
  if (!internalSecret || internalSecret.startsWith('replace-with-')) {
    missing.push('ADMS_GATEWAY_INTERNAL_SECRET');
  }
  if (missing.length > 0) {
    console.error(
      JSON.stringify({
        level: 'error',
        context: 'AdmsGateway',
        message: `Production startup aborted; missing required configuration: ${missing.join(', ')}`,
        timestamp: new Date().toISOString(),
      }),
    );
    process.exit(1);
  }
}

const repository =
  supabaseUrl && serviceRoleKey
    ? new SupabaseGatewayRepository(createSupabaseAdmin(supabaseUrl, serviceRoleKey))
    : undefined;

const server = createGatewayServer({
  repository,
  encryptionKey,
  internalSecret,
});

server.listen(port, host, () => {
  console.log(
    JSON.stringify({
      level: repository ? 'info' : 'warn',
      context: 'AdmsGateway',
      message: repository
        ? `ADMS Gateway listening on http://${host}:${port} with Supabase persistence`
        : `ADMS Gateway listening on http://${host}:${port} (SUPABASE_SERVICE_ROLE_KEY missing; returning 503 for device endpoints)`,
      timestamp: new Date().toISOString(),
    }),
  );
});

let sweepTimer: NodeJS.Timeout | undefined;
if (repository && sweepIntervalMs > 0) {
  sweepTimer = setInterval(() => {
    void repository.markStaleDevicesOffline().catch((err: unknown) => {
      console.error(
        JSON.stringify({
          level: 'error',
          context: 'AdmsGateway',
          message: err instanceof Error ? err.message : 'Offline monitor sweep failed',
          timestamp: new Date().toISOString(),
        }),
      );
    });
  }, sweepIntervalMs);
  sweepTimer.unref();
}

const shutdown = (signal: string) => {
  console.log(
    JSON.stringify({
      level: 'info',
      context: 'AdmsGateway',
      message: `Received ${signal}. Shutting down ADMS Gateway...`,
      timestamp: new Date().toISOString(),
    }),
  );
  if (sweepTimer) clearInterval(sweepTimer);
  server.close(() => process.exit(0));
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
