import type {
  AttendanceAdjustmentStatus,
  AttendanceAdjustmentType,
  AttendanceExceptionSeverity,
  AttendanceExceptionStatus,
  AttendanceExceptionType,
  AttendanceRuleSet,
  AttendanceSegmentType,
  ClassifiedPunchDirection,
  DailyAttendanceStatus,
  HolidayDefinition,
  RotationCycleDay,
  ScheduleBlockDefinition,
  ShiftType,
} from '@timeos/shared';

export interface EngineEmployeeProfile {
  id: string;
  organizationId: string;
  branchId: string | null;
  departmentId: string | null;
  employeeCode: string;
  fullName: string;
  timezone: string | null;
  status: string;
  hireDate: string; // YYYY-MM-DD
  terminationDate: string | null;
  isActive: boolean;
}

export interface EngineDeviceMapping {
  deviceId: string;
  employeeDeviceIdentifier: string;
  employeeId: string;
}

export interface RawPunchInput {
  rawTransactionId: string;
  organizationId: string;
  deviceId: string | null;
  branchId: string | null;
  employeeId: string | null;
  employeeDeviceIdentifier: string;
  deviceTimestampRaw: string;
  deviceTimestampUtc: Date;
  deviceTimezone: string;
  deviceTimezoneOffset: string | null;
  serverReceivedAtUtc: Date;
  punchType: string;
  verificationMode: string;
  deviceTransactionId: string | null;
  payloadHash: string;
  rawPayload: Record<string, unknown>;
}

export interface NormalizedPunchDraft {
  organizationId: string;
  branchId: string | null;
  employeeId: string | null;
  deviceId: string | null;
  rawTransactionId: string;
  eventSource: 'device' | 'mobile' | 'web' | 'manual' | 'import';
  verificationMode: string;
  occurredAtUtc: Date;
  serverReceivedAtUtc: Date;
  deviceLocalTimestamp: string;
  deviceTimezone: string;
  deviceTimezoneOffset: string;
  employeeTimezone: string;
  employeeLocalDate: string;
  deviceDirection: string;
  classifiedDirection: ClassifiedPunchDirection;
  classificationReason: string;
  isDuplicate: boolean;
  duplicateOfRawTransactionId: string | null;
  syncDelaySeconds: number;
  isDelayedSync: boolean;
  isUnmappedEmployee: boolean;
  employeeDeviceIdentifier: string;
  deviceTransactionId: string | null;
  payloadHash: string;
  rawPayload: Record<string, unknown>;
}

export interface EngineAttendanceEvent {
  id: string;
  organizationId: string;
  branchId: string | null;
  employeeId: string | null;
  deviceId: string | null;
  rawTransactionId: string | null;
  eventSource: 'device' | 'mobile' | 'web' | 'manual' | 'import';
  verificationMode: string;
  occurredAtUtc: Date;
  serverReceivedAtUtc: Date;
  deviceLocalTimestamp: string | null;
  deviceTimezone: string;
  deviceTimezoneOffset: string | null;
  employeeTimezone: string;
  employeeLocalDate: string;
  deviceDirection: string;
  classifiedDirection: ClassifiedPunchDirection;
  isDuplicate: boolean;
  syncDelaySeconds: number;
}

export interface EngineAttendanceAdjustment {
  id: string;
  organizationId: string;
  branchId: string | null;
  employeeId: string;
  targetEventId: string | null;
  targetExceptionId: string | null;
  workDate: string;
  adjustmentType: AttendanceAdjustmentType;
  status: AttendanceAdjustmentStatus;
  reason: string;
  adjustmentPayload: Record<string, unknown>;
  createdAt: Date;
}

export interface EffectivePunch {
  sourceEventId: string | null;
  syntheticAdjustmentId: string | null;
  organizationId: string;
  branchId: string | null;
  employeeId: string;
  occurredAtUtc: Date;
  serverReceivedAtUtc: Date;
  localTimestamp: string;
  localOffset: string;
  employeeLocalDate: string;
  direction: ClassifiedPunchDirection;
  classificationReason: string;
  isDuplicate: boolean;
  isIgnored: boolean;
  syncDelaySeconds: number;
}

