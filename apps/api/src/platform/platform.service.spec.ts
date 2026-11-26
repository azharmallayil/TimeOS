import type { TypedSupabaseClient } from '@timeos/database';
import { ForbiddenError, PLATFORM_PRIVACY_HEALTH_NOTICE, type AuthContext } from '@timeos/shared';
import type { SupabaseService } from '../supabase/supabase.service';
import { PlatformService } from './platform.service';
import { SubscriptionEnforcementService } from './subscription-enforcement.service';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const PLAN_ID = '22222222-2222-4222-8222-222222222222';

function makePlatformAdminAuth(): AuthContext {
  return {
    user: {
      id: 'platform-owner-1',
      email: 'owner@timeos.cloud',
      isActive: true,
      isPlatformAdmin: true,
    },
    profile: {
      id: 'platform-owner-1',
      firstName: 'Platform',
      lastName: 'Owner',
      displayName: 'Platform Owner',
      phone: null,
      avatarUrl: null,
      preferredLocale: 'en',
      preferredTimezone: 'UTC',
      defaultOrganizationId: null,
    },
    memberships: [],
    activeOrganizationId: null,
    activeMembership: null,
    permissions: [],
  };
}

function makeSaasStub(overrides?: {
  orgStatus?: string;
  subStatus?: string;
  trialEndsAt?: string | null;
  maxEmployees?: number;
  empCount?: number;
  payrollModuleEnabled?: boolean;
  grantScope?: 'config_read' | 'config_write' | null;
}) {
  const auditInserts: Array<Record<string, unknown>> = [];
  const orgState: Record<string, unknown> = {
    id: ORG_ID,
    name: 'Acme Logistics',
    slug: 'acme-logistics',
    status: overrides?.orgStatus ?? 'active',
    is_active: true,
    contact_email: 'admin@acme.test',
    country_code: 'SA',
    suspension_reason: null,
    last_activity_at: null,
    approved_at: null,
    suspended_at: null,
    created_at: '2026-11-01T00:00:00Z',
  };
  const subState: Record<string, unknown> = {
    organization_id: ORG_ID,
    plan_id: PLAN_ID,
    status: overrides?.subStatus ?? 'trial',
    starts_at: '2026-11-01T00:00:00Z',
    trial_ends_at: overrides?.trialEndsAt ?? '2027-01-01T00:00:00Z',
    ends_at: null,
    max_employees_override: null,
    max_devices_override: null,
    max_branches_override: null,
    suspension_reason: null,
    subscription_plans: {
      code: 'trial',
      name: 'Trial',
      max_employees: overrides?.maxEmployees ?? 25,
      max_devices: 3,
      max_branches: 2,
      enabled_modules: {
        biometric_attendance: true,
        payroll_prep: overrides?.payrollModuleEnabled ?? true,
        api_access: true,
      },
      billing_model: 'free_trial',
    },
  };

  const from = (table: string) => {
    let mode: 'select' | 'insert' | 'update' = 'select';
    let payload: Record<string, unknown> = {};

    const exec = () => {
      if (table === 'organizations') {
        if (mode === 'update') {
          Object.assign(orgState, payload);
          return { data: orgState, error: null };
        }
        return { data: [orgState], error: null };
      }
      if (table === 'organization_subscriptions') {
        if (mode === 'update') {
          Object.assign(subState, payload);
          return { data: subState, error: null };
        }
        return { data: [subState], error: null };
      }
      if (table === 'subscription_plans') {
        if (mode === 'insert') {
          return {
            data: {
              id: 'plan-new',
              ...payload,
              created_at: '2026-11-25T10:00:00Z',
              updated_at: '2026-11-25T10:00:00Z',
            },
            error: null,
          };
        }
        return {
          data: [
            {
              id: PLAN_ID,
              code: 'trial',
              name: 'Trial',
              description: null,
              max_employees: overrides?.maxEmployees ?? 25,
              max_devices: 3,
              max_branches: 2,
              trial_days: 14,
              billing_model: 'free_trial',
              enabled_modules: {
                biometric_attendance: true,
                payroll_prep: overrides?.payrollModuleEnabled ?? true,
              },
              sort_order: 10,
              is_active: true,
              created_at: '2026-11-01T00:00:00Z',
              updated_at: '2026-11-01T00:00:00Z',
            },
          ],
          error: null,
        };
      }
      if (table === 'organization_settings') {
        if (mode === 'update') {
          return { data: { ...payload }, error: null };
        }
        return {
          data: {
            timezone: 'Asia/Riyadh',
            date_format: 'YYYY-MM-DD',
            time_format: '24h',
            week_start_day: 0,
            retention_days: 365,
            features: {},
          },
          error: null,
        };
      }
      if (table === 'employees') {
        const count = overrides?.empCount ?? 2;
        return { data: [], count, error: null };
      }
      if (table === 'devices') {
        return { data: [{ organization_id: ORG_ID, is_active: true, connection_status: 'online' }], count: 1, error: null };
      }
      if (table === 'branches') {
        return { data: [{ organization_id: ORG_ID, is_active: true }], count: 1, error: null };
      }
      if (table === 'user_organization_memberships') {
        return { data: [{ organization_id: ORG_ID, status: 'active', is_active: true }], count: 1, error: null };
      }
      if (table === 'platform_support_access_grants') {
        if (!overrides?.grantScope) {
          return { data: [], error: null };
        }
        return {
          data: [
            {
              id: 'grant-1',
              organization_id: ORG_ID,
              scope: overrides.grantScope,
              status: 'active',
              reason: 'Troubleshooting',
              expires_at: '2027-01-01T00:00:00Z',
              revoked_at: null,
              approved_at: '2026-11-25T10:00:00Z',
              created_at: '2026-11-25T10:00:00Z',
            },
          ],
          error: null,
        };
      }
      if (table === 'platform_audit_logs') {
        if (mode === 'insert') {
          auditInserts.push(payload);
          return { data: { id: `pal-${auditInserts.length}`, ...payload }, error: null };
        }
        return { data: auditInserts, count: auditInserts.length, error: null };
      }
      return { data: [], count: 0, error: null };
    };

    const builder = {
      select: () => builder,
      insert: (d: Record<string, unknown>) => {
        mode = 'insert';
        payload = d;
        return builder;
      },
      update: (d: Record<string, unknown>) => {
        mode = 'update';
        payload = d;
        return builder;
      },
      eq: () => builder,
      neq: () => builder,
      gte: () => builder,
      gt: () => builder,
      is: () => builder,
      order: () => builder,
      range: () => builder,
      limit: () => builder,
      maybeSingle: async () => {
        const res = exec();
        return {
          ...res,
          data: Array.isArray(res.data) ? (res.data[0] ?? null) : res.data,
        };
      },
      single: async () => {
        const res = exec();
        return {
          ...res,
          data: Array.isArray(res.data) ? (res.data[0] ?? null) : res.data,
        };
      },
      then: (res: (v: unknown) => void) => res(exec()),
    };
    return builder;
  };

  return {
    client: { from } as unknown as TypedSupabaseClient,
    orgState,
    subState,
    auditInserts,
  };
}

