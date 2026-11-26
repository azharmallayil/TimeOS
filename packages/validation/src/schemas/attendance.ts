import { z } from 'zod';
import { paginationSchema } from './common';

const timeStringSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:mm 24-hour time format');

const isoDateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date format');

export const manualPunchSchema = z.object({
  employeeId: z.string().uuid(),
  punchTime: z.coerce.date(),
  direction: z.enum(['in', 'out', 'break_start', 'break_end', 'overtime_start', 'overtime_end']),
  reason: z.string().min(1).max(500).trim(),
});

export const attendanceQuerySchema = z
  .object({
    employeeId: z.string().uuid().optional(),
    departmentId: z.string().uuid().optional(),
    branchId: z.string().uuid().optional(),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
    status: z
      .enum([
        'present',
        'absent',
        'half_day',
        'late',
        'early_leave',
        'on_leave',
        'holiday',
        'weekend',
        'incomplete',
      ])
      .optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .refine((data) => data.startDate <= data.endDate, {
    message: 'Start date must be before or equal to end date',
  });

/** Schema for device-submitted attendance events (from ADMS PUSH) */
export const deviceAttendanceEventSchema = z.object({
  serialNumber: z.string().min(1),
  employeeCode: z.string().min(1),
  punchTime: z.coerce.date(),
  direction: z
    .enum(['in', 'out', 'break_start', 'break_end', 'overtime_start', 'overtime_end'])
    .default('in'),
  verifyMode: z.string().optional(),
  transactionId: z.string().optional(),
});

export const scheduleBlockSchema = z.object({
  label: z.string().min(1).max(80).trim(),
  startTime: timeStringSchema,
  endTime: timeStringSchema,
  isOvernight: z.boolean().default(false),
  targetMinutes: z.number().int().min(0).max(1440).optional(),
  coreStartTime: timeStringSchema.nullable().optional(),
  coreEndTime: timeStringSchema.nullable().optional(),
  preShiftWindowMinutes: z.number().int().min(0).max(720).default(180),
  postShiftWindowMinutes: z.number().int().min(0).max(720).default(240),
});

export const rotationCycleDaySchema = z.object({
  dayIndex: z.number().int().min(0).max(365),
  label: z.string().min(1).max(80).trim(),
  isOffDay: z.boolean().default(false),
  blocks: z.array(scheduleBlockSchema).max(6).default([]),
});

export const holidayDefinitionSchema = z.object({
  date: isoDateStringSchema,
  name: z.string().min(1).max(120).trim(),
  scope: z.enum(['national', 'company', 'branch', 'employee']).default('company'),
  branchId: z.string().uuid().nullable().optional(),
  employeeId: z.string().uuid().nullable().optional(),
  paid: z.boolean().default(true),
  overtimeMultiplier: z.number().min(1).max(5).optional(),
});

export const createAttendanceRuleSetSchema = z
  .object({
    name: z.string().min(2).max(160).trim(),
    code: z
      .string()
      .min(2)
      .max(64)
      .trim()
      .regex(/^[A-Za-z0-9_-]+$/, 'Code may only contain letters, numbers, underscores, and hyphens'),
    description: z.string().max(1000).trim().nullable().optional(),
    scopeType: z.enum(['organization', 'branch', 'department', 'employee']).default('organization'),
    branchId: z.string().uuid().nullable().optional(),
    departmentId: z.string().uuid().nullable().optional(),
    employeeId: z.string().uuid().nullable().optional(),
    shiftType: z
      .enum(['fixed', 'flexible', 'rotational', 'overnight', 'multiple', 'split'])
      .default('fixed'),
    priority: z.number().int().min(0).max(10000).default(100),
    isDefault: z.boolean().default(false),
    isActive: z.boolean().default(true),
    effectiveFrom: isoDateStringSchema.nullable().optional(),
    effectiveTo: isoDateStringSchema.nullable().optional(),
    timezone: z.string().min(1).max(64).nullable().optional(),
    punchClassificationMode: z
      .enum(['hybrid', 'respect_device_direction', 'alternating_pairs', 'scheduled_window'])
      .default('hybrid'),
    dedupWindowSeconds: z.number().int().min(0).max(3600).default(60),
    delayedSyncThresholdSeconds: z.number().int().min(0).max(86400).default(300),
    lateGraceMinutes: z.number().int().min(0).max(240).default(15),
    earlyLeaveGraceMinutes: z.number().int().min(0).max(240).default(10),
    graceDeductionMode: z.enum(['excess_only', 'full_after_grace']).default('excess_only'),
    roundingMode: z.enum(['none', 'nearest', 'floor', 'ceil']).default('none'),
    roundingIntervalMinutes: z
      .union([
        z.literal(1),
        z.literal(5),
        z.literal(6),
        z.literal(10),
        z.literal(15),
        z.literal(30),
        z.literal(60),
      ])
      .default(15),
    roundPunches: z.boolean().default(false),
    roundWorkMinutes: z.boolean().default(false),
    roundOvertimeMinutes: z.boolean().default(true),
    breakMode: z.enum(['unpaid_punched', 'paid_punched', 'auto_deduct']).default('unpaid_punched'),
    autoDeductBreakMinutes: z.number().int().min(0).max(240).default(0),
    autoDeductAfterMinutes: z.number().int().min(0).max(1440).default(360),
    halfDayThresholdMinutes: z.number().int().min(0).max(1440).default(240),
    minPresentMinutes: z.number().int().min(0).max(1440).default(60),
    overtimeEnabled: z.boolean().default(true),
    overtimeThresholdMinutes: z.number().int().min(0).max(1440).default(480),
    overtimeGraceMinutes: z.number().int().min(0).max(240).default(15),
    holidayWorkAsOvertime: z.boolean().default(true),
    weeklyOffWorkAsOvertime: z.boolean().default(true),
    weeklyOffDays: z.array(z.number().int().min(0).max(6)).max(7).default([5, 6]),
    scheduleBlocks: z.array(scheduleBlockSchema).min(1).max(6),
    rotationAnchorDate: isoDateStringSchema.nullable().optional(),
    rotationCycle: z.array(rotationCycleDaySchema).max(60).default([]),
    holidays: z.array(holidayDefinitionSchema).max(365).default([]),
  })
  .superRefine((val, ctx) => {
    if (val.scopeType === 'branch' && !val.branchId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['branchId'],
        message: 'branchId is required for branch scope rule sets',
      });
    }
    if (val.scopeType === 'department' && !val.departmentId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['departmentId'],
        message: 'departmentId is required for department scope rule sets',
      });
    }
    if (val.scopeType === 'employee' && !val.employeeId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['employeeId'],
        message: 'employeeId is required for employee scope rule sets',
      });
    }
    if (val.effectiveFrom && val.effectiveTo && val.effectiveFrom > val.effectiveTo) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['effectiveTo'],
        message: 'effectiveTo must be on or after effectiveFrom',
      });
    }
    if (val.shiftType === 'rotational' && val.rotationCycle.length > 0 && !val.rotationAnchorDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['rotationAnchorDate'],
        message: 'rotationAnchorDate is required when configuring a rotational shift cycle',
      });
    }
  });

