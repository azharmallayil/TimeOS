import { z } from 'zod';
import { scheduleBlockSchema } from './attendance';
import { paginationSchema, pdfFilePayloadSchema } from './common';

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date');
const hhmmSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:mm time');

// ─── Employee Documents & Bulk Excel/CSV Import ─────────────────────────
export const createEmployeeDocumentSchema = z.object({
  documentType: z.string().min(2).max(60).trim(),
  title: z.string().min(2).max(200).trim(),
  documentNumber: z.string().max(100).trim().nullable().optional(),
  storagePath: z.string().max(500).trim().nullable().optional(),
  issuedOn: isoDateSchema.nullable().optional(),
  expiresOn: isoDateSchema.nullable().optional(),
  pdfFile: pdfFilePayloadSchema.nullable().optional(),
});

export const updateEmployeeDocumentSchema = createEmployeeDocumentSchema.partial().extend({
  status: z.enum(['valid', 'expiring_soon', 'expired', 'archived']).optional(),
});

export const uploadEmployeeDocumentPdfSchema = pdfFilePayloadSchema;

export const bulkEmployeeRowSchema = z.object({
  employeeCode: z.string().min(1).max(50).trim(),
  firstName: z.string().min(1).max(100).trim(),
  lastName: z.string().min(1).max(100).trim(),
  email: z.string().email().nullable().optional(),
  phone: z.string().max(30).nullable().optional(),
  branchCode: z.string().max(50).nullable().optional(),
  departmentCode: z.string().max(50).nullable().optional(),
  positionTitle: z.string().max(200).nullable().optional(),
  timezone: z.string().max(64).nullable().optional(),
  hireDate: isoDateSchema.default(() => new Date().toISOString().slice(0, 10)),
});

export const bulkImportEmployeesSchema = z
  .object({
    dryRun: z.boolean().default(false),
    fileType: z.enum(['json', 'csv', 'xlsx']).default('json'),
    fileBase64: z.string().max(8_000_000).optional(),
    csvText: z.string().max(2_000_000).optional(),
    rows: z.array(bulkEmployeeRowSchema).max(1000).optional(),
  })
  .refine((v) => Boolean(v.fileBase64 || v.csvText || (v.rows && v.rows.length > 0)), {
    message: 'Provide fileBase64, csvText, or structured employee rows',
  });

// ─── Shifts & Roster ────────────────────────────────────────────────────
export const createShiftTemplateSchema = z.object({
  name: z.string().min(2).max(160).trim(),
  code: z
    .string()
    .min(2)
    .max(64)
    .trim()
    .regex(/^[A-Za-z0-9_-]+$/),
  branchId: z.string().uuid().nullable().optional(),
  ruleSetId: z.string().uuid().nullable().optional(),
  shiftType: z
    .enum(['fixed', 'flexible', 'rotational', 'overnight', 'multiple', 'split'])
    .default('fixed'),
  colorHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .default('#10b981'),
  startTime: hhmmSchema,
  endTime: hhmmSchema,
  isOvernight: z.boolean().default(false),
  breakMinutes: z.number().int().min(0).max(360).default(0),
  paidBreak: z.boolean().default(false),
  graceLateMinutes: z.number().int().min(0).max(240).default(15),
  graceEarlyMinutes: z.number().int().min(0).max(240).default(10),
  scheduleBlocks: z.array(scheduleBlockSchema).max(6).default([]),
  minStaffCount: z.number().int().min(0).max(10000).default(0),
  minRestHoursBefore: z.number().min(0).max(48).default(8),
});

export const createShiftPatternSchema = z.object({
  name: z.string().min(2).max(160).trim(),
  code: z
    .string()
    .min(2)
    .max(64)
    .trim()
    .regex(/^[A-Za-z0-9_-]+$/),
  branchId: z.string().uuid().nullable().optional(),
  description: z.string().max(500).nullable().optional(),
  anchorDate: isoDateSchema,
  cycleDays: z.number().int().min(1).max(90),
  patternEntries: z
    .array(
      z.object({
        dayIndex: z.number().int().min(0).max(89),
        isOffDay: z.boolean().default(false),
        shiftTemplateId: z.string().uuid().nullable().optional(),
        label: z.string().min(1).max(100).trim(),
      }),
    )
    .min(1)
    .max(90),
});

