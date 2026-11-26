import { z } from 'zod';
import { paginationSchema } from './common';

export const createWorkLocationSchema = z.object({
  branchId: z.string().uuid('Branch is required'),
  name: z.string().min(2).max(200).trim(),
  code: z
    .string()
    .min(2)
    .max(50)
    .trim()
    .regex(/^[A-Za-z0-9_-]+$/, 'Code may only contain letters, numbers, underscores, and hyphens'),
  address: z.string().max(500).nullable().optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  geofenceRadiusMeters: z.number().int().min(10).max(50000),
  isProjectSite: z.boolean().default(false),
  projectCode: z.string().max(64).nullable().optional(),
  requirePhotoVerification: z.boolean().default(false),
  maxAccuracyMeters: z.number().int().min(5).max(5000).default(100),
  allowOutsideGeofence: z.boolean().default(true),
});

export const assignAuthorizedLocationSchema = z.object({
  employeeId: z.string().uuid(),
  locationId: z.string().uuid(),
  isPrimary: z.boolean().default(false),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export const registerMobileDeviceSchema = z.object({
  deviceFingerprint: z.string().min(8).max(128).trim(),
  deviceLabel: z.string().min(2).max(160).trim(),
  platform: z.enum(['ios_pwa', 'android_pwa', 'mobile_web', 'desktop_pwa', 'unknown']).default('mobile_web'),
  userAgent: z.string().max(500).nullable().optional(),
  appVersion: z.string().max(40).nullable().optional(),
});

export const submitMobilePunchSchema = z.object({
  clientEventId: z.string().uuid('Client event UUID is required for idempotent queueing'),
  employeeId: z.string().uuid().optional(),
  locationId: z.string().uuid().nullable().optional(),
  mobileDeviceId: z.string().uuid().nullable().optional(),
  mobileSessionId: z.string().uuid().nullable().optional(),
  punchType: z.enum(['clock_in', 'clock_out', 'break_start', 'break_end']),
  occurredAtUtc: z.string().datetime({ offset: true }),
  syncedAtUtc: z.string().datetime({ offset: true }).nullable().optional(),
  isOfflineQueued: z.boolean().default(false),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  gpsAccuracyMeters: z.number().min(0).max(100000).nullable().optional(),
  photoDataUrl: z
    .string()
    .max(500_000)
    .refine(
      (v) => v.startsWith('data:image/'),
      'Verification photo must be a valid base64 image data URL',
    )
    .nullable()
    .optional(),
});

export const syncMobilePunchesBatchSchema = z.object({
  events: z.array(submitMobilePunchSchema).min(1).max(100),
});

export const updateMobilePrivacySchema = z.object({
  locationRetentionDays: z.number().int().min(1).max(3650).optional(),
  photoRetentionDays: z.number().int().min(1).max(3650).optional(),
  maxAcceptableGpsAccuracyMeters: z.number().int().min(5).max(5000).optional(),
  allowManualSiteSelection: z.boolean().optional(),
  requirePhotoVerification: z.boolean().optional(),
  maskCoordinatesForNonManagers: z.boolean().optional(),
});

export const mobileRetentionPurgeSchema = z.object({
  overrideLocationDays: z.number().int().min(0).max(3650).optional(),
  overridePhotoDays: z.number().int().min(0).max(3650).optional(),
});

export const mobileEventsQuerySchema = paginationSchema.extend({
  employeeId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  locationId: z.string().uuid().optional(),
  verificationStatus: z
    .enum(['verified', 'outside-geofence', 'inaccurate-location', 'unverified'])
    .optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export type CreateWorkLocationInput = z.infer<typeof createWorkLocationSchema>;
export type AssignAuthorizedLocationInput = z.infer<typeof assignAuthorizedLocationSchema>;
export type RegisterMobileDeviceInput = z.infer<typeof registerMobileDeviceSchema>;
export type SubmitMobilePunchInput = z.infer<typeof submitMobilePunchSchema>;
export type SyncMobilePunchesBatchInput = z.infer<typeof syncMobilePunchesBatchSchema>;
export type UpdateMobilePrivacyInput = z.infer<typeof updateMobilePrivacySchema>;
export type MobileRetentionPurgeInput = z.infer<typeof mobileRetentionPurgeSchema>;
export type MobileEventsQueryInput = z.infer<typeof mobileEventsQuerySchema>;