export const updateAttendanceRuleSetSchema = z.object({
  name: z.string().min(2).max(160).trim().optional(),
  description: z.string().max(1000).trim().nullable().optional(),
  shiftType: z.enum(['fixed', 'flexible', 'rotational', 'overnight', 'multiple', 'split']).optional(),
  priority: z.number().int().min(0).max(10000).optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
  effectiveFrom: isoDateStringSchema.nullable().optional(),
  effectiveTo: isoDateStringSchema.nullable().optional(),
  timezone: z.string().min(1).max(64).nullable().optional(),
  punchClassificationMode: z
    .enum(['hybrid', 'respect_device_direction', 'alternating_pairs', 'scheduled_window'])
    .optional(),
  dedupWindowSeconds: z.number().int().min(0).max(3600).optional(),
  delayedSyncThresholdSeconds: z.number().int().min(0).max(86400).optional(),
  lateGraceMinutes: z.number().int().min(0).max(240).optional(),
  earlyLeaveGraceMinutes: z.number().int().min(0).max(240).optional(),
  graceDeductionMode: z.enum(['excess_only', 'full_after_grace']).optional(),
  roundingMode: z.enum(['none', 'nearest', 'floor', 'ceil']).optional(),
  roundingIntervalMinutes: z
    .union([
      z.literal(1),
      z.literal(5),
      z.literal(6),
      z.literal(10),
      z.literal(15),
      z.literal(30),
      z.literal(60),
    ])
    .optional(),
  roundPunches: z.boolean().optional(),
  roundWorkMinutes: z.boolean().optional(),
  roundOvertimeMinutes: z.boolean().optional(),
  breakMode: z.enum(['unpaid_punched', 'paid_punched', 'auto_deduct']).optional(),
  autoDeductBreakMinutes: z.number().int().min(0).max(240).optional(),
  autoDeductAfterMinutes: z.number().int().min(0).max(1440).optional(),
  halfDayThresholdMinutes: z.number().int().min(0).max(1440).optional(),
  minPresentMinutes: z.number().int().min(0).max(1440).optional(),
  overtimeEnabled: z.boolean().optional(),
  overtimeThresholdMinutes: z.number().int().min(0).max(1440).optional(),
  overtimeGraceMinutes: z.number().int().min(0).max(240).optional(),
  holidayWorkAsOvertime: z.boolean().optional(),
  weeklyOffWorkAsOvertime: z.boolean().optional(),
  weeklyOffDays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  scheduleBlocks: z.array(scheduleBlockSchema).min(1).max(6).optional(),
  rotationAnchorDate: isoDateStringSchema.nullable().optional(),
  rotationCycle: z.array(rotationCycleDaySchema).max(60).optional(),
  holidays: z.array(holidayDefinitionSchema).max(365).optional(),
});