export const bulkAssignRosterSchema = z
  .object({
    employeeIds: z.array(z.string().uuid()).min(1).max(500),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    shiftTemplateId: z.string().uuid().optional(),
    shiftPatternId: z.string().uuid().optional(),
    isOffDay: z.boolean().default(false),
    notes: z.string().max(500).nullable().optional(),
  })
  .refine((v) => v.startDate <= v.endDate, {
    message: 'startDate must be before or equal to endDate',
  })
  .refine((v) => Boolean(v.shiftTemplateId || v.shiftPatternId || v.isOffDay), {
    message: 'Provide shiftTemplateId, shiftPatternId, or mark isOffDay=true',
  });

export const rosterQuerySchema = z.object({
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  branchId: z.string().uuid().optional(),
  employeeId: z.string().uuid().optional(),
});

export const createShiftSwapSchema = z.object({
  requesterEmployeeId: z.string().uuid().optional(),
  requesterRosterId: z.string().uuid(),
  targetEmployeeId: z.string().uuid(),
  targetRosterId: z.string().uuid(),
  reason: z.string().min(3).max(500).trim(),
});

export const reviewShiftSwapSchema = z.object({
  action: z.enum(['peer_accept', 'peer_reject', 'manager_approve', 'manager_reject', 'cancel']),
  note: z.string().max(500).trim().optional(),
});

// ─── Leave Types, Accruals & Multi-Level Leave Requests ─────────────────
export const createLeaveTypeSchema = z.object({
  name: z.string().min(2).max(120).trim(),
  code: z
    .string()
    .min(2)
    .max(40)
    .trim()
    .regex(/^[A-Za-z0-9_-]+$/),
  category: z.enum(['annual', 'sick', 'emergency', 'unpaid', 'custom']).default('custom'),
  isPaid: z.boolean().default(true),
  defaultAnnualDays: z.number().min(0).max(365).default(21),
  monthlyAccrualDays: z.number().min(0).max(31).default(0),
  maxCarryoverDays: z.number().min(0).max(365).default(5),
  requiresApproval: z.boolean().default(true),
  requiresDocument: z.boolean().default(false),
  allowNegativeBalance: z.boolean().default(false),
  minNoticeDays: z.number().int().min(0).max(365).default(0),
  colorHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .default('#0d9488'),
});

export const accrueLeaveSchema = z.object({
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12).nullable().optional(),
  accrualType: z.enum(['monthly_accrual', 'annual_grant', 'carryover', 'manual_adjustment']),
  leaveTypeId: z.string().uuid().optional(),
  employeeIds: z.array(z.string().uuid()).max(500).optional(),
  overrideDays: z.number().min(-365).max(365).optional(),
  notes: z.string().max(500).trim().optional(),
});

export const createLeaveRequestSchema = z
  .object({
    employeeId: z.string().uuid().optional(),
    leaveTypeId: z.string().uuid(),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    isHalfDay: z.boolean().default(false),
    halfDayPeriod: z.enum(['morning', 'afternoon']).nullable().optional(),
    reason: z.string().min(3).max(1000).trim(),
    attachmentUrl: z.string().max(500).nullable().optional(),
  })
  .refine((v) => v.startDate <= v.endDate, {
    message: 'startDate must be before or equal to endDate',
  })
  .refine((v) => !v.isHalfDay || v.startDate === v.endDate, {
    message: 'Half-day leave must start and end on the same date',
  });

export const reviewLeaveRequestSchema = z.object({
  action: z.enum(['approve', 'reject', 'cancel']),
  note: z.string().max(500).trim().optional(),
});

// ─── Overtime Rules & Requests ──────────────────────────────────────────
export const createOvertimeRuleSchema = z.object({
  name: z.string().min(2).max(160).trim(),
  code: z
    .string()
    .min(2)
    .max(64)
    .trim()
    .regex(/^[A-Za-z0-9_-]+$/),
  branchId: z.string().uuid().nullable().optional(),
  weekdayMultiplier: z.number().min(1).max(5).default(1.5),
  weekendMultiplier: z.number().min(1).max(5).default(2.0),
  holidayMultiplier: z.number().min(1).max(5).default(2.5),
  minBlockMinutes: z.number().int().min(0).max(480).default(30),
  maxDailyMinutes: z.number().int().min(0).max(720).default(240),
  maxMonthlyMinutes: z.number().int().min(0).max(10000).default(3600),
  requiresPreApproval: z.boolean().default(true),
  isDefault: z.boolean().default(false),
});