export interface ResolvedShiftBlock {
  label: string;
  startUtc: Date;
  endUtc: Date;
  startLocal: string;
  endLocal: string;
  isOvernight: boolean;
  targetMinutes: number;
  coreStartUtc: Date | null;
  coreEndUtc: Date | null;
  windowStartUtc: Date;
  windowEndUtc: Date;
}

export interface ResolvedDailySchedule {
  workDate: string;
  employeeTimezone: string;
  ruleSet: AttendanceRuleSet;
  shiftType: ShiftType;
  shiftLabel: string;
  isHoliday: boolean;
  holiday: HolidayDefinition | null;
  isWeeklyOff: boolean;
  blocks: ResolvedShiftBlock[];
  scheduledMinutes: number;
  scheduledStartUtc: Date | null;
  scheduledEndUtc: Date | null;
}

export interface CalculatedSegmentDraft {
  organizationId: string;
  branchId: string | null;
  employeeId: string;
  workDate: string;
  segmentIndex: number;
  segmentType: AttendanceSegmentType;
  shiftBlockLabel: string | null;
  startEventId: string | null;
  endEventId: string | null;
  startTimeUtc: Date | null;
  endTimeUtc: Date | null;
  startLocalTimestamp: string | null;
  endLocalTimestamp: string | null;
  durationMinutes: number;
  isPaid: boolean;
  isAutoDeducted: boolean;
  isIncomplete: boolean;
  metadata: Record<string, unknown>;
}

export interface CalculatedExceptionDraft {
  organizationId: string;
  branchId: string | null;
  employeeId: string | null;
  eventId: string | null;
  workDate: string;
  exceptionType: AttendanceExceptionType;
  severity: AttendanceExceptionSeverity;
  status: AttendanceExceptionStatus;
  minutesImpact: number;
  description: string;
  resolvedByAdjustmentId: string | null;
  metadata: Record<string, unknown>;
}

export interface CalculatedDailySummaryDraft {
  organizationId: string;
  branchId: string | null;
  employeeId: string;
  workDate: string;
  employeeTimezone: string;
  ruleSetId: string | null;
  shiftType: ShiftType | null;
  shiftLabel: string | null;
  scheduledStartUtc: Date | null;
  scheduledEndUtc: Date | null;
  scheduledMinutes: number;
  firstInUtc: Date | null;
  firstInLocal: string | null;
  firstInOffset: string | null;
  lastOutUtc: Date | null;
  lastOutLocal: string | null;
  lastOutOffset: string | null;
  grossWorkMinutes: number;
  breakMinutes: number;
  netWorkMinutes: number;
  overtimeMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  punchCount: number;
  duplicatePunchCount: number;
  status: DailyAttendanceStatus;
  isHoliday: boolean;
  holidayName: string | null;
  isWeeklyOff: boolean;
  hasOpenException: boolean;
  hasAdjustments: boolean;
  appliedAdjustmentIds: string[];
  calculationNotes: string[];
  segments: CalculatedSegmentDraft[];
  exceptions: CalculatedExceptionDraft[];
}

export interface CalculationInput {
  organizationId: string;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  referenceNowUtc: Date;
  fallbackOrganizationTimezone: string;
  branchTimezones: Record<string, string>;
  employees: EngineEmployeeProfile[];
  ruleSets: AttendanceRuleSet[];
  events: EngineAttendanceEvent[];
  adjustments: EngineAttendanceAdjustment[];
}

export interface CalculationResult {
  engineVersion: string;
  ruleSnapshotHash: string;
  inputDigest: string;
  outputDigest: string;
  eventsProcessed: number;
  summaries: CalculatedDailySummaryDraft[];
  unmappedEventExceptions: CalculatedExceptionDraft[];
}

export type { RotationCycleDay, ScheduleBlockDefinition };
