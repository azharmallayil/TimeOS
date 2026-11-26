import { z } from 'zod';
import { paginationSchema } from './common';

export const upsertPayrollPolicySchema = z.object({
  branchId: z.string().uuid().nullable().optional(),
  name: z.string().min(2).max(160).trim().default('Default Payroll Prep Policy'),
  standardWorkingDaysPerMonth: z.number().int().min(1).max(31).default(22),
  standardDailyHours: z.number().min(0.5).max(24).default(8),
  lateGraceMinutes: z.number().int().min(0).max(240).default(0),
  lateDeductionMultiplier: z.number().min(0).max(5).default(1),
  earlyLeaveGraceMinutes: z.number().int().min(0).max(240).default(0),
  earlyLeaveDeductionMultiplier: z.number().min(0).max(5).default(1),
  overtimeMultiplier: z.number().min(0).max(5).default(1.5),
  weekendOvertimeMultiplier: z.number().min(0).max(5).default(2),
  deductUnpaidLeave: z.boolean().default(true),
  deductAbsences: z.boolean().default(true),
  countApprovedAdjustments: z.boolean().default(true),
});

export const createPayrollPeriodSchema = z
  .object({
    branchId: z.string().uuid().nullable().optional(),
    periodCode: z
      .string()
      .min(2)
      .max(64)
      .trim()
      .regex(/^[A-Za-z0-9_-]+$/, 'Period code may contain only letters, digits, underscores, and hyphens'),
    label: z.string().min(2).max(160).trim(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .refine((v) => v.startDate <= v.endDate, {
    message: 'startDate must be on or before endDate',
    path: ['endDate'],
  });

export const calculatePayrollPeriodSchema = z.object({
  employeeIds: z.array(z.string().uuid()).max(1000).optional(),
});

export const lockPayrollPeriodSchema = z.object({
  lockNote: z.string().max(500).trim().optional(),
});

export const REPORT_TYPES_ENUM = [
  'daily_attendance',
  'monthly_attendance',
  'employee_timesheet',
  'branch_attendance',
  'department_attendance',
  'absence',
  'late_arrival',
  'early_departure',
  'overtime',
  'shift_allocation',
  'leave_balance',
  'device_health',
  'payroll_summary',
] as const;

export const generateReportSchema = z
  .object({
    reportType: z.enum(REPORT_TYPES_ENUM),
    format: z.enum(['xlsx', 'pdf', 'csv', 'json']).default('json'),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    branchId: z.string().uuid().optional(),
    departmentId: z.string().uuid().optional(),
    employeeId: z.string().uuid().optional(),
    payrollPeriodId: z.string().uuid().optional(),
    year: z.number().int().min(2000).max(2100).optional(),
  })
  .refine((v) => !v.startDate || !v.endDate || v.startDate <= v.endDate, {
    message: 'startDate must be on or before endDate',
    path: ['endDate'],
  });

export const INTEGRATION_SCOPES_ENUM = [
  'employees:read',
  'employees:write',
  'attendance:read',
  'payroll:export',
  'webhooks:manage',
] as const;

export const createApiKeySchema = z.object({
  name: z.string().min(2).max(120).trim(),
  scopes: z.array(z.enum(INTEGRATION_SCOPES_ENUM)).min(1),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
});

export const WEBHOOK_EVENTS_ENUM = [
  'attendance.calculated',
  'payroll.locked',
  'employee.imported',
  'leave.approved',
  'device.offline',
  'webhook.test',
] as const;

export const createWebhookSubscriptionSchema = z.object({
  name: z.string().min(2).max(120).trim(),
  targetUrl: z
    .string()
    .url('Target URL must be valid HTTPS or localhost test URL')
    .refine(
      (u) => u.startsWith('https://') || u.startsWith('http://127.0.0.1') || u.startsWith('http://localhost'),
      'Webhook targetUrl must use HTTPS',
    ),
  events: z.array(z.enum(WEBHOOK_EVENTS_ENUM)).min(1),
  maxRetries: z.number().int().min(0).max(10).default(3),
  isActive: z.boolean().default(true),
});

export const updateWebhookSubscriptionSchema = z.object({
  name: z.string().min(2).max(120).trim().optional(),
  targetUrl: z
    .string()
    .url()
    .refine((u) => u.startsWith('https://') || u.startsWith('http://127.0.0.1') || u.startsWith('http://localhost'))
    .optional(),
  events: z.array(z.enum(WEBHOOK_EVENTS_ENUM)).min(1).optional(),
  maxRetries: z.number().int().min(0).max(10).optional(),
  isActive: z.boolean().optional(),
});

export const integrationLogsQuerySchema = paginationSchema.extend({
  direction: z.enum(['inbound', 'outbound']).optional(),
  channel: z.enum(['rest_api', 'webhook', 'employee_import', 'payroll_export']).optional(),
  status: z.enum(['pending', 'delivered', 'retrying', 'dead_letter', 'completed', 'failed']).optional(),
});

export const NOTIFICATION_CHANNELS_ENUM = ['in_app', 'email', 'push', 'whatsapp'] as const;
export const NOTIFICATION_CATEGORIES_ENUM = [
  'attendance_exception',
  'leave_status',
  'overtime_status',
  'shift_swap',
  'payroll_locked',
  'announcement',
  'device_offline',
  'system',
] as const;

export const updateNotificationProviderSchema = z.object({
  providerName: z.string().min(2).max(80).trim(),
  isEnabled: z.boolean(),
  endpointUrl: z.string().url().nullable().optional(),
  senderIdentity: z.string().max(160).trim().nullable().optional(),
  apiSecret: z.string().max(512).nullable().optional(),
  configMetadata: z.record(z.unknown()).optional(),
  acknowledgePaidExternalProvider: z.boolean().optional(),
});

export const upsertNotificationTemplateSchema = z.object({
  code: z
    .string()
    .min(2)
    .max(80)
    .trim()
    .regex(/^[a-z0-9_.-]+$/, 'Template code must use lowercase letters, digits, _, ., -'),
  name: z.string().min(2).max(160).trim(),
  channel: z.enum(NOTIFICATION_CHANNELS_ENUM),
  category: z.enum(NOTIFICATION_CATEGORIES_ENUM),
  subjectTemplate: z.string().max(240).nullable().optional(),
  bodyTemplate: z.string().min(2).max(4000),
  variables: z.array(z.string().max(64)).default([]),
  isActive: z.boolean().default(true),
});

export const updateNotificationPreferenceSchema = z.object({
  category: z.enum(NOTIFICATION_CATEGORIES_ENUM),
  inAppEnabled: z.boolean(),
  emailEnabled: z.boolean(),
  pushEnabled: z.boolean(),
  whatsappEnabled: z.boolean(),
  scope: z.enum(['self', 'org_default']).default('self'),
});

export const sendNotificationSchema = z.object({
  category: z.enum(NOTIFICATION_CATEGORIES_ENUM),
  channels: z.array(z.enum(NOTIFICATION_CHANNELS_ENUM)).min(1),
  templateCode: z.string().max(80).optional(),
  recipientUserId: z.string().uuid().nullable().optional(),
  recipientAddress: z.string().max(240).nullable().optional(),
  subject: z.string().max(240).nullable().optional(),
  body: z.string().max(4000).optional(),
  variables: z.record(z.string()).default({}),
});

export type UpsertPayrollPolicyInput = z.infer<typeof upsertPayrollPolicySchema>;
export type CreatePayrollPeriodInput = z.infer<typeof createPayrollPeriodSchema>;
export type CalculatePayrollPeriodInput = z.infer<typeof calculatePayrollPeriodSchema>;
export type LockPayrollPeriodInput = z.infer<typeof lockPayrollPeriodSchema>;
export type GenerateReportInput = z.infer<typeof generateReportSchema>;
export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;
export type CreateWebhookSubscriptionInput = z.infer<typeof createWebhookSubscriptionSchema>;
export type UpdateWebhookSubscriptionInput = z.infer<typeof updateWebhookSubscriptionSchema>;
export type IntegrationLogsQueryInput = z.infer<typeof integrationLogsQuerySchema>;
export type UpdateNotificationProviderInput = z.infer<typeof updateNotificationProviderSchema>;
export type UpsertNotificationTemplateInput = z.infer<typeof upsertNotificationTemplateSchema>;
export type UpdateNotificationPreferenceInput = z.infer<typeof updateNotificationPreferenceSchema>;
export type SendNotificationInput = z.infer<typeof sendNotificationSchema>;
