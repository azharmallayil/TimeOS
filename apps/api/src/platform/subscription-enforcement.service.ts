import { Injectable } from '@nestjs/common';
import type { TypedSupabaseClient } from '@timeos/database';
import {
  ForbiddenError,
  ValidationError,
  checkResourceQuota,
  evaluateSubscriptionStatus,
  isPlatformModuleEnabled,
  normalizeOrganizationModules,
  type OrganizationFeatures,
  type OrganizationLifecycleStatus,
  type PlanBillingModel,
  type PlatformModuleKey,
  type TenantSubscriptionOverviewDto,
  type TenantSubscriptionStatus,
} from '@timeos/shared';
import { SupabaseService } from '../supabase/supabase.service';

interface SubscriptionJoinRow {
  status: string;
  starts_at: string;
  trial_ends_at: string | null;
  ends_at: string | null;
  max_employees_override: number | null;
  max_devices_override: number | null;
  max_branches_override: number | null;
  suspension_reason: string | null;
  subscription_plans: {
    code: string;
    name: string;
    max_employees: number;
    max_devices: number;
    max_branches: number;
    enabled_modules: unknown;
    billing_model: string;
  } | null;
}

@Injectable()
export class SubscriptionEnforcementService {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getReader(fallback: TypedSupabaseClient): TypedSupabaseClient {
    return this.supabaseService.hasAdminClient() ? this.supabaseService.getAdminClient() : fallback;
  }

