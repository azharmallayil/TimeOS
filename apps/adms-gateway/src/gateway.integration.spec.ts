import http, { type Server } from 'node:http';
import {
  computeAdmsRegistryToken,
  encryptDeviceSecret,
  generateDeviceCredential,
} from '@timeos/device-adapters';
import { DeviceProtocol } from '@timeos/shared';
import { InMemoryGatewayRepository } from './repository/in-memory-gateway.repository';
import { createGatewayServer } from './server';

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
const DEV_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DEV_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const DEV_C_TCP = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ENC_KEY = 'phase3-gateway-encryption-key-test';
const INTERNAL_SECRET = 'phase3-internal-secret-test';

describe('ADMS Gateway Full Protocol & Security Integration Matrix', () => {
  let server: Server;
  let baseUrl: string;
  let repo: InMemoryGatewayRepository;
  let secretA: string;
  let secretB: string;
  let secretC: string;

  beforeEach(async () => {
    repo = new InMemoryGatewayRepository();
    const credA = generateDeviceCredential();
    const credB = generateDeviceCredential();
    const credC = generateDeviceCredential();
    secretA = credA.rawSecret;
    secretB = credB.rawSecret;
    secretC = credC.rawSecret;

    repo.seedDevice(
      {
        id: DEV_A,
        organizationId: ORG_A,
        branchId: null,
        serialNumber: 'ZK-ORG-A-01',
        protocol: DeviceProtocol.ADMS_PUSH,
        timezone: 'Asia/Dubai',
        connectionStatus: 'pending_registration',
        activeStatus: 'active',
        isActive: true,
        lastStamp: null,
        lastOpStamp: null,
        lastSeenAt: null,
        offlineThresholdSeconds: 60,
      },
      {
        id: 'cred-a',
        authScheme: 'bearer_token',
        secretHash: credA.secretHash,
        encryptedSecret: encryptDeviceSecret(credA.rawSecret, ENC_KEY),
        status: 'active',
        lastNonce: null,
        expiresAt: null,
      },
    );

    repo.seedDevice(
      {
        id: DEV_B,
        organizationId: ORG_B,
        branchId: null,
        serialNumber: 'ZK-ORG-B-01',
        protocol: DeviceProtocol.ADMS_PUSH,
        timezone: 'UTC',
        connectionStatus: 'pending_registration',
        activeStatus: 'active',
        isActive: true,
        lastStamp: null,
        lastOpStamp: null,
        lastSeenAt: null,
        offlineThresholdSeconds: 60,
      },
      {
        id: 'cred-b',
        authScheme: 'bearer_token',
        secretHash: credB.secretHash,
        encryptedSecret: encryptDeviceSecret(credB.rawSecret, ENC_KEY),
        status: 'active',
        lastNonce: null,
        expiresAt: null,
      },
    );

    repo.seedDevice(
      {
        id: DEV_C_TCP,
        organizationId: ORG_A,
        branchId: null,
        serialNumber: 'LEGACY-F22-01',
        protocol: DeviceProtocol.TCP_CONNECTOR,
        timezone: 'UTC',
        connectionStatus: 'pending_registration',
        activeStatus: 'active',
        isActive: true,
        lastStamp: null,
        lastOpStamp: null,
        lastSeenAt: null,
        offlineThresholdSeconds: 300,
      },
      {
        id: 'cred-c',
        authScheme: 'site_connector_key',
        secretHash: credC.secretHash,
        encryptedSecret: encryptDeviceSecret(credC.rawSecret, ENC_KEY),
        status: 'active',
        lastNonce: null,
        expiresAt: null,
      },
    );

    server = createGatewayServer({
      repository: repo,
      encryptionKey: ENC_KEY,
      internalSecret: INTERNAL_SECRET,
      maxBodyBytes: 4096,
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('1. handles valid device handshake, registry, heartbeat, and ADMS cookie auth', async () => {
    const hs = await fetch(`${baseUrl}/iclock/cdata?SN=ZK-ORG-A-01&options=all&pushver=3.1.2`, {
      headers: { Authorization: `Bearer ${secretA}` },
    });
    expect(hs.status).toBe(200);
    const hsBody = await hs.text();
    expect(hsBody).toContain('GET OPTION FROM: ZK-ORG-A-01');
    expect(repo.devices.get('ZK-ORG-A-01')?.connectionStatus).toBe('online');

    // Also test ZKTeco ADMS cookie MD5 handshake + replay protection
    const ts = String(Math.floor(Date.now() / 1000));
    const md5Token = computeAdmsRegistryToken(secretA, 'ZK-ORG-A-01', ts);
    const reg = await fetch(`${baseUrl}/iclock/registry?SN=ZK-ORG-A-01`, {
      method: 'POST',
      headers: { Cookie: `token=${md5Token}; session=${ts}; timestamp=${ts}` },
    });
    expect(reg.status).toBe(200);
    expect(await reg.text()).toContain('Registry=ok');

    // Replaying exact same timestamp + token is rejected
    const replay = await fetch(`${baseUrl}/iclock/registry?SN=ZK-ORG-A-01`, {
      method: 'POST',
      headers: { Cookie: `token=${md5Token}; session=${ts}; timestamp=${ts}` },
    });
    expect(replay.status).toBe(401);

    const hb = await fetch(`${baseUrl}/iclock/cdata?SN=ZK-ORG-A-01&table=options&OpStamp=50`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretA}` },
      body: 'FWVersion=Ver 8.0.4\nUserCount=42\nFPCount=80\nFaceCount=40\nTransactionCount=300',
    });
    expect(hb.status).toBe(200);
    expect(repo.heartbeats).toHaveLength(1);
    expect(repo.heartbeats[0].employeeCount).toBe(42);
  });

  it('2. rejects unknown device serial numbers with 401 and logs warning', async () => {
    const res = await fetch(`${baseUrl}/iclock/cdata?SN=UNKNOWN-999&options=all`, {
      headers: { Authorization: `Bearer ${secretA}` },
    });
    expect(res.status).toBe(401);
    expect(repo.syncLogs.some((l) => l.serialNumber === 'UNKNOWN-999' && l.level === 'warn')).toBe(
      true,
    );
  });

  it('3. rejects invalid credentials cleanly and preserves error audit log', async () => {
    const res = await fetch(`${baseUrl}/iclock/cdata?SN=ZK-ORG-A-01&table=ATTLOG`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tdv_invalid_token_value' },
      body: '1001\t2026-11-25 08:30:00\t0\t15\t0\t0',
    });
    expect(res.status).toBe(401);
    expect(repo.transactions).toHaveLength(0);
    expect(repo.syncLogs.some((l) => l.level === 'error' && l.deviceId === DEV_A)).toBe(true);
  });

  it('4 & 5. deduplicates replayed ATTLOG retries while preserving rapid legitimate & delayed punches', async () => {
    repo.employeeMappings.set(`${DEV_A}:1001`, 'emp-1001');

    // First push: 2 rapid legitimate punches (3 seconds apart) + 1 delayed offline punch from 3 days earlier
    const batchBody = [
      '1001\t2026-11-22 07:45:00\t0\t15\t0\t0',
      '1001\t2026-11-25 08:00:01\t0\t15\t0\t0',
      '1001\t2026-11-25 08:00:04\t0\t15\t0\t0',
    ].join('\n');

    const first = await fetch(`${baseUrl}/iclock/cdata?SN=ZK-ORG-A-01&table=ATTLOG&Stamp=200`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretA}` },
      body: batchBody,
    });
    expect(first.status).toBe(200);
    expect(await first.text()).toBe('OK:3');
    expect(repo.transactions).toHaveLength(3);
    // Verify Asia/Dubai +04:00 normalization -> 07:45 Dubai = 03:45 UTC
    expect(repo.transactions[0].deviceTimestampUtc.toISOString()).toBe('2026-11-22T03:45:00.000Z');
    expect(repo.transactions[0].employeeId).toBe('emp-1001');

    // Network retry re-sending the exact same batch must idempotently deduplicate without discarding or throwing
    const retry = await fetch(`${baseUrl}/iclock/cdata?SN=ZK-ORG-A-01&table=ATTLOG&Stamp=200`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretA}` },
      body: batchBody,
    });
    expect(retry.status).toBe(200);
    expect(repo.transactions).toHaveLength(3);
    const jobs = Array.from(repo.syncJobs.values());
    expect(jobs[1].recordsDeduplicated).toBe(3);
    expect(jobs[1].recordsInserted).toBe(0);
  });

  it('6. handles abrupt client disconnection mid-upload and clean recovery resend', async () => {
    const parsedUrl = new URL(`${baseUrl}/iclock/cdata?SN=ZK-ORG-A-01&table=ATTLOG`);
    await new Promise<void>((resolve) => {
      const req = http.request({
        hostname: parsedUrl.hostname,
        port: Number(parsedUrl.port),
        path: `${parsedUrl.pathname}${parsedUrl.search}`,
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretA}`,
          'Content-Length': '200',
        },
      });
      req.on('error', () => resolve());
      req.write('1001\t2026-11-25 09:00:00');
      setTimeout(() => req.destroy(), 15);
    });

    expect(repo.transactions).toHaveLength(0);

    // Subsequent full retry succeeds completely
    const recover = await fetch(`${baseUrl}/iclock/cdata?SN=ZK-ORG-A-01&table=ATTLOG&Stamp=201`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretA}` },
      body: '1001\t2026-11-25 09:00:00\t0\t1\t0\t0',
    });
    expect(recover.status).toBe(200);
    expect(repo.transactions).toHaveLength(1);
  });

  it('7. rejects malformed ATTLOG and oversized payloads with 400/413 and logs error', async () => {
    const malformed = await fetch(`${baseUrl}/iclock/cdata?SN=ZK-ORG-A-01&table=ATTLOG`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretA}` },
      body: 'broken-unformatted-row',
    });
    expect(malformed.status).toBe(400);
    expect(repo.syncLogs.some((l) => l.level === 'error' && l.endpoint === 'POST /iclock/cdata')).toBe(
      true,
    );

    const oversized = await fetch(`${baseUrl}/iclock/cdata?SN=ZK-ORG-A-01&table=ATTLOG`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretA}` },
      body: 'X'.repeat(5000),
    });
    expect(oversized.status).toBe(413);
  });

  it('8 & 9. detects stale offline devices and restores online status on recovery heartbeat', async () => {
    await fetch(`${baseUrl}/iclock/cdata?SN=ZK-ORG-A-01&options=all`, {
      headers: { Authorization: `Bearer ${secretA}` },
    });
    const dev = repo.devices.get('ZK-ORG-A-01')!;
    expect(dev.connectionStatus).toBe('online');

    // Simulate 120s elapsed without heartbeats (> 60s threshold)
    dev.lastSeenAt = new Date(Date.now() - 120_000);
    const sweep = await fetch(`${baseUrl}/internal/v1/sweep-offline`, {
      method: 'POST',
      headers: { 'x-internal-secret': INTERNAL_SECRET },
    });
    expect(sweep.status).toBe(200);
    const sweepJson = (await sweep.json()) as { markedOfflineCount: number };
    expect(sweepJson.markedOfflineCount).toBe(1);
    expect(repo.devices.get('ZK-ORG-A-01')?.connectionStatus).toBe('offline');

    // Returning online via handshake/heartbeat restores online status
    const recover = await fetch(`${baseUrl}/iclock/cdata?SN=ZK-ORG-A-01&table=options`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretA}` },
      body: 'UserCount=10',
    });
    expect(recover.status).toBe(200);
    expect(repo.devices.get('ZK-ORG-A-01')?.connectionStatus).toBe('online');
  });

  it('10. isolates organizations, credentials, and outbound command queues strictly by device/tenant', async () => {
    repo.queueCommand(ORG_A, DEV_A, 101, 'INFO', '');
    repo.queueCommand(ORG_B, DEV_B, 102, 'CHECK', '');

    // Org A credential cannot be used with Org B serial
    const crossCred = await fetch(`${baseUrl}/iclock/getrequest?SN=ZK-ORG-B-01`, {
      headers: { Authorization: `Bearer ${secretA}` },
    });
    expect(crossCred.status).toBe(401);

    // Org B terminal receives ONLY Org B command C:102:CHECK, never Org A's C:101:INFO
    const pollB = await fetch(`${baseUrl}/iclock/getrequest?SN=ZK-ORG-B-01`, {
      headers: { Authorization: `Bearer ${secretB}` },
    });
    expect(pollB.status).toBe(200);
    const pollBText = await pollB.text();
    expect(pollBText).toContain('C:102:CHECK');
    expect(pollBText).not.toContain('C:101:INFO');

    // Device B acknowledges C:102
    const ackB = await fetch(`${baseUrl}/iclock/devicecmd?SN=ZK-ORG-B-01`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretB}` },
      body: 'ID=102&Return=0&CmdReturn=OK',
    });
    expect(ackB.status).toBe(200);
    expect(repo.commandResults).toHaveLength(1);
    expect(repo.commands.find((c) => c.commandSeq === 102)?.status).toBe('acknowledged');
    expect(repo.commands.find((c) => c.commandSeq === 101)?.status).toBe('pending');

    // Outbound TCP site connector route ingests legacy device batch cleanly
    const tcpIngest = await fetch(`${baseUrl}/connector/v1/ingest`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretC}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        serialNumber: 'LEGACY-F22-01',
        firmwareVersion: 'TCP-Connector-1.0',
        punches: [
          {
            employeePin: '9001',
            deviceTimestamp: '2026-11-25 18:10:00',
            punchState: '1',
            verifyMode: '1',
            transactionId: 'tcp-9001',
          },
        ],
      }),
    });
    expect(tcpIngest.status).toBe(200);
    const tcpJson = (await tcpIngest.json()) as { insertedCount: number };
    expect(tcpJson.insertedCount).toBe(1);
  });
});
