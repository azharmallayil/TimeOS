import { computeAdmsRegistryToken } from '@timeos/device-adapters';

export interface SimulatorPunch {
  employeePin: string;
  deviceTimestamp: string; // e.g. '2026-11-25 08:30:00'
  punchState?: string; // '0' (in), '1' (out), etc.
  verifyMode?: string; // '1' (fingerprint), '15' (face), '2' (card)
  workCode?: string;
  txId?: string;
}

export interface SimulatorConfig {
  gatewayUrl: string;
  serialNumber: string;
  credentialSecret: string;
  authMode?: 'bearer' | 'adms_cookie';
}

export interface SimulatorResponse {
  status: number;
  body: string;
}

export interface PolledCommand {
  seq: number;
  rawLine: string;
}

export class AdmsDeviceSimulator {
  private readonly baseUrl: string;
  private readonly authMode: 'bearer' | 'adms_cookie';

  constructor(private readonly config: SimulatorConfig) {
    this.baseUrl = config.gatewayUrl.replace(/\/$/, '');
    this.authMode = config.authMode ?? 'bearer';
  }

  private buildAuthHeaders(timestampOverrideMs?: number): Record<string, string> {
    if (this.authMode === 'adms_cookie') {
      const ts = String(Math.floor((timestampOverrideMs ?? Date.now()) / 1000));
      const token = computeAdmsRegistryToken(
        this.config.credentialSecret,
        this.config.serialNumber,
        ts,
      );
      return {
        Cookie: `token=${token}; session=${ts}; timestamp=${ts}`,
      };
    }

    return {
      Authorization: `Bearer ${this.config.credentialSecret}`,
    };
  }

  formatAttlogLines(punches: SimulatorPunch[]): string {
    return punches
      .map((p) => {
        const cols = [
          p.employeePin,
          p.deviceTimestamp,
          p.punchState ?? '0',
          p.verifyMode ?? '1',
          p.workCode ?? '0',
          '0',
          p.txId ?? '',
        ];
        return cols.join('\t');
      })
      .join('\n');
  }

  async handshake(pushVersion = '3.1.2'): Promise<SimulatorResponse> {
    const qs = new URLSearchParams({
      SN: this.config.serialNumber,
      options: 'all',
      pushver: pushVersion,
    });
    const res = await fetch(`${this.baseUrl}/iclock/cdata?${qs.toString()}`, {
      method: 'GET',
      headers: this.buildAuthHeaders(),
    });
    return { status: res.status, body: await res.text() };
  }

  async register(): Promise<SimulatorResponse> {
    const qs = new URLSearchParams({ SN: this.config.serialNumber });
    const res = await fetch(`${this.baseUrl}/iclock/registry?${qs.toString()}`, {
      method: 'POST',
      headers: this.buildAuthHeaders(),
      body: '',
    });
    return { status: res.status, body: await res.text() };
  }

  async sendHeartbeat(telemetry: {
    firmwareVersion?: string;
    employeeCount?: number;
    fingerprintCount?: number;
    faceCount?: number;
    transactionCount?: number;
    opStamp?: string;
  }): Promise<SimulatorResponse> {
    const qs = new URLSearchParams({
      SN: this.config.serialNumber,
      table: 'options',
      ...(telemetry.opStamp ? { OpStamp: telemetry.opStamp } : {}),
    });
    const lines = [
      `~SerialNumber=${this.config.serialNumber}`,
      ...(telemetry.firmwareVersion ? [`FWVersion=${telemetry.firmwareVersion}`] : []),
      ...(telemetry.employeeCount !== undefined ? [`UserCount=${telemetry.employeeCount}`] : []),
      ...(telemetry.fingerprintCount !== undefined ? [`FPCount=${telemetry.fingerprintCount}`] : []),
      ...(telemetry.faceCount !== undefined ? [`FaceCount=${telemetry.faceCount}`] : []),
      ...(telemetry.transactionCount !== undefined
        ? [`TransactionCount=${telemetry.transactionCount}`]
        : []),
    ];
    const res = await fetch(`${this.baseUrl}/iclock/cdata?${qs.toString()}`, {
      method: 'POST',
      headers: {
        ...this.buildAuthHeaders(),
        'Content-Type': 'text/plain; charset=utf-8',
      },
      body: lines.join('\n'),
    });
    return { status: res.status, body: await res.text() };
  }

  async pushAttendance(
    punches: SimulatorPunch[],
    options?: { stamp?: string; rawBodyOverride?: string; table?: string },
  ): Promise<SimulatorResponse> {
    const qs = new URLSearchParams({
      SN: this.config.serialNumber,
      table: options?.table ?? 'ATTLOG',
      ...(options?.stamp ? { Stamp: options.stamp } : {}),
    });
    const body = options?.rawBodyOverride ?? this.formatAttlogLines(punches);
    const res = await fetch(`${this.baseUrl}/iclock/cdata?${qs.toString()}`, {
      method: 'POST',
      headers: {
        ...this.buildAuthHeaders(),
        'Content-Type': 'text/plain; charset=utf-8',
      },
      body,
    });
    return { status: res.status, body: await res.text() };
  }

  async pollCommands(): Promise<{ status: number; body: string; commands: PolledCommand[] }> {
    const qs = new URLSearchParams({ SN: this.config.serialNumber });
    const res = await fetch(`${this.baseUrl}/iclock/getrequest?${qs.toString()}`, {
      method: 'GET',
      headers: this.buildAuthHeaders(),
    });
    const body = await res.text();
    const commands: PolledCommand[] = [];
    for (const line of body.split(/\r?\n/)) {
      const match = /^C:(\d+):/.exec(line.trim());
      if (match) {
        commands.push({ seq: Number(match[1]), rawLine: line.trim() });
      }
    }
    return { status: res.status, body, commands };
  }

  async acknowledgeCommand(
    commandSeq: number,
    returnCode = 0,
    cmdReturn = '0',
  ): Promise<SimulatorResponse> {
    const qs = new URLSearchParams({ SN: this.config.serialNumber });
    const body = `ID=${commandSeq}&Return=${returnCode}&CmdReturn=${cmdReturn}`;
    const res = await fetch(`${this.baseUrl}/iclock/devicecmd?${qs.toString()}`, {
      method: 'POST',
      headers: {
        ...this.buildAuthHeaders(),
        'Content-Type': 'text/plain; charset=utf-8',
      },
      body,
    });
    return { status: res.status, body: await res.text() };
  }
}
