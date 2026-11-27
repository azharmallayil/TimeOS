import type { OrganizationFeatures } from '../types/organization';
import type {
  OrganizationLifecycleStatus,
  PlatformModuleKey,
  TenantSubscriptionStatus,
} from '../types/phase9';

const SNAKE_TO_CAMEL_MODULE: Record<string, keyof OrganizationFeatures> = {
  biometric_attendance: 'biometricAttendance',
  biometricAttendance: 'biometricAttendance',
  mobile_attendance: 'mobileAttendance',
  mobileAttendance: 'mobileAttendance',
  geofencing: 'geofencing',
  leave_management: 'leaveManagement',
  leaveManagement: 'leaveManagement',
  shift_management: 'shiftManagement',
  shiftManagement: 'shiftManagement',
  overtime_rules: 'overtimeRules',
  overtimeRules: 'overtimeRules',
  reporting: 'reporting',
  payroll_prep: 'payrollPrep',
  payrollPrep: 'payrollPrep',
  api_access: 'apiAccess',
  apiAccess: 'apiAccess',
  workforce_intelligence: 'workforceIntelligence',
  workforceIntelligence: 'workforceIntelligence',
};

export function normalizeOrganizationModules(
  rawPlanModules: unknown,
  rawOrgFeatures?: unknown,
): Required<OrganizationFeatures> {
  const result: Required<OrganizationFeatures> = {
    biometricAttendance: true,
    mobileAttendance: true,
    geofencing: true,
    leaveManagement: true,
    shiftManagement: true,
    overtimeRules: true,
    reporting: true,
    payrollPrep: true,
    apiAccess: true,
    workforceIntelligence: true,
  };

  if (rawPlanModules && typeof rawPlanModules === 'object' && !Array.isArray(rawPlanModules)) {
    for (const [k, v] of Object.entries(rawPlanModules as Record<string, unknown>)) {
      const mapped = SNAKE_TO_CAMEL_MODULE[k];
      if (mapped && typeof v === 'boolean') {
        result[mapped] = v;
      }
    }
  }

  if (rawOrgFeatures && typeof rawOrgFeatures === 'object' && !Array.isArray(rawOrgFeatures)) {
    for (const [k, v] of Object.entries(rawOrgFeatures as Record<string, unknown>)) {
      const mapped = SNAKE_TO_CAMEL_MODULE[k];
      if (mapped && typeof v === 'boolean' && v === false) {
        result[mapped] = false;
      }
    }
  }

  return result;
}

export interface SubscriptionEnforcementInput {
  organizationStatus: OrganizationLifecycleStatus | string;
  organizationIsActive: boolean;
  subscriptionStatus: TenantSubscriptionStatus | string;
  trialEndsAt: string | Date | null;
  endsAt: string | Date | null;
  referenceNowUtc?: Date;
}

export interface SubscriptionEnforcementVerdict {
  isOperational: boolean;
  errorCode:
    | null
    | 'ORGANIZATION_SUSPENDED'
    | 'ORGANIZATION_PENDING_APPROVAL'
    | 'SUBSCRIPTION_SUSPENDED'
    | 'SUBSCRIPTION_EXPIRED';
  reason: string | null;
}

