export enum PunchDirection {
  IN = 'in',
  OUT = 'out',
  BREAK_START = 'break_start',
  BREAK_END = 'break_end',
  OVERTIME_START = 'overtime_start',
  OVERTIME_END = 'overtime_end',
}

export enum AttendanceSource {
  DEVICE = 'device',
  MOBILE = 'mobile',
  WEB = 'web',
  MANUAL = 'manual',
  IMPORT = 'import',
}

export enum AttendanceStatus {
  RAW = 'raw',
  PROCESSED = 'processed',
  ANOMALY = 'anomaly',
  REJECTED = 'rejected',
}

/** Raw attendance event as received from devices. Immutable once stored. */
export interface AttendanceEvent {
  id: string;
  organizationId: string;
  employeeId: string;
  deviceId: string | null;
  punchTime: Date;
  deviceLocalTime: string | null;
  deviceTimezoneOffset: string | null;
  direction: PunchDirection;
  source: AttendanceSource;
  status: AttendanceStatus;
  verifyMode: string | null;
  deviceTransactionId: string | null;
  rawPayload: Record<string, unknown> | null;
  processedAt: Date | null;
  createdAt: Date;
}

export enum DailyAttendanceStatus {
  PRESENT = 'present',
  ABSENT = 'absent',
  HALF_DAY = 'half_day',
  LATE = 'late',
  EARLY_LEAVE = 'early_leave',
  ON_LEAVE = 'on_leave',
  HOLIDAY = 'holiday',
  WEEKEND = 'weekend',
  INCOMPLETE = 'incomplete',
}

export interface AttendanceAnomaly {
  type: 'missing_punch' | 'duplicate' | 'out_of_range' | 'late_arrival' | 'early_departure';
  description: string;
  punchTime?: Date;
}

/** Processed daily attendance summary record */
export interface DailyAttendance {
  id: string;
  organizationId: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  firstIn: Date | null;
  lastOut: Date | null;
  totalWorkMinutes: number;
  totalBreakMinutes: number;
  totalOvertimeMinutes: number;
  status: DailyAttendanceStatus;
  punchCount: number;
  anomalies: AttendanceAnomaly[];
  shiftId: string | null;
  processedAt: Date;
}

export type ShiftType =
  | 'fixed'
  | 'flexible'
  | 'rotational'
  | 'overnight'
  | 'multiple'
  | 'split';

export type RuleScopeType = 'organization' | 'branch' | 'department' | 'employee';

export type PunchClassificationMode =
  | 'hybrid'
  | 'respect_device_direction'
  | 'alternating_pairs'
  | 'scheduled_window';

export type RoundingMode = 'none' | 'nearest' | 'floor' | 'ceil';

export type BreakMode = 'unpaid_punched' | 'paid_punched' | 'auto_deduct';

export type GraceDeductionMode = 'excess_only' | 'full_after_grace';

export interface ScheduleBlockDefinition {
  label: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  isOvernight: boolean;
  targetMinutes?: number;
  coreStartTime?: string | null;
  coreEndTime?: string | null;
  preShiftWindowMinutes?: number;
  postShiftWindowMinutes?: number;
}

export interface RotationCycleDay {
  dayIndex: number;
  label: string;
  isOffDay: boolean;
  blocks: ScheduleBlockDefinition[];
}

export interface HolidayDefinition {
  date: string; // YYYY-MM-DD
  name: string;
  scope: 'national' | 'company' | 'branch' | 'employee';
  branchId?: string | null;
  employeeId?: string | null;
  paid: boolean;
  overtimeMultiplier?: number;
}