export const recalculateAttendanceSchema = z
  .object({
    startDate: isoDateStringSchema,
    endDate: isoDateStringSchema,
    branchId: z.string().uuid().optional(),
    employeeIds: z.array(z.string().uuid()).max(250).optional(),
  })
  .refine((val) => val.startDate <= val.endDate, {
    message: 'startDate must be before or equal to endDate',
  });

export const dailyAttendanceListQuerySchema = paginationSchema.extend({
  employeeId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  startDate: isoDateStringSchema.optional(),
  endDate: isoDateStringSchema.optional(),
  status: z
    .enum([
      'present',
      'absent',
      'half_day',
      'late',
      'early_leave',
      'on_leave',
      'holiday',
      'weekend',
      'incomplete',
    ])
    .optional(),
  onlyWithExceptions: z.coerce.boolean().optional(),
  q: z.string().max(100).optional(),
});

export const attendanceExceptionsQuerySchema = paginationSchema.extend({
  employeeId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  status: z.enum(['open', 'acknowledged', 'waived', 'resolved']).optional(),
  severity: z.enum(['info', 'warning', 'critical']).optional(),
  exceptionType: z
    .enum([
      'missing_in',
      'missing_out',
      'missing_break_end',
      'late_arrival',
      'early_departure',
      'absence',
      'half_day',
      'duplicate_punch',
      'unmapped_employee',
      'delayed_sync',
      'ambiguous_direction',
      'unscheduled_work',
    ])
    .optional(),
  startDate: isoDateStringSchema.optional(),
  endDate: isoDateStringSchema.optional(),
});

export const createAttendanceAdjustmentSchema = z.object({
  employeeId: z.string().uuid(),
  workDate: isoDateStringSchema,
  dailySummaryId: z.string().uuid().nullable().optional(),
  targetEventId: z.string().uuid().nullable().optional(),
  targetExceptionId: z.string().uuid().nullable().optional(),
  adjustmentType: z.enum([
    'add_punch',
    'reclassify_punch',
    'ignore_punch',
    'override_punch_time',
    'override_daily_summary',
    'waive_exception',
    'excuse_absence',
  ]),
  reason: z.string().min(3).max(500).trim(),
  adjustmentPayload: z.record(z.unknown()).default({}),
  autoApprove: z.boolean().optional(),
});

export const reviewAttendanceAdjustmentSchema = z.object({
  action: z.enum(['approve', 'reject', 'revert']),
  note: z.string().min(2).max(500).trim().optional(),
});

export type ManualPunchInput = z.infer<typeof manualPunchSchema>;
export type AttendanceQueryInput = z.infer<typeof attendanceQuerySchema>;
export type DeviceAttendanceEventInput = z.infer<typeof deviceAttendanceEventSchema>;
export type CreateAttendanceRuleSetInput = z.infer<typeof createAttendanceRuleSetSchema>;
export type UpdateAttendanceRuleSetInput = z.infer<typeof updateAttendanceRuleSetSchema>;
export type RecalculateAttendanceInput = z.infer<typeof recalculateAttendanceSchema>;
export type DailyAttendanceListQueryInput = z.infer<typeof dailyAttendanceListQuerySchema>;
export type AttendanceExceptionsQueryInput = z.infer<typeof attendanceExceptionsQuerySchema>;
export type CreateAttendanceAdjustmentInput = z.infer<typeof createAttendanceAdjustmentSchema>;
export type ReviewAttendanceAdjustmentInput = z.infer<typeof reviewAttendanceAdjustmentSchema>;
