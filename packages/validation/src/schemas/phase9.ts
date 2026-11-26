import { z } from 'zod';
import { paginationSchema } from './common';

export const PLAN_BILLING_MODELS = ['custom_quote', 'per_employee', 'tiered', 'free_trial'] as const;
export const SUBSCRIPTION_STATUSES = [
  'trial',
  'active',
  'past_due',
  'suspended',
  'cancelled',
  'expired',
] as const;
export const SUPPORT_SCOPES = ['config_read', 'config_write', 'diagnostics_readonly'] as const;

export const subscriptionModulesSchema = z.object({
  biometricAttendance: z.boolean().default(true),
  mobileAttendance: z.boolean().default(true),
  geofencing: z.boolean().default(true),
  leaveManagement: z.boolean().default(true),
  shiftManagement: z.boolean().default(true),
  overtimeRules: z.boolean().default(true),
  reporting: z.boolean().default(true),
  payrollPrep: z.boolean().default(true),
  apiAccess: z.boolean().default(true),
  workforceIntelligence: z.boolean().default(true),
});

export const createSubscriptionPlanSchema = z.object({
  code: z
    .string()
    .min(2)
    .max(40)
    .trim()
    .regex(/^[a-z0-9_-]+$/, 'Plan code must use lowercase letters, digits, _ or -'),
  name: z.string().min(2).max(120).trim(),
  description: z.string().max(500).trim().nullable().optional(),
  maxEmployees: z.number().int().min(1).max(500000),
  maxDevices: z.number().int().min(1).max(50000),
  maxBranches: z.number().int().min(1).max(10000),
  trialDays: z.number().int().min(0).max(365).default(14),
  billingModel: z.enum(PLAN_BILLING_MODELS).default('custom_quote'),
  enabledModules: subscriptionModulesSchema.default({}),
  sortOrder: z.number().int().min(1).max(1000).default(100),
  isActive: z.boolean().default(true),
});

export const updateSubscriptionPlanSchema = createSubscriptionPlanSchema.partial().omit({
  code: true,
});

export const registerOrganizationPendingSchema = z.object({
  name: z.string().min(2).max(200).trim(),
  slug: z
    .string()
    .min(2)
    .max(60)
    .trim()
    .regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric and hyphens'),
  timezone: z.string().min(1).max(64).default('UTC'),
  planCode: z.string().min(2).max(40).default('trial'),
  contactEmail: z.string().email().optional(),
  countryCode: z.string().min(2).max(8).optional(),
});

export const approveOrganizationSchema = z.object({
  planCode: z.string().min(2).max(40).optional(),
  trialDaysOverride: z.number().int().min(0).max(365).optional(),
  note: z.string().max(500).trim().optional(),
});

export const suspendOrganizationSchema = z.object({
  reason: z.string().min(3).max(500).trim(),
});

export const updateTenantSubscriptionSchema = z.object({
  planCode: z.string().min(2).max(40),
  status: z.enum(SUBSCRIPTION_STATUSES),
  trialEndsAt: z.string().datetime({ offset: true }).nullable().optional(),
  endsAt: z.string().datetime({ offset: true }).nullable().optional(),
  maxEmployeesOverride: z.number().int().min(1).max(500000).nullable().optional(),
  maxDevicesOverride: z.number().int().min(1).max(50000).nullable().optional(),
  maxBranchesOverride: z.number().int().min(1).max(10000).nullable().optional(),
  suspensionReason: z.string().max(500).trim().nullable().optional(),
  notes: z.string().max(1000).trim().nullable().optional(),
});

export const createSupportGrantSchema = z.object({
  reason: z.string().min(5).max(500).trim(),
  scope: z.enum(SUPPORT_SCOPES).default('config_read'),
  durationHours: z.number().int().min(1).max(72).default(24),
  supportUserId: z.string().uuid().nullable().optional(),
});

export const updateCustomerConfigSchema = z.object({
  timezone: z.string().min(1).max(64).optional(),
  dateFormat: z.string().min(4).max(24).optional(),
  timeFormat: z.enum(['12h', '24h']).optional(),
  weekStartDay: z.union([z.literal(0), z.literal(1), z.literal(6)]).optional(),
  retentionDays: z.number().int().min(30).max(3650).optional(),
  features: subscriptionModulesSchema.partial().optional(),
});

export const platformAuditQuerySchema = paginationSchema.extend({
  targetOrganizationId: z.string().uuid().optional(),
  action: z.string().max(120).optional(),
});

export type CreateSubscriptionPlanInput = z.infer<typeof createSubscriptionPlanSchema>;
export type UpdateSubscriptionPlanInput = z.infer<typeof updateSubscriptionPlanSchema>;
export type RegisterOrganizationPendingInput = z.infer<typeof registerOrganizationPendingSchema>;
export type ApproveOrganizationInput = z.infer<typeof approveOrganizationSchema>;
export type SuspendOrganizationInput = z.infer<typeof suspendOrganizationSchema>;
export type UpdateTenantSubscriptionInput = z.infer<typeof updateTenantSubscriptionSchema>;
export type CreateSupportGrantInput = z.infer<typeof createSupportGrantSchema>;
export type UpdateCustomerConfigInput = z.infer<typeof updateCustomerConfigSchema>;
export type PlatformAuditQueryInput = z.infer<typeof platformAuditQuerySchema>;
