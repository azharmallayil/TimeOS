import { createHash } from 'node:crypto';
import { type DeviceCommandType, DeviceProtocol } from '@timeos/shared';
import { convertDeviceTimestampToUtc } from '../timezone';
import {
  BiometricTemplateBlockedError,
  type CanonicalPunchType,
  type CanonicalVerificationMode,
  type HandshakeResponseOptions,
  type IDeviceProtocolAdapter,
  MalformedPayloadError,
  type ParsedAttendanceTransaction,
  type ParsedCommandResult,
  type ParsedHandshake,
  type ParsedHeartbeat,
} from '../types';

const BLOCKED_BIOMETRIC_PATTERN = /\b(BIODATA|FINGERTMP|FACETMP|PLAMTMP|TEMPLATEDATA|FP=)\b/i;

function mapPunchState(raw: string | null): CanonicalPunchType {
  switch (raw) {
    case '0':
    case '255':
      return 'check_in';
    case '1':
      return 'check_out';
    case '2':
      return 'break_out';
    case '3':
      return 'break_in';
    case '4':
      return 'overtime_in';
    case '5':
      return 'overtime_out';
    default:
      return 'unknown';
  }
}

function mapVerifyMode(raw: string | null): CanonicalVerificationMode {
  switch (raw) {
    case '0':
    case '3':
      return 'password';
    case '1':
    case '6':
    case '7':
    case '8':
    case '9':
    case '10':
    case '12':
      return 'fingerprint';
    case '2':
    case '4':
    case '5':
    case '11':
      return 'rfid_card';
    case '15':
    case '16':
    case '17':
    case '18':
      return 'face';
    case '25':
      return 'palm';
    case '13':
    case '14':
      return 'multi';
    default:
      return 'unknown';
  }
}