export const createOvertimeRequestSchema = z.object({
  employeeId: z.string().uuid().optional(),
  overtimeRuleId: z.string().uuid().nullable().optional(),
  workDate: isoDateSchema,
  startTime: hhmmSchema.nullable().optional(),
  endTime: hhmmSchema.nullable().optional(),
  requestedMinutes: z.number().int().min(15).max(1440),
  reason: z.string().min(3).max(500).trim(),
});

export const reviewOvertimeRequestSchema = z.object({
  action: z.enum(['approve', 'reject', 'cancel']),
  approvedMinutes: z.number().int().min(0).max(1440).optional(),
  note: z.string().max(500).trim().optional(),
});

// ─── Holidays & Announcements ───────────────────────────────────────────
export const createHolidaySchema = z
  .object({
    scope: z.enum(['national', 'company', 'branch', 'employee']).default('company'),
    branchId: z.string().uuid().nullable().optional(),
    employeeId: z.string().uuid().nullable().optional(),
    countryCode: z.string().max(8).nullable().optional(),
    holidayDate: isoDateSchema,
    name: z.string().min(2).max(160).trim(),
    isPaid: z.boolean().default(true),
    overtimeMultiplier: z.number().min(1).max(5).default(2.0),
    isRecurring: z.boolean().default(false),
    description: z.string().max(500).nullable().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.scope === 'branch' && !v.branchId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['branchId'],
        message: 'branchId is required for branch holidays',
      });
    }
    if (v.scope === 'employee' && !v.employeeId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['employeeId'],
        message: 'employeeId is required for employee-specific holidays',
      });
    }
  });

export const createAnnouncementSchema = z.object({
  title: z.string().min(2).max(200).trim(),
  body: z.string().min(2).max(4000).trim(),
  branchId: z.string().uuid().nullable().optional(),
  priority: z.enum(['normal', 'important', 'urgent']).default('normal'),
  expiresAt: z.coerce.date().nullable().optional(),
});

export const workforceListQuerySchema = paginationSchema.extend({
  branchId: z.string().uuid().optional(),
  employeeId: z.string().uuid().optional(),
  status: z.string().max(32).optional(),
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
  year: z.coerce.number().int().min(2020).max(2100).optional(),
});

export type CreateEmployeeDocumentInput = z.infer<typeof createEmployeeDocumentSchema>;
export type UpdateEmployeeDocumentInput = z.infer<typeof updateEmployeeDocumentSchema>;
export type UploadEmployeeDocumentPdfInput = z.infer<typeof uploadEmployeeDocumentPdfSchema>;
export type BulkImportEmployeesInput = z.infer<typeof bulkImportEmployeesSchema>;
export type CreateShiftTemplateInput = z.infer<typeof createShiftTemplateSchema>;
export type CreateShiftPatternInput = z.infer<typeof createShiftPatternSchema>;
export type BulkAssignRosterInput = z.infer<typeof bulkAssignRosterSchema>;
export type RosterQueryInput = z.infer<typeof rosterQuerySchema>;
export type CreateShiftSwapInput = z.infer<typeof createShiftSwapSchema>;
export type ReviewShiftSwapInput = z.infer<typeof reviewShiftSwapSchema>;
export type CreateLeaveTypeInput = z.infer<typeof createLeaveTypeSchema>;
export type AccrueLeaveInput = z.infer<typeof accrueLeaveSchema>;
export type CreateLeaveRequestInput = z.infer<typeof createLeaveRequestSchema>;
export type ReviewLeaveRequestInput = z.infer<typeof reviewLeaveRequestSchema>;
export type CreateOvertimeRuleInput = z.infer<typeof createOvertimeRuleSchema>;
export type CreateOvertimeRequestInput = z.infer<typeof createOvertimeRequestSchema>;
export type ReviewOvertimeRequestInput = z.infer<typeof reviewOvertimeRequestSchema>;
export type CreateHolidayInput = z.infer<typeof createHolidaySchema>;
export type CreateAnnouncementInput = z.infer<typeof createAnnouncementSchema>;
export type WorkforceListQueryInput = z.infer<typeof workforceListQuerySchema>;
