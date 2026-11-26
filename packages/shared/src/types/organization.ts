/** Hierarchical role system for multi-tenant platform */
export enum UserRole {
  PLATFORM_OWNER = 'platform_owner',
  SAAS_ADMIN = 'saas_admin',
  COMPANY_ADMIN = 'company_admin',
  BRANCH_ADMIN = 'branch_admin',
  HR_MANAGER = 'hr_manager',
  DEPARTMENT_MANAGER = 'department_manager',
  EMPLOYEE = 'employee',
  APPROVER = 'approver',
  AUDITOR = 'auditor',
}

/** Role hierarchy — higher number = more privilege */
export const ROLE_HIERARCHY: Record<UserRole, number> = {
  [UserRole.PLATFORM_OWNER]: 100,
  [UserRole.SAAS_ADMIN]: 90,
  [UserRole.COMPANY_ADMIN]: 70,
  [UserRole.BRANCH_ADMIN]: 60,
  [UserRole.HR_MANAGER]: 50,
  [UserRole.DEPARTMENT_MANAGER]: 40,
  [UserRole.APPROVER]: 30,
  [UserRole.EMPLOYEE]: 10,
  [UserRole.AUDITOR]: 5,
};

export enum OrganizationPlan {
  TRIAL = 'trial',
  STARTER = 'starter',
  PROFESSIONAL = 'professional',
  ENTERPRISE = 'enterprise',
}

export interface OrganizationFeatures {
  biometricAttendance: boolean;
  mobileAttendance: boolean;
  geofencing: boolean;
  leaveManagement: boolean;
  shiftManagement: boolean;
  overtimeRules: boolean;
  reporting: boolean;
  payrollPrep?: boolean;
  apiAccess: boolean;
  workforceIntelligence?: boolean;
}

export interface OrganizationSettings {
  timezone: string;
  dateFormat: string;
  timeFormat: '12h' | '24h';
  weekStartDay: 0 | 1 | 6; // Sunday, Monday, Saturday
  maxEmployees: number;
  maxDevices: number;
  maxBranches: number;
  retentionDays: number;
  features: OrganizationFeatures;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  plan: OrganizationPlan;
  settings: OrganizationSettings;
  createdAt: Date;
  updatedAt: Date;
}

export interface CostCenter {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface SubscriptionPlan {
  id: string;
  code: OrganizationPlan | string;
  name: string;
  description: string | null;
  maxEmployees: number;
  maxDevices: number;
  maxBranches: number;
  trialDays: number;
  enabledModules: OrganizationFeatures;
  isActive: boolean;
}

export interface OrganizationInvitation {
  id: string;
  organizationId: string;
  email: string;
  roleId: string;
  roleCode?: string;
  roleName?: string;
  branchIds: string[];
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  expiresAt: Date;
  acceptedAt: Date | null;
  createdAt: Date;
}

export interface AuditLogEntry {
  id: string;
  organizationId: string | null;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}
