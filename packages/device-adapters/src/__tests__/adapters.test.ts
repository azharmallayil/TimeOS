import { describe, it, expect } from 'vitest';
import { DeviceProtocol } from '@timeos/shared';
import {
  BiometricTemplateBlockedError,
  MalformedPayloadError,
  TcpSiteConnectorAdapter,
  ZktecoAdmsAdapter,
  computeAdmsRegistryToken,
  convertDeviceTimestampToUtc,
  decryptDeviceSecret,
  encryptDeviceSecret,
  generateDeviceCredential,
  getDeviceProtocolAdapter,
  verifyAdmsRegistryToken,
  verifyCredentialSecret,
} from '../index';

describe('@timeos/device-adapters', () => {
  it('converts local terminal timestamps accurately with device IANA timezone', () => {
    const dubai = convertDeviceTimestampToUtc('2026-11-25 08:30:00', 'Asia/Dubai');
    expect(dubai.toISOString()).toBe('2026-11-25T04:30:00.000Z');

    const nyWinter = convertDeviceTimestampToUtc('2026-01-15 09:00:00', 'America/New_York');
    expect(nyWinter.toISOString()).toBe('2026-01-15T14:00:00.000Z');

    const nySummer = convertDeviceTimestampToUtc('2026-07-15 09:00:00', 'America/New_York');
    expect(nySummer.toISOString()).toBe('2026-07-15T13:00:00.000Z');
  });

  it('parses ZKTeco ATTLOG lines cleanly and computes deterministic payload hashes', () => {
    const adapter = new ZktecoAdmsAdapter();
    const body = '1001\t2026-11-25 08:00:05\t0\t15\t0\t0\n1001\t2026-11-25 08:00:09\t0\t15\t0\t0\n';

    const parsed = adapter.parseAttendanceLogs({ SN: 'ZK-V5L-001', table: 'ATTLOG' }, body, 'UTC');
    expect(parsed).toHaveLength(2);
    expect(parsed[0].employeeDeviceIdentifier).toBe('1001');
    expect(parsed[0].punchType).toBe('check_in');
    expect(parsed[0].verificationMode).toBe('face');
    expect(parsed[0].deviceTimestampUtc.toISOString()).toBe('2026-11-25T08:00:05.000Z');
    // Different punch timestamps (4s apart) MUST produce distinct hashes so rapid legitimate punches are preserved
    expect(parsed[0].payloadHash).not.toBe(parsed[1].payloadHash);

    // Exact same raw line pushed twice produces identical hash for idempotency
    const retryParsed = adapter.parseAttendanceLogs(
      { SN: 'ZK-V5L-001', table: 'ATTLOG' },
      '1001\t2026-11-25 08:00:05\t0\t15\t0\t0',
      'UTC',
    );
    expect(retryParsed[0].payloadHash).toBe(parsed[0].payloadHash);
  });

  it('rejects malformed ATTLOG lines and blocks biometric template transfer commands', () => {
    const adapter = new ZktecoAdmsAdapter();
    expect(() =>
      adapter.parseAttendanceLogs({ SN: 'ZK-01' }, 'corrupted-single-field', 'UTC'),
    ).toThrow(MalformedPayloadError);

    expect(() =>
      adapter.formatCommandLine(101, 'UPDATE_USERINFO', 'BIODATA Pin=1\tTmp=ABC'),
    ).toThrow(BiometricTemplateBlockedError);

    expect(adapter.formatCommandLine(101, 'CHECK', '')).toBe('C:101:CHECK');
    expect(adapter.formatCommandLine(102, 'INFO', '')).toBe('C:102:INFO');
  });

  it('parses ADMS command receipts and generates/verifies encrypted credentials', () => {
    const adapter = new ZktecoAdmsAdapter();
    const acks = adapter.parseCommandResults('ID=101&Return=0&CmdReturn=0\nID=102&Return=-1');
    expect(acks).toEqual([
      {
        commandSeq: 101,
        returnCode: 0,
        cmdReturn: '0',
        rawResponse: 'ID=101&Return=0&CmdReturn=0',
      },
      {
        commandSeq: 102,
        returnCode: -1,
        cmdReturn: null,
        rawResponse: 'ID=102&Return=-1',
      },
    ]);

    const cred = generateDeviceCredential();
    expect(verifyCredentialSecret(cred.rawSecret, cred.secretHash)).toBe(true);
    expect(verifyCredentialSecret('wrong-secret', cred.secretHash)).toBe(false);

    const encKey = 'test-gateway-encryption-key-material';
    const cipher = encryptDeviceSecret(cred.rawSecret, encKey);
    expect(decryptDeviceSecret(cipher, encKey)).toBe(cred.rawSecret);

    const token = computeAdmsRegistryToken('REG123', 'ZK-001', 'sess-9');
    expect(verifyAdmsRegistryToken(token, 'REG123', 'ZK-001', 'sess-9')).toBe(true);
    expect(verifyAdmsRegistryToken(token, 'WRONG', 'ZK-001', 'sess-9')).toBe(false);
  });

  it('supports TCP site connector adapter via factory without exposing port 4370', () => {
    const adapter = getDeviceProtocolAdapter(DeviceProtocol.TCP_CONNECTOR);
    expect(adapter).toBeInstanceOf(TcpSiteConnectorAdapter);

    const punches = adapter.parseAttendanceLogs(
      {},
      JSON.stringify({
        serialNumber: 'LEGACY-F22-1',
        punches: [
          {
            employeePin: 'E42',
            deviceTimestamp: '2026-11-25 17:05:00',
            punchState: 'out',
            verifyMode: 'fingerprint',
            transactionId: 'tx-500',
          },
        ],
      }),
      'Asia/Dubai',
    );
    expect(punches).toHaveLength(1);
    expect(punches[0].punchType).toBe('check_out');
    expect(punches[0].verificationMode).toBe('fingerprint');
    expect(punches[0].deviceTimestampUtc.toISOString()).toBe('2026-11-25T13:05:00.000Z');
  });
});
