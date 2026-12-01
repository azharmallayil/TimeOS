import type { OrganizationFeatures } from './organization';

export type OrganizationLifecycleStatus =
  | 'active'
  | 'suspended'
  | 'pending_approval'
  | 'archived';

export type TenantSubscriptionStatus =
  | 'trial'
  | 'active'
  | 'past_due'
  | 'suspended'
  | 'cancelled'
  | 'expired';

export type PlatformModuleKey =
  | 'biometricAttendance'
  | 'mobileAttendance'
  | 'geofencing'
  | 'leaveManagement'
  | 'shiftManagement'
  | 'overtimeRules'
  | 'reporting'
  | 'payrollPrep'
  | 'apiAccess'
  | 'workforceIntelligence';

export type PlanBillingModel = 'custom_quote' | 'per_employee' | 'tiered' | 'free_trial';

export type SupportAccessScope = 'config_read' | 'config_write' | 'diagnostics_readonly';
export type SupportGrantStatus = 'pending' | 'active' | 'revoked' | 'expired';

export type PlatformClientDocumentType = 'cr' | 'vat' | 'national_address';

export const PLATFORM_CLIENT_DOCUMENT_LABELS: Record<PlatformClientDocumentType, string> = {
  cr: 'Commercial Registration (CR)',
  vat: 'VAT Certificate',
  national_address: 'National Address',
};

export interface PlatformClientDocumentRecord {
  id: string;
  organizationId: string;
  documentType: PlatformClientDocumentType;
  fileName: string;
  mimeType: 'application/pdf';
  fileSizeBytes: number;
  uploadedAt: Date;
}

export const PLATFORM_PRIVACY_HEALTH_NOTICE =
  'System health and tenant activity metrics contain aggregate operational counts only. Platform owners never receive unrestricted access to customer biometric records or employee PII.';

export interface SubscriptionPlanRecord {
  id: string;
  code: string;
  name: string;
  description: string | null;
  maxEmployees: number;
  maxDevices: number;
  maxBranches: number;
  trialDays: number;
  billingModel: PlanBillingModel;
  enabledModules: Required<OrganizationFeatures>;
  sortOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface TenantQuotaStatusDto {
  employees: { used: number; limit: number; remaining: number };
  devices: { used: number; limit: number; remaining: number };
  branches: { used: number; limit: number; remaining: number };
  activeMemberships: number;
}

export interface TenantSubscriptionOverviewDto {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  organizationStatus: OrganizationLifecycleStatus;
  subscriptionStatus: TenantSubscriptionStatus;
  planCode: string;
  planName: string;
  billingModel: PlanBillingModel;
  startsAt: Date;
  trialEndsAt: Date | null;
  endsAt: Date | null;
  isOperational: boolean;
  blockReason: string | null;
  suspensionReason: string | null;
  quotas: TenantQuotaStatusDto;
  enabledModules: Required<OrganizationFeatures>;
}

export interface PublicOrganizationBrandingDto {
  name: string;
  slug: string;
  logoUrl: string | null;
}

export interface OrganizationLogoUpdateResultDto {
  organizationId: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  logoMimeType: 'image/png' | 'image/jpeg' | 'image/webp' | null;
  logoUpdatedAt: Date;
}

export interface PlatformTenantSummaryDto {
  id: string;
  name: string;
  slug: string;
  logoUrl?: string | null;
  logoUpdatedAt?: Date | null;
  status: OrganizationLifecycleStatus;
  isActive: boolean;
  contactEmail: string | null;
  countryCode: string | null;
  planCode: string;
  planName: string;
  subscriptionStatus: TenantSubscriptionStatus;
  startsAt?: Date | null;
  trialEndsAt: Date | null;
  endsAt: Date | null;
  durationDays?: number | null;
  autoSuspendOnExpiry?: boolean;
  documents?: PlatformClientDocumentRecord[];
  maxEmployees: number;
  maxDevices: number;
  maxBranches: number;
  usage: {
    activeEmployees: number;
    activeDevices: number;
    activeBranches: number;
    activeMemberships: number;
  };
  enabledModules: Required<OrganizationFeatures>;
  hasActiveSupportGrant: boolean;
  lastActivityAt: Date | null;
  approvedAt: Date | null;
  suspendedAt: Date | null;
  suspensionReason: string | null;
  createdAt: Date;
}

export interface OrganizationUsageSnapshotRecord {
  id: string;
  organizationId: string;
  snapshotDate: string;
  activeEmployees: number;
  activeBranches: number;
  activeDevices: number;
  activeMemberships: number;
  mobilePunchesMtd: number;
  reportExportsMtd: number;
  apiCallsMtd: number;
  calculatedAt: Date;
}

export interface PlatformAuditLogRecord {
  id: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  targetOrganizationId: string | null;
  targetEntityType: string;
  targetEntityId: string | null;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface SupportAccessGrantRecord {
  id: string;
  organizationId: string;
  organizationName?: string;
  requestedByUserId: string | null;
  grantedByUserId: string | null;
  supportUserId: string | null;
  reason: string;
  scope: SupportAccessScope;
  status: SupportGrantStatus;
  approvedAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  lastUsedAt: Date | null;
  createdAt: Date;
}

export interface PlatformSystemHealthDto {
  totalOrganizations: number;
  activeOrganizations: number;
  pendingApprovalOrganizations: number;
  suspendedOrganizations: number;
  expiredOrPastDueSubscriptions: number;
  expiringTrialsWithin7Days: number;
  totalActiveEmployeesCount: number;
  totalRegisteredDevicesCount: number;
  onlineDevicesCount: number;
  activeSupportGrantsCount: number;
  privacyNotice: string;
  generatedAtUtc: string;
}

export interface PlatformCustomerConfigViewDto {
  organizationId: string;
  organizationName: string;
  grantId: string;
  grantScope: SupportAccessScope;
  grantExpiresAt: Date;
  timezone: string;
  dateFormat: string;
  timeFormat: '12h' | '24h';
  weekStartDay: 0 | 1 | 6;
  retentionDays: number;
  features: Required<OrganizationFeatures>;
}

export interface PlatformUserDirectoryMembershipDto {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  roleCode: string;
  roleName: string;
  status: string;
}

export interface PlatformUserDirectoryItemDto {
  id: string;
  email: string;
  fullName: string | null;
  isPlatformAdmin: boolean;
  isActive: boolean;
  createdAt: Date;
  lastSignInAt: Date | null;
  memberships: PlatformUserDirectoryMembershipDto[];
}

export interface PlatformRegisterClientResultDto {
  organizationId: string;
  slug: string;
  name: string;
  adminUserId: string;
  adminEmail: string;
  planCode: string;
  subscriptionStatus: TenantSubscriptionStatus;
  startsAt: Date;
  endsAt: Date | null;
  trialEndsAt: Date | null;
  passwordResetSent: boolean;
}