export function evaluateSubscriptionStatus(
  input: SubscriptionEnforcementInput,
): SubscriptionEnforcementVerdict {
  const nowMs = (input.referenceNowUtc ?? new Date()).getTime();

  if (!input.organizationIsActive || input.organizationStatus === 'suspended' || input.organizationStatus === 'archived') {
    return {
      isOperational: false,
      errorCode: 'ORGANIZATION_SUSPENDED',
      reason: 'Organization account is suspended or inactive; API access is blocked.',
    };
  }

  if (input.organizationStatus === 'pending_approval') {
    return {
      isOperational: false,
      errorCode: 'ORGANIZATION_PENDING_APPROVAL',
      reason: 'Organization registration is awaiting platform owner approval.',
    };
  }

  if (
    input.subscriptionStatus === 'suspended' ||
    input.subscriptionStatus === 'cancelled' ||
    input.subscriptionStatus === 'past_due'
  ) {
    return {
      isOperational: false,
      errorCode: 'SUBSCRIPTION_SUSPENDED',
      reason: `Organization subscription status is '${input.subscriptionStatus}'.`,
    };
  }

  if (input.subscriptionStatus === 'expired') {
    return {
      isOperational: false,
      errorCode: 'SUBSCRIPTION_EXPIRED',
      reason: 'Organization subscription has expired.',
    };
  }

  if (input.subscriptionStatus === 'trial' && input.trialEndsAt) {
    const trialEndMs = new Date(input.trialEndsAt).getTime();
    if (!Number.isNaN(trialEndMs) && trialEndMs <= nowMs) {
      return {
        isOperational: false,
        errorCode: 'SUBSCRIPTION_EXPIRED',
        reason: 'Organization evaluation trial period has expired.',
      };
    }
  }

  if (input.endsAt) {
    const endsMs = new Date(input.endsAt).getTime();
    if (!Number.isNaN(endsMs) && endsMs <= nowMs) {
      return {
        isOperational: false,
        errorCode: 'SUBSCRIPTION_EXPIRED',
        reason: 'Organization subscription period has ended.',
      };
    }
  }

  return {
    isOperational: true,
    errorCode: null,
    reason: null,
  };
}

export function checkResourceQuota(
  resource: 'employees' | 'devices' | 'branches',
  currentCount: number,
  maxAllowed: number,
  delta = 1,
): { allowed: boolean; reason: string | null } {
  if (currentCount + delta > maxAllowed) {
    return {
      allowed: false,
      reason: `Subscription ${resource} limit reached (${currentCount}/${maxAllowed}). Upgrade your subscription plan to add more ${resource}.`,
    };
  }
  return { allowed: true, reason: null };
}

export function isPlatformModuleEnabled(
  modules: Required<OrganizationFeatures>,
  moduleKey: PlatformModuleKey,
): boolean {
  return modules[moduleKey] !== false;
}

export function computeSubscriptionWindow(input: {
  status: 'trial' | 'active' | TenantSubscriptionStatus;
  startsAt?: string | Date | null;
  endsAt?: string | Date | null;
  trialEndsAt?: string | Date | null;
  durationDays?: number | null;
  defaultTrialDays?: number;
  referenceNowUtc?: Date;
}): {
  startsAt: Date;
  endsAt: Date | null;
  trialEndsAt: Date | null;
  durationDays: number | null;
} {
  const start = input.startsAt ? new Date(input.startsAt) : new Date(input.referenceNowUtc ?? new Date());
  let end = input.endsAt ? new Date(input.endsAt) : null;
  let trialEnd = input.trialEndsAt ? new Date(input.trialEndsAt) : null;

  if (!end && input.durationDays && input.durationDays > 0) {
    end = new Date(start.getTime() + input.durationDays * 86_400_000);
  }

  if (input.status === 'trial') {
    if (!trialEnd) {
      if (end) {
        trialEnd = new Date(end.getTime());
      } else {
        const days = input.durationDays ?? input.defaultTrialDays ?? 14;
        trialEnd = new Date(start.getTime() + Math.max(days, 1) * 86_400_000);
        end = new Date(trialEnd.getTime());
      }
    } else if (!end) {
      end = new Date(trialEnd.getTime());
    }
  }

  const resolvedEnd = end ?? (input.status === 'trial' ? trialEnd : null);
  const durationDays =
    resolvedEnd && resolvedEnd.getTime() > start.getTime()
      ? Math.max(1, Math.round((resolvedEnd.getTime() - start.getTime()) / 86_400_000))
      : null;

  return {
    startsAt: start,
    endsAt: resolvedEnd,
    trialEndsAt: input.status === 'trial' ? trialEnd : input.trialEndsAt ? new Date(input.trialEndsAt) : null,
    durationDays,
  };
}
