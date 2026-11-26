import { z } from 'zod';

const BLOCKED_BIOMETRIC_PATTERN = /\b(BIODATA|FINGERTMP|FACETMP|PLAMTMP|TEMPLATEDATA|FP=)\b/i;

export const registerDeviceSchema = z.object({
  serialNumber: z.string().min(2).max(100).trim(),
  name: z.string().min(1).max(200).trim(),
  type: z.enum(['fingerprint', 'face', 'palm', 'card', 'multi_biometric', 'mobile']),
  protocol: z.enum(['adms_push', 'tcp_connector', 'mobile_sdk']),
  model: z.string().min(1).max(100).trim(),
  branchId: z.string().uuid().optional().nullable(),
  locationId: z.string().uuid().optional().nullable(),
  locationDescription: z.string().max(500).optional().nullable(),
  timezone: z.string().min(1).max(64).default('UTC'),
  heartbeatIntervalSeconds: z.number().int().min(10).max(3600).default(60),
  offlineThresholdSeconds: z.number().int().min(30).max(86400).default(300),
});

export const updateDeviceSchema = z.object({
  name: z.string().min(1).max(200).trim().optional(),
  branchId: z.string().uuid().optional().nullable(),
  locationId: z.string().uuid().optional().nullable(),
  locationDescription: z.string().max(500).optional().nullable(),
  timezone: z.string().min(1).max(64).optional(),
  heartbeatIntervalSeconds: z.number().int().min(10).max(3600).optional(),
  offlineThresholdSeconds: z.number().int().min(30).max(86400).optional(),
  activeStatus: z.enum(['active', 'inactive', 'decommissioned']).optional(),
  isActive: z.boolean().optional(),
});

export const createDeviceCommandSchema = z
  .object({
    commandType: z.enum([
      'CHECK',
      'INFO',
      'REBOOT',
      'UPDATE_USERINFO',
      'DELETE_USERINFO',
      'SET_OPTION',
    ]),
    commandPayload: z.string().max(2000).trim().default(''),
  })
  .refine((data) => !BLOCKED_BIOMETRIC_PATTERN.test(data.commandPayload), {
    message: 'Biometric template transfer commands are blocked in Phase 3',
    path: ['commandPayload'],
  });

export const rotateDeviceCredentialSchema = z.object({
  authScheme: z
    .enum(['bearer_token', 'adms_registry_token', 'hmac_sha256', 'site_connector_key'])
    .optional(),
});

export const syncEmployeesToDeviceSchema = z.object({
  employeeIds: z.array(z.string().uuid()).min(1).max(500),
});

export const siteConnectorIngestSchema = z.object({
  serialNumber: z.string().min(2).max(100).trim(),
  firmwareVersion: z.string().max(100).optional(),
  employeeCount: z.number().int().nonnegative().optional(),
  transactionCount: z.number().int().nonnegative().optional(),
  punches: z
    .array(
      z.object({
        employeePin: z.string().min(1).max(64).trim(),
        deviceTimestamp: z.string().min(1).max(64).trim(),
        punchState: z.string().max(16).optional(),
        verifyMode: z.string().max(16).optional(),
        workCode: z.string().max(32).optional(),
        transactionId: z.string().max(128).optional(),
      }),
    )
    .max(2000)
    .default([]),
});

export type RegisterDeviceInput = z.infer<typeof registerDeviceSchema>;
export type UpdateDeviceInput = z.infer<typeof updateDeviceSchema>;
export type CreateDeviceCommandInput = z.infer<typeof createDeviceCommandSchema>;
export type RotateDeviceCredentialInput = z.infer<typeof rotateDeviceCredentialSchema>;
export type SyncEmployeesToDeviceInput = z.infer<typeof syncEmployeesToDeviceSchema>;
export type SiteConnectorIngestInput = z.infer<typeof siteConnectorIngestSchema>;
