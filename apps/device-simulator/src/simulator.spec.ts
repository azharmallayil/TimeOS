import { AdmsDeviceSimulator } from './simulator';

describe('AdmsDeviceSimulator', () => {
  it('formats standard tab-delimited ATTLOG payloads cleanly', () => {
    const sim = new AdmsDeviceSimulator({
      gatewayUrl: 'http://127.0.0.1:4100',
      serialNumber: 'ZK-SIM-01',
      credentialSecret: 'secret-token',
    });

    const body = sim.formatAttlogLines([
      {
        employeePin: '1001',
        deviceTimestamp: '2026-11-25 08:30:00',
        punchState: '0',
        verifyMode: '15',
      },
      {
        employeePin: '1002',
        deviceTimestamp: '2026-11-25 08:31:15',
        punchState: '1',
        verifyMode: '1',
        txId: 'tx-2',
      },
    ]);

    expect(body).toBe(
      '1001\t2026-11-25 08:30:00\t0\t15\t0\t0\t\n1002\t2026-11-25 08:31:15\t1\t1\t0\t0\ttx-2',
    );
  });
});
