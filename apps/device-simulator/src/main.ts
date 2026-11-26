import { AdmsDeviceSimulator } from './simulator';

async function runCli(): Promise<void> {
  const gatewayUrl = process.env.GATEWAY_URL ?? 'http://127.0.0.1:4100';
  const serialNumber = process.env.DEVICE_SN;
  const credentialSecret = process.env.DEVICE_TOKEN;

  if (!serialNumber || !credentialSecret) {
    console.log('TimeOS Device Simulator');
    console.log('Set DEVICE_SN and DEVICE_TOKEN (and optional GATEWAY_URL) to run a live ADMS push.');
    return;
  }

  const sim = new AdmsDeviceSimulator({
    gatewayUrl,
    serialNumber,
    credentialSecret,
  });

  const hs = await sim.handshake();
  console.log('Handshake:', hs.status, hs.body.trim());
  if (hs.status >= 400) {
    process.exitCode = 1;
    return;
  }

  const now = new Date();
  const stampStr = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')} ${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}:${String(now.getUTCSeconds()).padStart(2, '0')}`;
  const pin = process.env.SIMULATOR_EMPLOYEE_PIN ?? '1001';

  const push = await sim.pushAttendance([
    { employeePin: pin, deviceTimestamp: stampStr, punchState: '0', verifyMode: '1' },
  ]);
  console.log('Attendance push:', push.status, push.body.trim());
  if (push.status >= 400) {
    process.exitCode = 1;
  }
}

void runCli().catch((err: unknown) => {
  console.error('Device simulator failed:', err);
  process.exit(1);
});
