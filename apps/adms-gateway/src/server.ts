import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import {
  BiometricTemplateBlockedError,
  MalformedPayloadError,
  TcpSiteConnectorAdapter,
  ZktecoAdmsAdapter,
  decryptDeviceSecret,
  verifyAdmsRegistryToken,
  verifyCredentialSecret,
} from '@timeos/device-adapters';
import { APP_VERSION } from '@timeos/shared';
import type { GatewayDeviceRecord, GatewayRepository } from './repository/gateway-repository';
import { SlidingWindowRateLimiter } from './security/rate-limiter';

export interface GatewayHealth {
  status: 'ok';
  service: 'adms-gateway';
  version: string;
  timestamp: string;
  uptime: number;
}

export interface GatewayServerOptions {
  repository?: GatewayRepository;
  encryptionKey?: string;
  internalSecret?: string;
  rateLimitMaxPerMinute?: number;
  maxBodyBytes?: number;
}

const DEFAULT_MAX_BODY_BYTES = 5 * 1024 * 1024; // 5 MB matching nginx client_max_body_size

export function buildHealthPayload(): GatewayHealth {
  return {
    status: 'ok',
    service: 'adms-gateway',
    version: APP_VERSION,
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  };
}

class PayloadTooLargeError extends Error {
  constructor() {
    super('Request body exceeds allowed size limit');
  }
}

async function readBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  const declaredLen = Number(req.headers['content-length']);
  if (!Number.isNaN(declaredLen) && declaredLen > maxBytes) {
    throw new PayloadTooLargeError();
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let exceeded = false;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        exceeded = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (exceeded) {
        reject(new PayloadTooLargeError());
        return;
      }
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (err) => reject(err));
  });
}

function getHeaderString(req: IncomingMessage, name: string): string | null {
  const val = req.headers[name.toLowerCase()];
  if (typeof val === 'string') return val.trim() || null;
  if (Array.isArray(val) && typeof val[0] === 'string') return val[0].trim() || null;
  return null;
}