function parseIntOrNull(value: string | undefined): number | null {
  if (value === undefined) return null;
  const parsed = Number.parseInt(value.trim(), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function sanitizeCommandField(value: string): string {
  return value.replace(/[\r\n\t]/g, ' ').trim();
}

function buildPayloadHash(parts: {
  serialNumber: string;
  employeeDeviceIdentifier: string;
  deviceTimestampRaw: string;
  punchStateRaw: string | null;
  verifyModeRaw: string | null;
  workCode: string | null;
  deviceTransactionId: string | null;
}): string {
  const canonical = [
    parts.serialNumber,
    parts.employeeDeviceIdentifier,
    parts.deviceTimestampRaw,
    parts.punchStateRaw ?? '',
    parts.verifyModeRaw ?? '',
    parts.workCode ?? '',
    parts.deviceTransactionId ?? '',
  ].join('|');
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export class ZktecoAdmsAdapter implements IDeviceProtocolAdapter {
  readonly protocol = DeviceProtocol.ADMS_PUSH;

  parseHandshake(query: Record<string, string>, ipAddress?: string | null): ParsedHandshake {
    const serialNumber = (query.SN ?? query.sn ?? '').trim();
    if (!serialNumber) {
      throw new MalformedPayloadError('Missing required SN parameter in handshake');
    }

    return {
      serialNumber,
      pushVersion: (query.pushver ?? query.PushVersion ?? '').trim() || null,
      optionsRequested: (query.options ?? '').toLowerCase() === 'all',
      ipAddress: ipAddress ?? null,
      rawQuery: { ...query },
    };
  }

  formatHandshakeResponse(options: HandshakeResponseOptions): string {
    const lines = [
      `GET OPTION FROM: ${options.serialNumber}`,
      `ATTLOGStamp=${options.attlogStamp ?? '0'}`,
      `OPERLOGStamp=${options.opStamp ?? '0'}`,
      `ErrorDelay=${options.errorDelaySeconds ?? 60}`,
      `Delay=${options.delaySeconds ?? 10}`,
      'TransTimes=00:00;14:00',
      `TransInterval=${options.transIntervalMinutes ?? 1}`,
      'TransFlag=1111000000',
      `Realtime=${options.realtime === false ? 0 : 1}`,
      'Encrypt=0',
    ];
    return `${lines.join('\n')}\n`;
  }

  parseHeartbeat(
    query: Record<string, string>,
    rawBody: string,
    ipAddress?: string | null,
  ): ParsedHeartbeat {
    const serialNumber = (query.SN ?? query.sn ?? '').trim();
    if (!serialNumber) {
      throw new MalformedPayloadError('Missing required SN parameter in heartbeat');
    }

    const capabilities: Record<string, string> = {};
    const tokens = rawBody
      .split(/[\r\n,]+/)
      .map((part) => part.trim())
      .filter(Boolean);

    for (const token of tokens) {
      const eqIdx = token.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = token.slice(0, eqIdx).trim().replace(/^~/, '');
      const val = token.slice(eqIdx + 1).trim();
      if (key) {
        capabilities[key] = val;
      }
    }

    return {
      serialNumber,
      firmwareVersion:
        capabilities.FWVersion ?? capabilities.FirmVer ?? query.pushver ?? null,
      employeeCount: parseIntOrNull(capabilities.UserCount ?? capabilities['USER COUNT']),
      fingerprintCount: parseIntOrNull(capabilities.FPCount ?? capabilities['FP COUNT']),
      faceCount: parseIntOrNull(capabilities.FaceCount ?? capabilities['FACE COUNT']),
      transactionCount: parseIntOrNull(
        capabilities.TransactionCount ?? capabilities['ATTLOG COUNT'],
      ),
      capabilities,
      ipAddress: ipAddress ?? null,
      rawPayload: {
        table: query.table ?? 'options',
        rawBody,
        capabilities,
      },
    };
  }

  parseAttendanceLogs(
    query: Record<string, string>,
    rawBody: string,
    deviceTimezone: string,
  ): ParsedAttendanceTransaction[] {
    const serialNumber = (query.SN ?? query.sn ?? '').trim();
    if (!serialNumber) {
      throw new MalformedPayloadError('Missing required SN parameter in attendance push');
    }

    const lines = rawBody
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (lines.length === 0) {
      return [];
    }

    const results: ParsedAttendanceTransaction[] = [];

    for (const line of lines) {
      if (line.includes('=') && (line.includes('Pin=') || line.includes('PIN='))) {
        const kv: Record<string, string> = {};
        for (const pair of line.split('\t')) {
          const idx = pair.indexOf('=');
          if (idx > 0) {
            kv[pair.slice(0, idx).trim().toLowerCase()] = pair.slice(idx + 1).trim();
          }
        }
        const pin = kv.pin ?? '';
        const timeRaw = kv.time ?? kv.checktime ?? '';
        if (!pin || !timeRaw) {
          throw new MalformedPayloadError('Malformed rtlog key-value line', { line });
        }
        const statusRaw = kv.inoutstatus ?? kv.state ?? kv.status ?? null;
        const verifyRaw = kv.verifytype ?? kv.verifymode ?? null;
        const workCode = kv.workcode ?? null;
        const txId = kv.index ?? kv.logid ?? null;

        results.push({
          serialNumber,
          employeeDeviceIdentifier: pin,
          deviceTimestampRaw: timeRaw,
          deviceTimestampUtc: convertDeviceTimestampToUtc(timeRaw, deviceTimezone),
          deviceTimezone,
          punchType: mapPunchState(statusRaw),
          punchStateRaw: statusRaw,
          verificationMode: mapVerifyMode(verifyRaw),
          verifyModeRaw: verifyRaw,
          workCode,
          deviceTransactionId: txId,
          payloadHash: buildPayloadHash({
            serialNumber,
            employeeDeviceIdentifier: pin,
            deviceTimestampRaw: timeRaw,
            punchStateRaw: statusRaw,
            verifyModeRaw: verifyRaw,
            workCode,
            deviceTransactionId: txId,
          }),
          rawPayload: line,
        });
        continue;
      }

      const fields = line.split('\t');
      if (fields.length < 2) {
        throw new MalformedPayloadError(
          'Malformed ATTLOG row: expected at least PIN and timestamp separated by tab',
          { line },
        );
      }

      const pin = fields[0].trim();
      const timeRaw = fields[1].trim();
      if (!pin || !timeRaw) {
        throw new MalformedPayloadError('ATTLOG row missing PIN or timestamp', { line });
      }

      const statusRaw = fields[2]?.trim() || null;
      const verifyRaw = fields[3]?.trim() || null;
      const workCode = fields[4]?.trim() || null;
      const txId = fields[6]?.trim() || null;

      results.push({
        serialNumber,
        employeeDeviceIdentifier: pin,
        deviceTimestampRaw: timeRaw,
        deviceTimestampUtc: convertDeviceTimestampToUtc(timeRaw, deviceTimezone),
        deviceTimezone,
        punchType: mapPunchState(statusRaw),
        punchStateRaw: statusRaw,
        verificationMode: mapVerifyMode(verifyRaw),
        verifyModeRaw: verifyRaw,
        workCode,
        deviceTransactionId: txId,
        payloadHash: buildPayloadHash({
          serialNumber,
          employeeDeviceIdentifier: pin,
          deviceTimestampRaw: timeRaw,
          punchStateRaw: statusRaw,
          verifyModeRaw: verifyRaw,
          workCode,
          deviceTransactionId: txId,
        }),
        rawPayload: line,
      });
    }

    return results;
  }

  parseCommandResults(rawBody: string): ParsedCommandResult[] {
    const lines = rawBody
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (lines.length === 0) {
      throw new MalformedPayloadError('Empty devicecmd acknowledgement body');
    }

    const parsed: ParsedCommandResult[] = [];
    for (const line of lines) {
      const params = new URLSearchParams(line.replace(/\t/g, '&'));
      const idStr = params.get('ID') ?? params.get('id');
      const retStr = params.get('Return') ?? params.get('return');
      if (!idStr || !retStr) {
        throw new MalformedPayloadError('Malformed devicecmd line: missing ID or Return', { line });
      }
      const commandSeq = Number.parseInt(idStr, 10);
      const returnCode = Number.parseInt(retStr, 10);
      if (Number.isNaN(commandSeq) || Number.isNaN(returnCode)) {
        throw new MalformedPayloadError('Malformed devicecmd line: non-numeric ID or Return', {
          line,
        });
      }
      parsed.push({
        commandSeq,
        returnCode,
        cmdReturn: params.get('CmdReturn') ?? params.get('cmdreturn') ?? null,
        rawResponse: line,
      });
    }
    return parsed;
  }

  formatUserInfoPayload(input: {
    employeeCode: string;
    name: string;
    privilege?: 0 | 14;
    cardNumber?: string | null;
  }): string {
    const pin = sanitizeCommandField(input.employeeCode);
    const name = sanitizeCommandField(input.name);
    const card = input.cardNumber ? sanitizeCommandField(input.cardNumber) : '';
    const pri = input.privilege ?? 0;
    return `PIN=${pin}\tName=${name}\tPri=${pri}\tCard=${card}\tGrp=1\tVerify=0`;
  }

  formatCommandLine(
    commandSeq: number,
    commandType: DeviceCommandType,
    commandPayload: string,
  ): string {
    if (BLOCKED_BIOMETRIC_PATTERN.test(commandPayload)) {
      throw new BiometricTemplateBlockedError();
    }

    const cleanPayload = commandPayload.trim();
    switch (commandType) {
      case 'CHECK':
        return `C:${commandSeq}:CHECK`;
      case 'INFO':
        return `C:${commandSeq}:INFO`;
      case 'REBOOT':
        return `C:${commandSeq}:REBOOT`;
      case 'UPDATE_USERINFO':
        return cleanPayload.startsWith('DATA UPDATE USERINFO')
          ? `C:${commandSeq}:${cleanPayload}`
          : `C:${commandSeq}:DATA UPDATE USERINFO ${cleanPayload}`;
      case 'DELETE_USERINFO':
        return cleanPayload.startsWith('DATA DELETE USERINFO')
          ? `C:${commandSeq}:${cleanPayload}`
          : `C:${commandSeq}:DATA DELETE USERINFO ${cleanPayload}`;
      case 'SET_OPTION':
        return cleanPayload.startsWith('SET OPTION')
          ? `C:${commandSeq}:${cleanPayload}`
          : `C:${commandSeq}:SET OPTION ${cleanPayload}`;
    }
  }

  formatAcknowledgement(count?: number): string {
    if (typeof count === 'number') {
      return `OK:${count}`;
    }
    return 'OK';
  }
}