describe('Phase 9 Subscription Enforcement & Platform Governance', () => {
  it('blocks suspended orgs, expired trials, disabled modules, and quota overflows on the backend', async () => {
    const suspendedStub = makeSaasStub({ orgStatus: 'suspended' });
    const enforcement = new SubscriptionEnforcementService({
      hasAdminClient: () => false,
      getAdminClient: () => suspendedStub.client,
    } as unknown as SupabaseService);

    await expect(
      enforcement.assertOrganizationOperational(suspendedStub.client, ORG_ID),
    ).rejects.toThrow(ForbiddenError);

    const expiredStub = makeSaasStub({
      orgStatus: 'active',
      subStatus: 'trial',
      trialEndsAt: '2020-01-01T00:00:00Z',
    });
    await expect(
      enforcement.assertOrganizationOperational(expiredStub.client, ORG_ID),
    ).rejects.toThrow(ForbiddenError);

    const quotaFullStub = makeSaasStub({ maxEmployees: 10, empCount: 10 });
    await expect(
      enforcement.assertWithinQuota(quotaFullStub.client, ORG_ID, 'employees', 1),
    ).rejects.toThrow(ForbiddenError);

    const noPayrollStub = makeSaasStub({ payrollModuleEnabled: false });
    await expect(
      enforcement.assertModuleAccess(noPayrollStub.client, ORG_ID, 'payrollPrep'),
    ).rejects.toThrow(ForbiddenError);
  });

  it('requires explicit customer authorization grants for support inspection/config changes and records platform audit logs', async () => {
    const noGrantStub = makeSaasStub({ grantScope: null, orgStatus: 'pending_approval' });
    const enforcement = new SubscriptionEnforcementService({
      hasAdminClient: () => false,
      getAdminClient: () => noGrantStub.client,
    } as unknown as SupabaseService);
    const platform = new PlatformService(
      { hasAdminClient: () => false, getAdminClient: () => noGrantStub.client } as unknown as SupabaseService,
      enforcement,
    );
    const owner = makePlatformAdminAuth();

    const approved = await platform.approveOrganization(noGrantStub.client, owner, ORG_ID, {
      planCode: 'trial',
    });
    expect(approved.status).toBe('active');
    expect(noGrantStub.auditInserts.some((a) => a.action === 'platform.organization_approved')).toBe(
      true,
    );

    await expect(platform.getCustomerSupportConfig(noGrantStub.client, owner, ORG_ID)).rejects.toThrow(
      ForbiddenError,
    );

    const readGrantStub = makeSaasStub({ grantScope: 'config_read' });
    const readPlatform = new PlatformService(
      { hasAdminClient: () => false, getAdminClient: () => readGrantStub.client } as unknown as SupabaseService,
      enforcement,
    );
    const supportCfg = await readPlatform.getCustomerSupportConfig(readGrantStub.client, owner, ORG_ID);
    expect(supportCfg.timezone).toBe('Asia/Riyadh');

    // Read-only grant rejects configuration updates
    await expect(
      readPlatform.updateCustomerConfigWithGrant(readGrantStub.client, owner, ORG_ID, {
        timezone: 'UTC',
      }),
    ).rejects.toThrow(ForbiddenError);

    const health = await readPlatform.getSystemHealth(readGrantStub.client);
    expect(health.privacyNotice).toBe(PLATFORM_PRIVACY_HEALTH_NOTICE);
    expect(health.totalOrganizations).toBe(1);
  });
});