function extractClientIp(req: IncomingMessage): string | null {
  const realIp = getHeaderString(req, 'x-real-ip');
  if (realIp) return realIp;
  const forwarded = getHeaderString(req, 'x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() ?? null;
  return req.socket.remoteAddress ?? null;
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const map: Record<string, string> = {};
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(/[,;]+/)) {
    const eq = part.indexOf('=');
    if (eq > 0) {
      map[part.slice(0, eq).trim().toLowerCase()] = part.slice(eq + 1).trim();
    }
  }
  return map;
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function sendText(res: ServerResponse, statusCode: number, body: string): void {
  res.writeHead(statusCode, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(body);
}

function verifyInternalSecret(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function authenticateDevice(params: {
  req: IncomingMessage;
  serialNumber: string;
  endpoint: string;
  repository: GatewayRepository;
  encryptionKey: string | undefined;
}): Promise<{ ok: true; device: GatewayDeviceRecord } | { ok: false; statusCode: number; error: string }> {
  const found = await params.repository.findDeviceBySerial(params.serialNumber);
  if (!found) {
    await params.repository.appendSyncLog({
      organizationId: null,
      deviceId: null,
      serialNumber: params.serialNumber,
      level: 'warn',
      direction: 'inbound',
      endpoint: params.endpoint,
      message: `Rejected request from unknown device SN=${params.serialNumber}`,
    });
    return { ok: false, statusCode: 401, error: 'Unknown device serial number' };
  }

  const { device, credential } = found;
  if (!device.isActive || device.activeStatus !== 'active') {
    await params.repository.appendSyncLog({
      organizationId: device.organizationId,
      deviceId: device.id,
      serialNumber: device.serialNumber,
      level: 'warn',
      direction: 'inbound',
      endpoint: params.endpoint,
      message: `Rejected request for disabled/inactive device SN=${device.serialNumber}`,
    });
    return { ok: false, statusCode: 403, error: 'Device is inactive' };
  }

  if (!credential || credential.status !== 'active') {
    await params.repository.appendSyncLog({
      organizationId: device.organizationId,
      deviceId: device.id,
      serialNumber: device.serialNumber,
      level: 'error',
      direction: 'inbound',
      endpoint: params.endpoint,
      message: `No active credential provisioned for device SN=${device.serialNumber}`,
    });
    return { ok: false, statusCode: 401, error: 'Device credential not configured' };
  }

  if (credential.expiresAt && credential.expiresAt.getTime() < Date.now()) {
    await params.repository.appendSyncLog({
      organizationId: device.organizationId,
      deviceId: device.id,
      serialNumber: device.serialNumber,
      level: 'warn',
      direction: 'inbound',
      endpoint: params.endpoint,
      message: `Expired credential rejected for device SN=${device.serialNumber}`,
    });
    return { ok: false, statusCode: 401, error: 'Device credential expired' };
  }

  const authHeader = getHeaderString(params.req, 'authorization');
  const deviceTokenHeader = getHeaderString(params.req, 'x-device-token');
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : deviceTokenHeader;

  if (bearerToken) {
    if (!verifyCredentialSecret(bearerToken, credential.secretHash)) {
      await params.repository.appendSyncLog({
        organizationId: device.organizationId,
        deviceId: device.id,
        serialNumber: device.serialNumber,
        level: 'error',
        direction: 'inbound',
        endpoint: params.endpoint,
        message: `Invalid device credential token presented for SN=${device.serialNumber}`,
      });
      return { ok: false, statusCode: 401, error: 'Invalid device credentials' };
    }

    await params.repository.recordCredentialUse(credential.id, null);
    return { ok: true, device };
  }

  // Documented ZKTeco ADMS cookie verification: Cookie: token=<md5_hex>, timestamp=<unix>, session=<id>
  const cookies = parseCookies(getHeaderString(params.req, 'cookie'));
  const admsToken = cookies.token;
  if (admsToken && credential.encryptedSecret && params.encryptionKey) {
    const timestampHeader = cookies.timestamp ?? getHeaderString(params.req, 'x-device-timestamp');
    const sessionId = cookies.sessionid ?? cookies.session ?? timestampHeader ?? '';
    if (timestampHeader) {
      const tsNum = Number(timestampHeader);
      const tsMs = tsNum > 1e12 ? tsNum : tsNum * 1000;
      if (Number.isNaN(tsMs) || Math.abs(Date.now() - tsMs) > 5 * 60 * 1000) {
        return { ok: false, statusCode: 401, error: 'Stale ADMS replay timestamp' };
      }
      const nonceKey = `${admsToken}:${timestampHeader}`;
      if (credential.lastNonce && credential.lastNonce === nonceKey) {
        await params.repository.appendSyncLog({
          organizationId: device.organizationId,
          deviceId: device.id,
          serialNumber: device.serialNumber,
          level: 'error',
          direction: 'inbound',
          endpoint: params.endpoint,
          message: `Replay attempt blocked for SN=${device.serialNumber}`,
        });
        return { ok: false, statusCode: 401, error: 'Replay token rejected' };
      }
    }

    const plainSecret = decryptDeviceSecret(credential.encryptedSecret, params.encryptionKey);
    const valid = verifyAdmsRegistryToken(
      admsToken,
      plainSecret,
      device.serialNumber,
      sessionId,
    );
    if (!valid) {
      await params.repository.appendSyncLog({
        organizationId: device.organizationId,
        deviceId: device.id,
        serialNumber: device.serialNumber,
        level: 'error',
        direction: 'inbound',
        endpoint: params.endpoint,
        message: `Invalid ADMS cookie token for SN=${device.serialNumber}`,
      });
      return { ok: false, statusCode: 401, error: 'Invalid ADMS registry token' };
    }

    const nonceToSave = timestampHeader ? `${admsToken}:${timestampHeader}` : null;
    await params.repository.recordCredentialUse(credential.id, nonceToSave);
    return { ok: true, device };
  }

  await params.repository.appendSyncLog({
    organizationId: device.organizationId,
    deviceId: device.id,
    serialNumber: device.serialNumber,
    level: 'warn',
    direction: 'inbound',
    endpoint: params.endpoint,
    message: `Missing device authentication credentials for SN=${device.serialNumber}`,
  });
  return { ok: false, statusCode: 401, error: 'Missing device authentication credentials' };
}

export function createGatewayServer(options: GatewayServerOptions = {}): Server {
  const admsAdapter = new ZktecoAdmsAdapter();
  const tcpConnectorAdapter = new TcpSiteConnectorAdapter();
  const rateLimiter = new SlidingWindowRateLimiter(options.rateLimitMaxPerMinute ?? 300, 60_000);
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;

  return createServer(async (req, res) => {
    try {
      const parsedUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      const pathname = parsedUrl.pathname;
      const query: Record<string, string> = {};
      for (const [k, v] of parsedUrl.searchParams.entries()) {
        query[k] = v;
      }

      if (req.method === 'GET' && pathname === '/health') {
        sendJson(res, 200, buildHealthPayload());
        return;
      }

      if (!options.repository) {
        sendJson(res, 503, {
          error: 'Service Unavailable',
          message: 'ADMS Gateway database repository is not configured',
        });
        return;
      }

      const clientIp = extractClientIp(req);
      const snFromQuery = (query.SN ?? query.sn ?? query.serialNumber ?? '').trim();
      const rateLimitKey = snFromQuery ? `sn:${snFromQuery}` : `ip:${clientIp ?? 'unknown'}`;
      const limitCheck = rateLimiter.check(rateLimitKey);
      if (!limitCheck.allowed) {
        res.setHeader('Retry-After', String(limitCheck.retryAfterSeconds));
        sendJson(res, 429, { error: 'Too Many Requests', message: 'Device rate limit exceeded' });
        return;
      }

      if (pathname === '/internal/v1/sweep-offline' && req.method === 'POST') {
        if (
          !verifyInternalSecret(
            getHeaderString(req, 'x-internal-secret'),
            options.internalSecret,
          )
        ) {
          sendJson(res, 401, { error: 'Unauthorized' });
          return;
        }
        const markedOfflineCount = await options.repository.markStaleDevicesOffline();
        sendJson(res, 200, { markedOfflineCount });
        return;
      }

      const rawBody =
        req.method === 'POST' || req.method === 'PUT'
          ? await readBody(req, maxBodyBytes)
          : '';

      if (pathname === '/iclock/cdata' && req.method === 'GET') {
        const handshake = admsAdapter.parseHandshake(query, clientIp);
        const auth = await authenticateDevice({
          req,
          serialNumber: handshake.serialNumber,
          endpoint: 'GET /iclock/cdata',
          repository: options.repository,
          encryptionKey: options.encryptionKey,
        });
        if (!auth.ok) {
          sendText(res, auth.statusCode, `ERROR: ${auth.error}`);
          return;
        }

        await options.repository.touchDeviceSeen({
          deviceId: auth.device.id,
          ipAddress: clientIp,
          firmwareVersion: handshake.pushVersion,
        });
        await options.repository.appendSyncLog({
          organizationId: auth.device.organizationId,
          deviceId: auth.device.id,
          serialNumber: auth.device.serialNumber,
          level: 'info',
          direction: 'inbound',
          endpoint: 'GET /iclock/cdata',
          message: 'Device handshake completed',
          details: { pushVersion: handshake.pushVersion },
        });

        const payload = admsAdapter.formatHandshakeResponse({
          serialNumber: auth.device.serialNumber,
          attlogStamp: auth.device.lastStamp,
          opStamp: auth.device.lastOpStamp,
        });
        sendText(res, 200, payload);
        return;
      }

      if (pathname === '/iclock/registry' && req.method === 'POST') {
        if (!snFromQuery) {
          throw new MalformedPayloadError('Missing SN query parameter in /iclock/registry');
        }
        const auth = await authenticateDevice({
          req,
          serialNumber: snFromQuery,
          endpoint: 'POST /iclock/registry',
          repository: options.repository,
          encryptionKey: options.encryptionKey,
        });
        if (!auth.ok) {
          sendText(res, auth.statusCode, `ERROR: ${auth.error}`);
          return;
        }
        await options.repository.touchDeviceSeen({
          deviceId: auth.device.id,
          ipAddress: clientIp,
        });
        sendText(res, 200, `Registry=ok\nSN=${auth.device.serialNumber}\n`);
        return;
      }

      if (pathname === '/iclock/cdata' && req.method === 'POST') {
        if (!snFromQuery) {
          throw new MalformedPayloadError('Missing SN query parameter in POST /iclock/cdata');
        }
        const auth = await authenticateDevice({
          req,
          serialNumber: snFromQuery,
          endpoint: 'POST /iclock/cdata',
          repository: options.repository,
          encryptionKey: options.encryptionKey,
        });
        if (!auth.ok) {
          sendText(res, auth.statusCode, `ERROR: ${auth.error}`);
          return;
        }

        const table = (query.table ?? '').trim().toUpperCase();
        if (table === 'ATTLOG' || table === 'RTLOG' || !table) {
          let transactions;
          try {
            transactions = admsAdapter.parseAttendanceLogs(
              query,
              rawBody,
              auth.device.timezone,
            );
          } catch (err) {
            await options.repository.appendSyncLog({
              organizationId: auth.device.organizationId,
              deviceId: auth.device.id,
              serialNumber: auth.device.serialNumber,
              level: 'error',
              direction: 'inbound',
              endpoint: 'POST /iclock/cdata',
              message: err instanceof Error ? err.message : 'Malformed attendance payload',
              details: { table: table || 'ATTLOG' },
            });
            throw err;
          }

          const syncJobId = await options.repository.createSyncJob({
            organizationId: auth.device.organizationId,
            deviceId: auth.device.id,
            jobType: 'attlog_push',
            recordsReceived: transactions.length,
            metadata: { stamp: query.Stamp ?? null, table: table || 'ATTLOG' },
          });

          const ingestRes = await options.repository.ingestRawTransactions({
            organizationId: auth.device.organizationId,
            deviceId: auth.device.id,
            transactions,
          });

          await options.repository.completeSyncJob({
            jobId: syncJobId,
            status: 'completed',
            recordsInserted: ingestRes.insertedCount,
            recordsDeduplicated: ingestRes.deduplicatedCount,
            recordsFailed: 0,
          });

          await options.repository.touchDeviceSeen({
            deviceId: auth.device.id,
            ipAddress: clientIp,
            lastStamp: query.Stamp ?? undefined,
            markSynced: true,
          });

          await options.repository.appendSyncLog({
            organizationId: auth.device.organizationId,
            deviceId: auth.device.id,
            syncJobId,
            serialNumber: auth.device.serialNumber,
            level: 'info',
            direction: 'inbound',
            endpoint: 'POST /iclock/cdata',
            message: `Processed ATTLOG batch (${ingestRes.insertedCount} inserted, ${ingestRes.deduplicatedCount} deduplicated)`,
            details: { ...ingestRes, stamp: query.Stamp ?? null },
          });

          sendText(res, 200, admsAdapter.formatAcknowledgement(transactions.length));
          return;
        }

        if (table === 'OPERLOG' || table === 'OPTIONS' || table === 'USERINFO') {
          const hb = admsAdapter.parseHeartbeat(query, rawBody, clientIp);
          await options.repository.recordHeartbeat({
            organizationId: auth.device.organizationId,
            deviceId: auth.device.id,
            serialNumber: auth.device.serialNumber,
            firmwareVersion: hb.firmwareVersion,
            ipAddress: hb.ipAddress,
            employeeCount: hb.employeeCount,
            fingerprintCount: hb.fingerprintCount,
            faceCount: hb.faceCount,
            transactionCount: hb.transactionCount,
            payload: hb.rawPayload,
          });
          await options.repository.touchDeviceSeen({
            deviceId: auth.device.id,
            ipAddress: clientIp,
            firmwareVersion: hb.firmwareVersion,
            lastOpStamp: query.OpStamp ?? undefined,
            capabilities: hb.capabilities,
            markHeartbeat: true,
          });
          sendText(res, 200, admsAdapter.formatAcknowledgement());
          return;
        }

        throw new MalformedPayloadError(`Unsupported ADMS table '${table}'`);
      }

      if (pathname === '/iclock/getrequest' && req.method === 'GET') {
        if (!snFromQuery) {
          throw new MalformedPayloadError('Missing SN query parameter in /iclock/getrequest');
        }
        const auth = await authenticateDevice({
          req,
          serialNumber: snFromQuery,
          endpoint: 'GET /iclock/getrequest',
          repository: options.repository,
          encryptionKey: options.encryptionKey,
        });
        if (!auth.ok) {
          sendText(res, auth.statusCode, `ERROR: ${auth.error}`);
          return;
        }

        await options.repository.touchDeviceSeen({
          deviceId: auth.device.id,
          ipAddress: clientIp,
          markHeartbeat: true,
        });

        const commands = await options.repository.popPendingCommands(
          auth.device.id,
          auth.device.organizationId,
        );

        if (commands.length === 0) {
          sendText(res, 200, admsAdapter.formatAcknowledgement());
          return;
        }

        const commandLines: string[] = [];
        for (const cmd of commands) {
          commandLines.push(
            admsAdapter.formatCommandLine(cmd.commandSeq, cmd.commandType, cmd.commandPayload),
          );
        }

        await options.repository.appendSyncLog({
          organizationId: auth.device.organizationId,
          deviceId: auth.device.id,
          serialNumber: auth.device.serialNumber,
          level: 'info',
          direction: 'outbound',
          endpoint: 'GET /iclock/getrequest',
          message: `Dispatched ${commands.length} command(s) to device`,
          details: { commandSeqs: commands.map((c) => c.commandSeq) },
        });

        sendText(res, 200, `${commandLines.join('\n')}\n`);
        return;
      }

      if (pathname === '/iclock/devicecmd' && req.method === 'POST') {
        if (!snFromQuery) {
          throw new MalformedPayloadError('Missing SN query parameter in /iclock/devicecmd');
        }
        const auth = await authenticateDevice({
          req,
          serialNumber: snFromQuery,
          endpoint: 'POST /iclock/devicecmd',
          repository: options.repository,
          encryptionKey: options.encryptionKey,
        });
        if (!auth.ok) {
          sendText(res, auth.statusCode, `ERROR: ${auth.error}`);
          return;
        }

        const cmdResults = admsAdapter.parseCommandResults(rawBody);
        await options.repository.recordCommandResults({
          organizationId: auth.device.organizationId,
          deviceId: auth.device.id,
          results: cmdResults,
        });
        await options.repository.touchDeviceSeen({
          deviceId: auth.device.id,
          ipAddress: clientIp,
        });

        sendText(res, 200, admsAdapter.formatAcknowledgement());
        return;
      }

      if (pathname === '/connector/v1/ingest' && req.method === 'POST') {
        const hb = tcpConnectorAdapter.parseHeartbeat(query, rawBody, clientIp);
        const auth = await authenticateDevice({
          req,
          serialNumber: hb.serialNumber,
          endpoint: 'POST /connector/v1/ingest',
          repository: options.repository,
          encryptionKey: options.encryptionKey,
        });
        if (!auth.ok) {
          sendJson(res, auth.statusCode, { ok: false, error: auth.error });
          return;
        }

        const transactions = tcpConnectorAdapter.parseAttendanceLogs(
          query,
          rawBody,
          auth.device.timezone,
        );
        const ingestRes = await options.repository.ingestRawTransactions({
          organizationId: auth.device.organizationId,
          deviceId: auth.device.id,
          transactions,
        });
        await options.repository.recordHeartbeat({
          organizationId: auth.device.organizationId,
          deviceId: auth.device.id,
          serialNumber: auth.device.serialNumber,
          firmwareVersion: hb.firmwareVersion,
          ipAddress: clientIp,
          employeeCount: hb.employeeCount,
          fingerprintCount: null,
          faceCount: null,
          transactionCount: hb.transactionCount,
          payload: hb.rawPayload,
        });
        await options.repository.touchDeviceSeen({
          deviceId: auth.device.id,
          ipAddress: clientIp,
          firmwareVersion: hb.firmwareVersion,
          markSynced: transactions.length > 0,
          markHeartbeat: true,
        });
        sendJson(res, 200, { ok: true, ...ingestRes });
        return;
      }

      sendJson(res, 404, { error: 'Not Found', message: `Unsupported route ${pathname}` });
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        sendJson(res, 413, { error: 'Payload Too Large', message: err.message });
        return;
      }
      if (err instanceof MalformedPayloadError || err instanceof BiometricTemplateBlockedError) {
        sendText(res, err.statusCode, `ERROR: ${err.message}`);
        return;
      }
      const message = err instanceof Error ? err.message : 'Internal server error';
      sendJson(res, 500, { error: 'Internal Server Error', message });
    }
  });
}
