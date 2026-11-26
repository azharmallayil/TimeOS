import type { ClassifiedPunchDirection } from '@timeos/shared';
import { resolveEmployeeTimezone, toZonedWallClock } from './timezone';
import type {
  EngineDeviceMapping,
  EngineEmployeeProfile,
  NormalizedPunchDraft,
  RawPunchInput,
} from './types';

export interface NormalizeRawPunchesParams {
  rawPunches: RawPunchInput[];
  employees: EngineEmployeeProfile[];
  deviceMappings: EngineDeviceMapping[];
  branchTimezones: Record<string, string>;
  organizationTimezone: string;
  dedupWindowSeconds?: number;
  delayedSyncThresholdSeconds?: number;
}

export function mapDevicePunchTypeToDirection(punchType: string): ClassifiedPunchDirection {
  switch (punchType) {
    case 'check_in':
      return 'in';
    case 'check_out':
      return 'out';
    case 'break_out':
      return 'break_start';
    case 'break_in':
      return 'break_end';
    case 'overtime_in':
      return 'overtime_start';
    case 'overtime_out':
      return 'overtime_end';
    default:
      return 'unknown';
  }
}

export function resolveMappedEmployeeId(
  raw: RawPunchInput,
  mappingMap: Map<string, string>,
  employeeCodeMap: Map<string, EngineEmployeeProfile>,
): string | null {
  if (raw.employeeId) {
    return raw.employeeId;
  }
  if (raw.deviceId) {
    const key = `${raw.deviceId}:${raw.employeeDeviceIdentifier}`;
    const mapped = mappingMap.get(key);
    if (mapped) {
      return mapped;
    }
  }
  const byCode = employeeCodeMap.get(raw.employeeDeviceIdentifier);
  return byCode?.id ?? null;
}

export function normalizeRawPunches(params: NormalizeRawPunchesParams): NormalizedPunchDraft[] {
  const dedupWindowSec = params.dedupWindowSeconds ?? 60;
  const delayedThresholdSec = params.delayedSyncThresholdSeconds ?? 300;

  const employeeById = new Map<string, EngineEmployeeProfile>();
  const employeeByCode = new Map<string, EngineEmployeeProfile>();
  for (const emp of params.employees) {
    employeeById.set(emp.id, emp);
    employeeByCode.set(emp.employeeCode, emp);
  }

  const mappingMap = new Map<string, string>();
  for (const mapping of params.deviceMappings) {
    mappingMap.set(`${mapping.deviceId}:${mapping.employeeDeviceIdentifier}`, mapping.employeeId);
  }

  // Sort chronologically by event time then transaction id for deterministic duplicate evaluation
  const sorted = [...params.rawPunches].sort((a, b) => {
    const timeDiff = a.deviceTimestampUtc.getTime() - b.deviceTimestampUtc.getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.rawTransactionId.localeCompare(b.rawTransactionId);
  });

  const lastAcceptedByEmployee = new Map<
    string,
    { occurredAtMs: number; rawTransactionId: string; direction: ClassifiedPunchDirection }
  >();

  return sorted.map((raw) => {
    const employeeId = resolveMappedEmployeeId(raw, mappingMap, employeeByCode);
    const employee = employeeId ? employeeById.get(employeeId) : undefined;
    const branchId = raw.branchId ?? employee?.branchId ?? null;
    const branchTz = branchId ? params.branchTimezones[branchId] : undefined;

    const employeeTimezone = resolveEmployeeTimezone(
      employee?.timezone,
      branchTz,
      params.organizationTimezone,
    );

    const deviceLocal = toZonedWallClock(raw.deviceTimestampUtc, raw.deviceTimezone || 'UTC');
    const empLocal = toZonedWallClock(raw.deviceTimestampUtc, employeeTimezone);

    const syncDelaySeconds = Math.max(
      0,
      Math.floor((raw.serverReceivedAtUtc.getTime() - raw.deviceTimestampUtc.getTime()) / 1000),
    );
    const isDelayedSync = syncDelaySeconds > delayedThresholdSec;

    const baseDirection = mapDevicePunchTypeToDirection(raw.punchType);
    let classifiedDirection: ClassifiedPunchDirection = baseDirection;
    let classificationReason =
      baseDirection === 'unknown'
        ? 'device_direction_unknown'
        : `device_direction:${raw.punchType}`;
    let isDuplicate = false;
    let duplicateOfRawTransactionId: string | null = null;

    if (employeeId && dedupWindowSec > 0) {
      const prev = lastAcceptedByEmployee.get(employeeId);
      if (prev) {
        const deltaSec = (raw.deviceTimestampUtc.getTime() - prev.occurredAtMs) / 1000;
        const sameOrGenericDirection =
          prev.direction === baseDirection ||
          prev.direction === 'unknown' ||
          baseDirection === 'unknown';

        if (deltaSec >= 0 && deltaSec <= dedupWindowSec && sameOrGenericDirection) {
          isDuplicate = true;
          duplicateOfRawTransactionId = prev.rawTransactionId;
          classifiedDirection = 'ignored_duplicate';
          classificationReason = `duplicate_within_${dedupWindowSec}s`;
        }
      }
      if (!isDuplicate) {
        lastAcceptedByEmployee.set(employeeId, {
          occurredAtMs: raw.deviceTimestampUtc.getTime(),
          rawTransactionId: raw.rawTransactionId,
          direction: baseDirection,
        });
      }
    }

    return {
      organizationId: raw.organizationId,
      branchId,
      employeeId,
      deviceId: raw.deviceId,
      rawTransactionId: raw.rawTransactionId,
      eventSource: raw.verificationMode === 'mobile' ? 'mobile' : 'device',
      verificationMode: raw.verificationMode,
      occurredAtUtc: raw.deviceTimestampUtc,
      serverReceivedAtUtc: raw.serverReceivedAtUtc,
      deviceLocalTimestamp: raw.deviceTimestampRaw || deviceLocal.localTimestamp,
      deviceTimezone: raw.deviceTimezone || 'UTC',
      deviceTimezoneOffset: raw.deviceTimezoneOffset ?? deviceLocal.offsetString,
      employeeTimezone,
      employeeLocalDate: empLocal.isoDate,
      deviceDirection: raw.punchType,
      classifiedDirection,
      classificationReason,
      isDuplicate,
      duplicateOfRawTransactionId,
      syncDelaySeconds,
      isDelayedSync,
      isUnmappedEmployee: employeeId === null,
      employeeDeviceIdentifier: raw.employeeDeviceIdentifier,
      deviceTransactionId: raw.deviceTransactionId,
      payloadHash: raw.payloadHash,
      rawPayload: raw.rawPayload,
    };
  });
}
