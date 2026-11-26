import type {
  AttendanceAdjustmentStatus,
  AttendanceAdjustmentType,
  AttendanceRuleSet,
  BreakMode,
  ClassifiedPunchDirection,
  GraceDeductionMode,
  HolidayDefinition,
  PunchClassificationMode,
  RotationCycleDay,
  RoundingMode,
  RuleScopeType,
  ScheduleBlockDefinition,
  ShiftType,
} from '@timeos/shared';
import type { EngineAttendanceAdjustment, EngineAttendanceEvent } from './types';

export interface DbRuleSetRow {
  id: string;
  organization_id: string;
  name: string;
  code: string;
  description: string | null;
  scope_type: string;
  branch_id: string | null;
  department_id: string | null;
  employee_id: string | null;
  shift_type: string;
  priority: number;
  is_default: boolean;
  is_active: boolean;
  effective_from: string | null;
  effective_to: string | null;
  timezone: string | null;
  punch_classification_mode: string;
  dedup_window_seconds: number;
  delayed_sync_threshold_seconds: number;
  late_grace_minutes: number;
  early_leave_grace_minutes: number;
  grace_deduction_mode: string;
  rounding_mode: string;
  rounding_interval_minutes: number;
  round_punches: boolean;
  round_work_minutes: boolean;
  round_overtime_minutes: boolean;
  break_mode: string;
  auto_deduct_break_minutes: number;
  auto_deduct_after_minutes: number;
  half_day_threshold_minutes: number;
  min_present_minutes: number;
  overtime_enabled: boolean;
  overtime_threshold_minutes: number;
  overtime_grace_minutes: number;
  holiday_work_as_overtime: boolean;
  weekly_off_work_as_overtime: boolean;
  weekly_off_days: number[];
  schedule_blocks: unknown;
  rotation_anchor_date: string | null;
  rotation_cycle: unknown;
  holidays: unknown;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export function mapDbRuleSetRow(row: DbRuleSetRow): AttendanceRuleSet {
  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    code: row.code,
    description: row.description,
    scopeType: row.scope_type as RuleScopeType,
    branchId: row.branch_id,
    departmentId: row.department_id,
    employeeId: row.employee_id,
    shiftType: row.shift_type as ShiftType,
    priority: row.priority,
    isDefault: row.is_default,
    isActive: row.is_active,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to,
    timezone: row.timezone,
    punchClassificationMode: row.punch_classification_mode as PunchClassificationMode,
    dedupWindowSeconds: row.dedup_window_seconds,
    delayedSyncThresholdSeconds: row.delayed_sync_threshold_seconds,
    lateGraceMinutes: row.late_grace_minutes,
    earlyLeaveGraceMinutes: row.early_leave_grace_minutes,
    graceDeductionMode: row.grace_deduction_mode as GraceDeductionMode,
    roundingMode: row.rounding_mode as RoundingMode,
    roundingIntervalMinutes: row.rounding_interval_minutes,
    roundPunches: row.round_punches,
    roundWorkMinutes: row.round_work_minutes,
    roundOvertimeMinutes: row.round_overtime_minutes,
    breakMode: row.break_mode as BreakMode,
    autoDeductBreakMinutes: row.auto_deduct_break_minutes,
    autoDeductAfterMinutes: row.auto_deduct_after_minutes,
    halfDayThresholdMinutes: row.half_day_threshold_minutes,
    minPresentMinutes: row.min_present_minutes,
    overtimeEnabled: row.overtime_enabled,
    overtimeThresholdMinutes: row.overtime_threshold_minutes,
    overtimeGraceMinutes: row.overtime_grace_minutes,
    holidayWorkAsOvertime: row.holiday_work_as_overtime,
    weeklyOffWorkAsOvertime: row.weekly_off_work_as_overtime,
    weeklyOffDays: Array.isArray(row.weekly_off_days) ? row.weekly_off_days : [5, 6],
    scheduleBlocks: Array.isArray(row.schedule_blocks)
      ? (row.schedule_blocks as ScheduleBlockDefinition[])
      : [],
    rotationAnchorDate: row.rotation_anchor_date,
    rotationCycle: Array.isArray(row.rotation_cycle)
      ? (row.rotation_cycle as RotationCycleDay[])
      : [],
    holidays: Array.isArray(row.holidays) ? (row.holidays as HolidayDefinition[]) : [],
    createdBy: row.created_by,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export interface DbAttendanceEventRow {
  id: string;
  organization_id: string;
  branch_id: string | null;
  employee_id: string | null;
  device_id: string | null;
  raw_transaction_id: string | null;
  event_source: string;
  verification_mode: string;
  occurred_at_utc: string;
  server_received_at_utc: string;
  device_local_timestamp: string | null;
  device_timezone: string;
  device_timezone_offset: string | null;
  employee_timezone: string;
  employee_local_date: string;
  device_direction: string;
  classified_direction: string;
  is_duplicate: boolean;
  sync_delay_seconds: number;
}

export function mapDbAttendanceEventRow(row: DbAttendanceEventRow): EngineAttendanceEvent {
  return {
    id: row.id,
    organizationId: row.organization_id,
    branchId: row.branch_id,
    employeeId: row.employee_id,
    deviceId: row.device_id,
    rawTransactionId: row.raw_transaction_id,
    eventSource: row.event_source as EngineAttendanceEvent['eventSource'],
    verificationMode: row.verification_mode,
    occurredAtUtc: new Date(row.occurred_at_utc),
    serverReceivedAtUtc: new Date(row.server_received_at_utc),
    deviceLocalTimestamp: row.device_local_timestamp,
    deviceTimezone: row.device_timezone,
    deviceTimezoneOffset: row.device_timezone_offset,
    employeeTimezone: row.employee_timezone,
    employeeLocalDate: row.employee_local_date,
    deviceDirection: row.device_direction,
    classifiedDirection: row.classified_direction as ClassifiedPunchDirection,
    isDuplicate: row.is_duplicate,
    syncDelaySeconds: row.sync_delay_seconds,
  };
}

export interface DbAttendanceAdjustmentRow {
  id: string;
  organization_id: string;
  branch_id: string | null;
  employee_id: string;
  target_event_id: string | null;
  target_exception_id: string | null;
  work_date: string;
  adjustment_type: string;
  status: string;
  reason: string;
  adjustment_payload: unknown;
  created_at: string;
}

export function mapDbAttendanceAdjustmentRow(
  row: DbAttendanceAdjustmentRow,
): EngineAttendanceAdjustment {
  return {
    id: row.id,
    organizationId: row.organization_id,
    branchId: row.branch_id,
    employeeId: row.employee_id,
    targetEventId: row.target_event_id,
    targetExceptionId: row.target_exception_id,
    workDate: row.work_date,
    adjustmentType: row.adjustment_type as AttendanceAdjustmentType,
    status: row.status as AttendanceAdjustmentStatus,
    reason: row.reason,
    adjustmentPayload:
      row.adjustment_payload &&
      typeof row.adjustment_payload === 'object' &&
      !Array.isArray(row.adjustment_payload)
        ? (row.adjustment_payload as Record<string, unknown>)
        : {},
    createdAt: new Date(row.created_at),
  };
}
