import { describe, expect, it } from 'vitest';
import {
  checkResourceQuota,
  evaluateSubscriptionStatus,
  isPlatformModuleEnabled,
  normalizeOrganizationModules,
} from '../index';

describe('@timeos/shared Phase 9 Subscription & Governance Helpers', () => {
  it('blocks suspended, pending approval, and expired subscriptions cleanly', () => {
    const suspended = evaluateSubscriptionStatus({
      organizationStatus: 'suspended',
      organizationIsActive: true,
      subscriptionStatus: 'active',
      trialEndsAt: null,
      endsAt: null,
    });
    expect(suspended.isOperational).toBe(false);
    expect(suspended.errorCode).toBe('ORGANIZATION_SUSPENDED');

    const pending = evaluateSubscriptionStatus({
      organizationStatus: 'pending_approval',
      organizationIsActive: true,
      subscriptionStatus: 'trial',
      trialEndsAt: '2026-12-30T00:00:00Z',
      endsAt: null,
    });
    expect(pending.isOperational).toBe(false);
    expect(pending.errorCode).toBe('ORGANIZATION_PENDING_APPROVAL');

    const expiredTrial = evaluateSubscriptionStatus({
      organizationStatus: 'active',
      organizationIsActive: true,
      subscriptionStatus: 'trial',
      trialEndsAt: '2026-11-01T00:00:00Z',
      endsAt: null,
      referenceNowUtc: new Date('2026-11-25T10:00:00Z'),
    });
    expect(expiredTrial.isOperational).toBe(false);
    expect(expiredTrial.errorCode).toBe('SUBSCRIPTION_EXPIRED');

    const validActive = evaluateSubscriptionStatus({
      organizationStatus: 'active',
      organizationIsActive: true,
      subscriptionStatus: 'active',
      trialEndsAt: null,
      endsAt: '2027-01-01T00:00:00Z',
      referenceNowUtc: new Date('2026-11-25T10:00:00Z'),
    });
    expect(validActive.isOperational).toBe(true);
  });

  it('enforces resource quotas and normalizes module feature flags across snake/camelCase', () => {
    expect(checkResourceQuota('employees', 24, 25, 1).allowed).toBe(true);
    expect(checkResourceQuota('employees', 25, 25, 1).allowed).toBe(false);
    expect(checkResourceQuota('employees', 20, 25, 6).allowed).toBe(false);
    expect(checkResourceQuota('devices', 3, 3, 1).allowed).toBe(false);
    expect(checkResourceQuota('branches', 2, 2, 1).allowed).toBe(false);

    const modules = normalizeOrganizationModules(
      { payroll_prep: false, api_access: true, workforce_intelligence: false },
      { reporting: false },
    );
    expect(isPlatformModuleEnabled(modules, 'payrollPrep')).toBe(false);
    expect(isPlatformModuleEnabled(modules, 'workforceIntelligence')).toBe(false);
    expect(isPlatformModuleEnabled(modules, 'reporting')).toBe(false);
    expect(isPlatformModuleEnabled(modules, 'apiAccess')).toBe(true);
  });
});