export interface AttendanceRuleSet {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  description: string | null;
  scopeType: RuleScopeType;
  branchId: string | null;
  departmentId: string | null;
  employeeId: string | null;
  shiftType: ShiftType;
  priority: number;
  isDefault: boolean;
  isActive: boolean;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  timezone: string | null;
  punchClassificationMode: PunchClassificationMode;
  dedupWindowSeconds: number;
  delayedSyncThresholdSeconds: number;
  lateGraceMinutes: number;
  earlyLeaveGraceMinutes: number;
  graceDeductionMode: GraceDeductionMode;
  roundingMode: RoundingMode;
  roundingIntervalMinutes: number;
  roundPunches: boolean;
  roundWorkMinutes: boolean;
  roundOvertimeMinutes: boolean;
  breakMode: BreakMode;
  autoDeductBreakMinutes: number;
  autoDeductAfterMinutes: number;
  halfDayThresholdMinutes: number;
  minPresentMinutes: number;
  overtimeEnabled: boolean;
  overtimeThresholdMinutes: number;
  overtimeGraceMinutes: number;
  holidayWorkAsOvertime: boolean;
  weeklyOffWorkAsOvertime: boolean;
  weeklyOffDays: number[];
  scheduleBlocks: ScheduleBlockDefinition[];
  rotationAnchorDate: string | null;
  rotationCycle: RotationCycleDay[];
  holidays: HolidayDefinition[];
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type ClassifiedPunchDirection =
  | 'in'
  | 'out'
  | 'break_start'
  | 'break_end'
  | 'overtime_start'
  | 'overtime_end'
  | 'ignored_duplicate'
  | 'unknown';

export interface NormalizedAttendanceEvent {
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
  workDate: string | null;
  deviceDirection: string;
  classifiedDirection: ClassifiedPunchDirection;
  classificationReason: string | null;
  isDuplicate: boolean;
  duplicateOfEventId: string | null;
  syncDelaySeconds: number;
  deviceTransactionId: string | null;
  payloadHash: string;
  createdAt: Date;
}

export type AttendanceSegmentType = 'work' | 'break' | 'overtime';

export interface AttendanceSegmentRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  dailySummaryId: string;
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
}

export type AttendanceExceptionType =
  | 'missing_in'
  | 'missing_out'
  | 'missing_break_end'
  | 'late_arrival'
  | 'early_departure'
  | 'absence'
  | 'half_day'
  | 'duplicate_punch'
  | 'unmapped_employee'
  | 'delayed_sync'
  | 'ambiguous_direction'
  | 'unscheduled_work';

export type AttendanceExceptionSeverity = 'info' | 'warning' | 'critical';
export type AttendanceExceptionStatus = 'open' | 'acknowledged' | 'waived' | 'resolved';

export interface AttendanceExceptionRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  dailySummaryId: string | null;
  employeeId: string | null;
  employeeName?: string | null;
  employeeCode?: string | null;
  eventId: string | null;
  workDate: string;
  exceptionType: AttendanceExceptionType;
  severity: AttendanceExceptionSeverity;
  status: AttendanceExceptionStatus;
  minutesImpact: number;
  description: string;
  resolvedByAdjustmentId: string | null;
  createdAt: Date;
}

export type AttendanceAdjustmentType =
  | 'add_punch'
  | 'reclassify_punch'
  | 'ignore_punch'
  | 'override_punch_time'
  | 'override_daily_summary'
  | 'waive_exception'
  | 'excuse_absence';

export type AttendanceAdjustmentStatus = 'pending' | 'approved' | 'rejected' | 'reverted';

export interface AttendanceAdjustmentRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  employeeId: string;
  dailySummaryId: string | null;
  targetEventId: string | null;
  targetExceptionId: string | null;
  workDate: string;
  adjustmentType: AttendanceAdjustmentType;
  status: AttendanceAdjustmentStatus;
  reason: string;
  originalSnapshot: Record<string, unknown>;
  adjustmentPayload: Record<string, unknown>;
  requestedBy: string;
  approvedBy: string | null;
  approvedAt: Date | null;
  rejectedBy: string | null;
  rejectedAt: Date | null;
  rejectionReason: string | null;
  revertedBy: string | null;
  revertedAt: Date | null;
  revertReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AttendanceDailySummaryRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  employeeId: string;
  employeeCode?: string | null;
  employeeName?: string | null;
  workDate: string;
  employeeTimezone: string;
  ruleSetId: string | null;
  calculationRunId: string | null;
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
  calculatedAt: Date;
}

export interface AttendanceCalculationRunRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  triggeredBy: string | null;
  triggerType: 'worker_batch' | 'manual_recalculate' | 'adjustment_recalc' | 'api_on_demand';
  periodStart: string;
  periodEnd: string;
  employeeIds: string[];
  engineVersion: string;
  ruleSnapshotHash: string;
  inputDigest: string;
  outputDigest: string;
  status: 'running' | 'completed' | 'failed';
  eventsProcessed: number;
  summariesWritten: number;
  exceptionsRaised: number;
  startedAt: Date;
  completedAt: Date | null;
  errorMessage: string | null;
}
