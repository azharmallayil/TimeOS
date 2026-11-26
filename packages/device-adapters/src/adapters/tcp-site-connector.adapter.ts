import { createHash } from 'node:crypto';
import { type DeviceCommandType, DeviceProtocol } from '@timeos/shared';
import { siteConnectorIngestSchema } from '@timeos/validation';
import { convertDeviceTimestampToUtc } from '../timezone';
import {
  BiometricTemplateBlockedError,
  type CanonicalPunchType,
  type CanonicalVerificationMode,
  type IDeviceProtocolAdapter,
  MalformedPayloadError,
  type ParsedAttendanceTransaction,
  type ParsedCommandResult,
  type ParsedHandshake,
  type ParsedHeartbeat,
} from '../types';

const BLOCKED_BIOMETRIC_PATTERN = /\b(BIODATA|FINGERTMP|FACETMP|PLAMTMP|TEMPLATEDATA|FP=)\b/i;

function normalizeConnectorPunchType(state: string | undefined): CanonicalPunchType {
  switch (state?.toLowerCase()) {
    case '0':
    case 'in':
    case 'check_in':
      return 'check_in';
    case '1':
    case 'out':
    case 'check_out':
      return 'check_out';
    case '2':
    case 'break_out':
      return 'break_out';
    case '3':
    case 'break_in':
      return 'break_in';
    case '4':
    case 'overtime_in':
      return 'overtime_in';
    case '5':
    case 'overtime_out':
      return 'overtime_out';
    default:
      return 'unknown';
  }
}

function normalizeConnectorVerifyMode(mode: string | undefined): CanonicalVerificationMode {
  switch (mode?.toLowerCase()) {
    case '0':
    case 'password':
      return 'password';
    case '1':
    case 'fingerprint':
      return 'fingerprint';
    case '2':
    case 'card':
    case 'rfid_card':
      return 'rfid_card';
    case '15':
    case 'face':
      return 'face';
    case '25':
    case 'palm':
      return 'palm';
    default:
      return 'unknown';
  }
}

/**
 * Outbound site-connector adapter for legacy ZKTeco TCP/IP 4370 devices.
 * Port 4370 is NEVER exposed publicly; an on-site connector bridges over HTTPS.
 */
export class TcpSiteConnectorAdapter implements IDeviceProtocolAdapter {
  readonly protocol = DeviceProtocol.TCP_CONNECTOR;

  parseHandshake(query: Record<string, string>, ipAddress?: string | null): ParsedHandshake {
    const serialNumber = (query.SN ?? query.serialNumber ?? '').trim();
    if (!serialNumber) {
      throw new MalformedPayloadError('Missing serialNumber in TCP connector handshake');
    }
    return {
      serialNumber,
      pushVersion: query.connectorVersion ?? null,
      optionsRequested: false,
      ipAddress: ipAddress ?? null,
      rawQuery: { ...query },
    };
  }

  parseHeartbeat(
    query: Record<string, string>,
    rawBody: string,
    ipAddress?: string | null,
  ): ParsedHeartbeat {
    let parsedJson: Record<string, unknown>;
    try {
      parsedJson = JSON.parse(rawBody || '{}') as Record<string, unknown>;
    } catch {
      throw new MalformedPayloadError('Invalid JSON payload from TCP site connector');
    }

    const validated = siteConnectorIngestSchema.safeParse({
      serialNumber: parsedJson.serialNumber ?? query.SN ?? '',
      firmwareVersion: parsedJson.firmwareVersion,
      employeeCount: parsedJson.employeeCount,
      transactionCount: parsedJson.transactionCount,
      punches: parsedJson.punches ?? [],
    });

    if (!validated.success) {
      throw new MalformedPayloadError(
        validated.error.issues[0]?.message ?? 'Invalid site connector heartbeat payload',
      );
    }

    return {
      serialNumber: validated.data.serialNumber,
      firmwareVersion: validated.data.firmwareVersion ?? null,
      employeeCount: validated.data.employeeCount ?? null,
      fingerprintCount: null,
      faceCount: null,
      transactionCount: validated.data.transactionCount ?? null,
      capabilities: { transport: 'outbound_https_connector' },
      ipAddress: ipAddress ?? null,
      rawPayload: parsedJson,
    };
  }

  parseAttendanceLogs(
    _query: Record<string, string>,
    rawBody: string,
    deviceTimezone: string,
  ): ParsedAttendanceTransaction[] {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      throw new MalformedPayloadError('Invalid JSON batch from TCP site connector');
    }

    const validated = siteConnectorIngestSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new MalformedPayloadError(
        validated.error.issues[0]?.message ?? 'Invalid TCP site connector ingest payload',
      );
    }

    const { serialNumber, punches } = validated.data;
    return punches.map((punch) => {
      const canonical = [
        serialNumber,
        punch.employeePin,
        punch.deviceTimestamp,
        punch.punchState ?? '',
        punch.verifyMode ?? '',
        punch.workCode ?? '',
        punch.transactionId ?? '',
      ].join('|');

      return {
        serialNumber,
        employeeDeviceIdentifier: punch.employeePin,
        deviceTimestampRaw: punch.deviceTimestamp,
        deviceTimestampUtc: convertDeviceTimestampToUtc(punch.deviceTimestamp, deviceTimezone),
        deviceTimezone,
        punchType: normalizeConnectorPunchType(punch.punchState),
        punchStateRaw: punch.punchState ?? null,
        verificationMode: normalizeConnectorVerifyMode(punch.verifyMode),
        verifyModeRaw: punch.verifyMode ?? null,
        workCode: punch.workCode ?? null,
        deviceTransactionId: punch.transactionId ?? null,
        payloadHash: createHash('sha256').update(canonical, 'utf8').digest('hex'),
        rawPayload: JSON.stringify(punch),
      };
    });
  }

  parseCommandResults(rawBody: string): ParsedCommandResult[] {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      throw new MalformedPayloadError('Invalid JSON command result from site connector');
    }
    const items = Array.isArray(parsedJson) ? parsedJson : [parsedJson];
    return items.map((entry) => {
      const record = entry as Record<string, unknown>;
      const seq = Number(record.commandSeq);
      const returnCode = Number(record.returnCode);
      if (Number.isNaN(seq) || Number.isNaN(returnCode)) {
        throw new MalformedPayloadError('Invalid commandSeq/returnCode in site connector receipt');
      }
      return {
        commandSeq: seq,
        returnCode,
        cmdReturn: typeof record.cmdReturn === 'string' ? record.cmdReturn : null,
        rawResponse: JSON.stringify(record),
      };
    });
  }

  formatCommandLine(
    commandSeq: number,
    commandType: DeviceCommandType,
    commandPayload: string,
  ): string {
    if (BLOCKED_BIOMETRIC_PATTERN.test(commandPayload)) {
      throw new BiometricTemplateBlockedError();
    }
    return JSON.stringify({ commandSeq, commandType, commandPayload });
  }

  formatAcknowledgement(count?: number): string {
    return JSON.stringify({ ok: true, count: count ?? 0 });
  }
}
