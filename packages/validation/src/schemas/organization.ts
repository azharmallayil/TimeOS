import { z } from 'zod';
import { imageFilePayloadSchema } from './common';

export const createOrganizationSchema = z.object({
  name: z.string().min(2).max(200).trim(),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with hyphens only')
    .trim(),
  timezone: z.string().min(1).default('UTC'),
  plan: z.enum(['trial', 'starter', 'professional', 'enterprise']).default('trial'),
});

export const updateOrganizationSettingsSchema = z.object({
  name: z.string().min(2).max(200).trim().optional(),
  timezone: z.string().optional(),
  dateFormat: z.string().optional(),
  timeFormat: z.enum(['12h', '24h']).optional(),
  weekStartDay: z.union([z.literal(0), z.literal(1), z.literal(6)]).optional(),
  retentionDays: z.number().int().min(30).max(3650).optional(),
});

export const switchOrganizationSchema = z.object({
  organizationId: z.string().uuid('Invalid organization ID'),
});

export const createInvitationSchema = z.object({
  email: z.string().email('Invalid email address'),
  roleCode: z
    .enum([
      'company_admin',
      'branch_admin',
      'hr_manager',
      'department_manager',
      'employee',
      'approver',
      'auditor',
    ])
    .default('employee'),
  branchIds: z.array(z.string().uuid()).default([]),
});

export const acceptInvitationSchema = z.object({
  token: z.string().min(16, 'Invalid invitation token').trim(),
});

export const updateMembershipSchema = z.object({
  roleCode: z
    .enum([
      'company_admin',
      'branch_admin',
      'hr_manager',
      'department_manager',
      'employee',
      'approver',
      'auditor',
    ])
    .optional(),
  branchScopeMode: z.enum(['all', 'assigned']).optional(),
  branchIds: z.array(z.string().uuid()).optional(),
  status: z.enum(['active', 'suspended', 'revoked']).optional(),
  isActive: z.boolean().optional(),
});

export const publicBrandingQuerySchema = z.object({
  slug: z
    .string()
    .min(2)
    .max(60)
    .trim()
    .transform((value) => value.toLowerCase())
    .refine((value) => /^[a-z0-9-]+$/.test(value), 'Slug must be lowercase alphanumeric and hyphens only'),
});

export const uploadOrganizationLogoSchema = imageFilePayloadSchema;

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
export type UpdateOrganizationSettingsInput = z.infer<typeof updateOrganizationSettingsSchema>;
export type SwitchOrganizationInput = z.infer<typeof switchOrganizationSchema>;
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
export type UpdateMembershipInput = z.infer<typeof updateMembershipSchema>;
export type PublicBrandingQueryInput = z.infer<typeof publicBrandingQuerySchema>;
export type UploadOrganizationLogoInput = z.infer<typeof uploadOrganizationLogoSchema>;