  async loadTenantOverview(
    supabase: TypedSupabaseClient,
    organizationId: string,
  ): Promise<TenantSubscriptionOverviewDto | null> {
    const client = this.getReader(supabase);
    const [orgRes, settingsRes, subRes] = await Promise.all([
      client
        .from('organizations')
        .select('id, name, slug, status, is_active, suspension_reason')
        .eq('id', organizationId)
        .maybeSingle(),
      client
        .from('organization_settings')
        .select('features')
        .eq('organization_id', organizationId)
        .maybeSingle(),
      client
        .from('organization_subscriptions')
        .select(
          'status, starts_at, trial_ends_at, ends_at, max_employees_override, max_devices_override, max_branches_override, suspension_reason, subscription_plans(code, name, max_employees, max_devices, max_branches, enabled_modules, billing_model)',
        )
        .eq('organization_id', organizationId)
        .maybeSingle(),
    ]);

    if (orgRes.error || subRes.error) {
      throw new ValidationError(orgRes.error?.message ?? subRes.error?.message ?? 'Subscription lookup failed');
    }

    const org = orgRes.data;
    const sub = subRes.data as unknown as SubscriptionJoinRow | null;
    if (!org && !sub) {
      return null;
    }

    const plan = sub?.subscription_plans ?? null;
    const maxEmployees = sub?.max_employees_override ?? plan?.max_employees ?? 25;
    const maxDevices = sub?.max_devices_override ?? plan?.max_devices ?? 5;
    const maxBranches = sub?.max_branches_override ?? plan?.max_branches ?? 3;
    const enabledModules = normalizeOrganizationModules(
      plan?.enabled_modules,
      settingsRes.data?.features,
    );

    const orgStatus = (org?.status ?? 'active') as OrganizationLifecycleStatus;
    const subStatus = (sub?.status ?? 'trial') as TenantSubscriptionStatus;

    const verdict = evaluateSubscriptionStatus({
      organizationStatus: orgStatus,
      organizationIsActive: org?.is_active ?? true,
      subscriptionStatus: subStatus,
      trialEndsAt: sub?.trial_ends_at ?? null,
      endsAt: sub?.ends_at ?? null,
    });

    const [empCountRes, devCountRes, brCountRes, memCountRes] = await Promise.all([
      client
        .from('employees')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId)
        .neq('status', 'terminated'),
      client
        .from('devices')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId)
        .eq('is_active', true),
      client
        .from('branches')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId)
        .eq('is_active', true),
      client
        .from('user_organization_memberships')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId)
        .eq('status', 'active')
        .eq('is_active', true),
    ]);

    const usedEmployees = empCountRes.count ?? 0;
    const usedDevices = devCountRes.count ?? 0;
    const usedBranches = brCountRes.count ?? 0;
    const activeMemberships = memCountRes.count ?? 0;

    return {
      organizationId,
      organizationName: org?.name ?? 'Workspace',
      organizationSlug: org?.slug ?? 'workspace',
      organizationStatus: orgStatus,
      subscriptionStatus: subStatus,
      planCode: plan?.code ?? 'trial',
      planName: plan?.name ?? 'Trial',
      billingModel: (plan?.billing_model ?? 'free_trial') as PlanBillingModel,
      startsAt: sub?.starts_at ? new Date(sub.starts_at) : new Date(),
      trialEndsAt: sub?.trial_ends_at ? new Date(sub.trial_ends_at) : null,
      endsAt: sub?.ends_at ? new Date(sub.ends_at) : null,
      isOperational: verdict.isOperational,
      blockReason: verdict.reason,
      suspensionReason: org?.suspension_reason ?? sub?.suspension_reason ?? null,
      quotas: {
        employees: {
          used: usedEmployees,
          limit: maxEmployees,
          remaining: Math.max(0, maxEmployees - usedEmployees),
        },
        devices: {
          used: usedDevices,
          limit: maxDevices,
          remaining: Math.max(0, maxDevices - usedDevices),
        },
        branches: {
          used: usedBranches,
          limit: maxBranches,
          remaining: Math.max(0, maxBranches - usedBranches),
        },
        activeMemberships,
      },
      enabledModules,
    };
  }

  async assertOrganizationOperational(
    supabase: TypedSupabaseClient,
    organizationId: string,
    method?: string,
    path?: string,
  ): Promise<boolean> {
    const client = this.getReader(supabase);
    const [orgRes, subRes] = await Promise.all([
      client
        .from('organizations')
        .select('status, is_active, suspension_reason')
        .eq('id', organizationId)
        .maybeSingle(),
      client
        .from('organization_subscriptions')
        .select('status, trial_ends_at, ends_at, suspension_reason')
        .eq('organization_id', organizationId)
        .maybeSingle(),
    ]);

    const org = orgRes.data;
    const sub = subRes.data;
    if (!org && !sub) {
      return true;
    }

    const verdict = evaluateSubscriptionStatus({
      organizationStatus: org?.status ?? 'active',
      organizationIsActive: org?.is_active ?? true,
      subscriptionStatus: sub?.status ?? 'active',
      trialEndsAt: sub?.trial_ends_at ?? null,
      endsAt: sub?.ends_at ?? null,
    });

    if (!verdict.isOperational) {
      // Allow read-only inspection of current organization/subscription status & support access grants for billing recovery
      const cleanPath = path ?? '';
      const isReadRecoveryEndpoint =
        (method === 'GET' && cleanPath.includes('/organizations/current')) ||
        cleanPath.includes('/organizations/current/support-access');
      if (isReadRecoveryEndpoint && org?.status !== 'suspended') {
        return true;
      }

      const reasonDetail = org?.suspension_reason ?? sub?.suspension_reason;
      throw new ForbiddenError(
        reasonDetail ? `${verdict.reason} Reason: ${reasonDetail}` : (verdict.reason ?? 'Subscription inactive'),
      );
    }

    return true;
  }

  async assertModuleAccess(
    supabase: TypedSupabaseClient,
    organizationId: string,
    moduleKey: PlatformModuleKey,
  ): Promise<Required<OrganizationFeatures>> {
    await this.assertOrganizationOperational(supabase, organizationId);
    const overview = await this.loadTenantOverview(supabase, organizationId);
    if (!overview) {
      return normalizeOrganizationModules(undefined, undefined);
    }

    if (!isPlatformModuleEnabled(overview.enabledModules, moduleKey)) {
      throw new ForbiddenError(
        `Module '${moduleKey}' is disabled on plan '${overview.planCode}'. Contact platform administration to enable access.`,
      );
    }

    return overview.enabledModules;
  }

  async assertWithinQuota(
    supabase: TypedSupabaseClient,
    organizationId: string,
    resource: 'employees' | 'devices' | 'branches',
    delta = 1,
  ): Promise<void> {
    await this.assertOrganizationOperational(supabase, organizationId);
    const overview = await this.loadTenantOverview(supabase, organizationId);
    if (!overview) {
      return;
    }

    const quota = overview.quotas[resource];
    const check = checkResourceQuota(resource, quota.used, quota.limit, delta);
    if (!check.allowed) {
      throw new ForbiddenError(check.reason ?? `Subscription ${resource} limit exceeded`);
    }
  }
}
