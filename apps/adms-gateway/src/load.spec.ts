import type { Server } from 'node:http';
import { encryptDeviceSecret, generateDeviceCredential } from '@timeos/device-adapters';
import { DeviceProtocol } from '@timeos/shared';
import { InMemoryGatewayRepository } from './repository/in-memory-gateway.repository';
import { createGatewayServer } from './server';

const ENC_KEY = 'phase10-gateway-load-encryption-key';
const INTERNAL_SECRET = 'phase10-gateway-load-internal-secret';

describe('Phase 10 ADMS Gateway Burst Load & Rate-Limit Verification', () => {
  it('handles 5 concurrent devices ingesting 150 ATTLOG punches with zero errors and accurate retry dedup', async () => {
    const repo = new InMemoryGatewayRepository();
    const secrets = new Map<string, string>();

    for (let d = 1; d <= 5; d += 1) {
      const sn = `ZK-LOAD-0${d}`;
      const cred = generateDeviceCredential();
      secrets.set(sn, cred.rawSecret);

      repo.seedDevice(
        {
          id: `00000000-0000-4000-8000-00000000000${d}`,
          organizationId: '11111111-1111-4111-8111-111111111111',
          branchId: null,
          serialNumber: sn,
          protocol: DeviceProtocol.ADMS_PUSH,
          timezone: 'Asia/Dubai',
          connectionStatus: 'pending_registration',
          activeStatus: 'active',
          isActive: true,
          lastStamp: null,
          lastOpStamp: null,
          lastSeenAt: null,
          offlineThresholdSeconds: 120,
        },
        {
          id: `cred-load-${d}`,
          authScheme: 'bearer_token',
          secretHash: cred.secretHash,
          encryptedSecret: encryptDeviceSecret(cred.rawSecret, ENC_KEY),
          status: 'active',
          lastNonce: null,
          expiresAt: null,
        },
      );
    }

    const server: Server = createGatewayServer({
      repository: repo,
      encryptionKey: ENC_KEY,
      internalSecret: INTERNAL_SECRET,
      rateLimitMaxPerMinute: 1000,
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const startMs = Date.now();

      // 1. Concurrent device handshakes
      const handshakes = await Promise.all(
        Array.from(secrets.entries()).map(([sn, secret]) =>
          fetch(`${baseUrl}/iclock/cdata?SN=${sn}&options=all&pushver=3.1.2`, {
            headers: { Authorization: `Bearer ${secret}` },
          }),
        ),
      );
      expect(handshakes.every((r) => r.status === 200)).toBe(true);

      // 2. Concurrent burst of 30 punches per device (150 punches total across 15 batches)
      const batchRequests: Promise<Response>[] = [];
      for (const [sn, secret] of secrets.entries()) {
        for (let batch = 0; batch < 3; batch += 1) {
          const lines: string[] = [];
          for (let i = 0; i < 10; i += 1) {
            const idx = batch * 10 + i;
            const sec = String(idx % 60).padStart(2, '0');
            lines.push(`EMP-${sn}-${idx}\t2026-11-25 08:15:${sec}\t0\t15\t0\t0\t${sn}-${idx}`);
          }
          batchRequests.push(
            fetch(`${baseUrl}/iclock/cdata?SN=${sn}&table=ATTLOG&Stamp=900${batch}`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${secret}`,
                'Content-Type': 'text/plain',
              },
              body: lines.join('\n'),
            }),
          );
        }
      }

      const batchResponses = await Promise.all(batchRequests);
      for (const res of batchResponses) {
        expect(res.status).toBe(200);
        const text = await res.text();
        expect(text).toContain('OK:10');
      }

      // 3. Replay one batch from ZK-LOAD-01 (device retry after dropped ACK) -> 0 duplicate inserts added
      const replayRes = await fetch(
        `${baseUrl}/iclock/cdata?SN=ZK-LOAD-01&table=ATTLOG&Stamp=9000`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${secrets.get('ZK-LOAD-01')}`,
            'Content-Type': 'text/plain',
          },
          body: Array.from({ length: 10 }, (_, i) => {
            const sec = String(i).padStart(2, '0');
            return `EMP-ZK-LOAD-01-${i}\t2026-11-25 08:15:${sec}\t0\t15\t0\t0\tZK-LOAD-01-${i}`;
          }).join('\n'),
        },
      );
      expect(replayRes.status).toBe(200);
      expect(await replayRes.text()).toBe('OK:10');
      expect(repo.transactions).toHaveLength(150);

      const elapsedMs = Date.now() - startMs;
      expect(elapsedMs).toBeLessThan(10_000);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('throttles flooded ADMS requests with HTTP 429 and Retry-After header', async () => {
    const repo = new InMemoryGatewayRepository();
    const cred = generateDeviceCredential();
    repo.seedDevice(
      {
        id: '00000000-0000-4000-8000-000000000099',
        organizationId: '11111111-1111-4111-8111-111111111111',
        branchId: null,
        serialNumber: 'ZK-FLOOD-01',
        protocol: DeviceProtocol.ADMS_PUSH,
        timezone: 'UTC',
        connectionStatus: 'online',
        activeStatus: 'active',
        isActive: true,
        lastStamp: null,
        lastOpStamp: null,
        lastSeenAt: null,
        offlineThresholdSeconds: 120,
      },
      {
        id: 'cred-flood',
        authScheme: 'bearer_token',
        secretHash: cred.secretHash,
        encryptedSecret: encryptDeviceSecret(cred.rawSecret, ENC_KEY),
        status: 'active',
        lastNonce: null,
        expiresAt: null,
      },
    );

    const server: Server = createGatewayServer({
      repository: repo,
      encryptionKey: ENC_KEY,
      internalSecret: INTERNAL_SECRET,
      rateLimitMaxPerMinute: 3,
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const statuses: number[] = [];
      let retryAfter: string | null = null;
      for (let i = 0; i < 5; i += 1) {
        const res = await fetch(`${baseUrl}/iclock/cdata?SN=ZK-FLOOD-01&options=all`, {
          headers: { Authorization: `Bearer ${cred.rawSecret}` },
        });
        statuses.push(res.status);
        if (res.status === 429) {
          retryAfter = res.headers.get('retry-after');
        }
      }

      expect(statuses.slice(0, 3)).toEqual([200, 200, 200]);
      expect(statuses.slice(3)).toEqual([429, 429]);
      expect(Number(retryAfter)).toBeGreaterThanOrEqual(1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
