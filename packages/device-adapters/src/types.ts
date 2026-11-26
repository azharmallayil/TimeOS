import { AppError, type DeviceCommandType, DeviceProtocol } from '@timeos/shared';

export type CanonicalPunchType =
  | 'check_in'
  | 'check_out'
  | 'break_out'
  | 'break_in'
  | 'overtime_in'
  | 'overtime_out'
  | 'unknown';

export type CanonicalVerificationMode =
  | 'password'
  | 'fingerprint'
  | 'rfid_card'
  | 'face'
  | 'palm'
  | 'multi'
  | 'mobile'
  | 'unknown';

export class MalformedPayloadError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'MALFORMED_DEVICE_PAYLOAD', 400, details);
    this.name = 'MalformedPayloadError';
  }
}

export class BiometricTemplateBlockedError extends AppError {
  constructor(message = 'Biometric template transfer is disabled until device permissions are verified') {
    super(message, 'BIOMETRIC_TEMPLATE_BLOCKED', 403);
    this.name = 'BiometricTemplateBlockedError';
  }
}

export interface ParsedHandshake {
  serialNumber: string;
  pushVersion: string | null;
  optionsRequested: boolean;
  ipAddress: string | null;
  rawQuery: Record<string, string>;
}

export interface ParsedHeartbeat {
  serialNumber: string;
  firmwareVersion: string | null;
  employeeCount: number | null;
  fingerprintCount: number | null;
  faceCount: number | null;
  transactionCount: number | null;
  capabilities: Record<string, string>;
  ipAddress: string | null;
  rawPayload: Record<string, unknown>;
}

export interface ParsedAttendanceTransaction {
  serialNumber: string;
  employeeDeviceIdentifier: string;
  deviceTimestampRaw: string;
  deviceTimestampUtc: Date;
  deviceTimezone: string;
  punchType: CanonicalPunchType;
  punchStateRaw: string | null;
  verificationMode: CanonicalVerificationMode;
  verifyModeRaw: string | null;
  workCode: string | null;
  deviceTransactionId: string | null;
  payloadHash: string;
  rawPayload: string;
}

export interface ParsedCommandResult {
  commandSeq: number;
  returnCode: number;
  cmdReturn: string | null;
  rawResponse: string;
}

export interface HandshakeResponseOptions {
  serialNumber: string;
  attlogStamp?: string | null;
  opStamp?: string | null;
  errorDelaySeconds?: number;
  delaySeconds?: number;
  transIntervalMinutes?: number;
  realtime?: boolean;
}

export interface IDeviceProtocolAdapter {
  readonly protocol: DeviceProtocol;
  parseHandshake(query: Record<string, string>, ipAddress?: string | null): ParsedHandshake;
  parseHeartbeat(
    query: Record<string, string>,
    rawBody: string,
    ipAddress?: string | null,
  ): ParsedHeartbeat;
  parseAttendanceLogs(
    query: Record<string, string>,
    rawBody: string,
    deviceTimezone: string,
  ): ParsedAttendanceTransaction[];
  parseCommandResults(rawBody: string): ParsedCommandResult[];
  formatCommandLine(
    commandSeq: number,
    commandType: DeviceCommandType,
    commandPayload: string,
  ): string;
  formatAcknowledgement(count?: number): string;
}
