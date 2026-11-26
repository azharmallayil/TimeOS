import { Injectable } from '@nestjs/common';
import type { Json, Tables, TablesUpdate, TypedSupabaseClient } from '@timeos/database';
import {
  DuplicateError,
  ForbiddenError,
  NotFoundError,
  PLATFORM_PRIVACY_HEALTH_NOTICE,
  ValidationError,
  normalizeOrganizationModules,
  type AuthContext,
  type OrganizationLifecycleStatus,
  type OrganizationUsageSnapshotRecord,
  type PlanBillingModel,
  type PlatformAuditLogRecord,
  type PlatformCustomerConfigViewDto,
  type PlatformSystemHealthDto,
  type PlatformTenantSummaryDto,
  type SubscriptionPlanRecord,
  type SupportAccessGrantRecord,
  type SupportAccessScope,
  type SupportGrantStatus,
  type TenantSubscriptionStatus,
} from '@timeos/shared';
import type {
  ApproveOrganizationInput,
  CreateSubscriptionPlanInput,
  PlatformAuditQueryInput,
  SuspendOrganizationInput,
  UpdateCustomerConfigInput,
  UpdateSubscriptionPlanInput,
  UpdateTenantSubscriptionInput,
} from '@timeos/validation';
import { SupabaseService } from '../supabase/supabase.service';
import { SubscriptionEnforcementService } from './subscription-enforcement.service';

@Injectable()
export class PlatformService {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly enforcement: SubscriptionEnforcementService,
  ) {}

  private getClient(fallback: TypedSupabaseClient): TypedSupabaseClient {
    return this.supabaseService.hasAdminClient() ? this.supabaseService.getAdminClient() : fallback;
  }

  private mapPlanRow(row: Tables<'subscription_plans'>): SubscriptionPlanRecord {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      description: row.description,
      maxEmployees: row.max_employees,
      maxDevices: row.max_devices,
      maxBranches: row.max_branches,
      trialDays: row.trial_days,
      billingModel: row.billing_model as PlanBillingModel,
      enabledModules: normalizeOrganizationModules(row.enabled_modules),
      sortOrder: row.sort_order,
      isActive: row.is_active,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  private mapGrantRow(
    row: Tables<'platform_support_access_grants'>,
    orgName?: string,
  ): SupportAccessGrantRecord {
    const expired =
      row.status === 'active' && !row.revoked_at && new Date(row.expires_at).getTime() <= Date.now();
    return {
      id: row.id,
      organizationId: row.organization_id,
      organizationName: orgName,
      requestedByUserId: row.requested_by_user_id,
      grantedByUserId: row.granted_by_user_id,
      supportUserId: row.support_user_id,
      reason: row.reason,
      scope: row.scope as SupportAccessScope,
      status: (expired ? 'expired' : row.status) as SupportGrantStatus,
      approvedAt: new Date(row.approved_at),
      expiresAt: new Date(row.expires_at),
      revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
      lastUsedAt: row.last_used_at ? new Date(row.last_used_at) : null,
      createdAt: new Date(row.created_at),
    };
  }

  async logPlatformAction(
    client: TypedSupabaseClient,
    params: {
      actor: AuthContext['user'];
      action: string;
      targetOrganizationId?: string | null;
      targetEntityType: string;
      targetEntityId?: string | null;
      summary: string;
      metadata?: Record<string, unknown>;
    },
  ): Promise<void> {
    await client.from('platform_audit_logs').insert({
      actor_user_id: params.actor.id,
      actor_email: params.actor.email,
      action: params.action,
      target_organization_id: params.targetOrganizationId ?? null,
      target_entity_type: params.targetEntityType,
      target_entity_id: params.targetEntityId ?? null,
      summary: params.summary,
      metadata: (params.metadata ?? {}) as Json,
    });
  }

  async listPlans(supabase: TypedSupabaseClient): Promise<SubscriptionPlanRecord[]> {
    const client = this.getClient(supabase);
    const { data, error } = await client
      .from('subscription_plans')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });
    if (error) throw new ValidationError(error.message);
    return (data ?? []).map((row) => this.mapPlanRow(row));
  }

  async createPlan(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateSubscriptionPlanInput,
  ): Promise<SubscriptionPlanRecord> {
    const client = this.getClient(supabase);
    const { data, error } = await client
      .from('subscription_plans')
      .insert({
        code: input.code,
        name: input.name,
        description: input.description ?? null,
        max_employees: input.maxEmployees,
        max_devices: input.maxDevices,
        max_branches: input.maxBranches,
        trial_days: input.trialDays,
        billing_model: input.billingModel,
        enabled_modules: input.enabledModules as unknown as Json,
        sort_order: input.sortOrder,
        is_active: input.isActive,
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') throw new DuplicateError('SubscriptionPlan', 'code');
      throw new ValidationError(error.message);
    }

    await this.logPlatformAction(client, {
      actor: authContext.user,
      action: 'platform.plan_created',
      targetEntityType: 'subscription_plan',
      targetEntityId: data.id,
      summary: `Created configurable subscription plan '${data.code}' (${data.name})`,
      metadata: {
        maxEmployees: data.max_employees,
        maxDevices: data.max_devices,
        maxBranches: data.max_branches,
        billingModel: data.billing_model,
      },
    });

    return this.mapPlanRow(data);
  }

  async updatePlan(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    planId: string,
    input: UpdateSubscriptionPlanInput,
  ): Promise<SubscriptionPlanRecord> {
    const client = this.getClient(supabase);
    const updates: Partial<Tables<'subscription_plans'>> = {};
    if (input.name !== undefined) updates.name = input.name;
    if (input.description !== undefined) updates.description = input.description;
    if (input.maxEmployees !== undefined) updates.max_employees = input.maxEmployees;
    if (input.maxDevices !== undefined) updates.max_devices = input.maxDevices;
    if (input.maxBranches !== undefined) updates.max_branches = input.maxBranches;
    if (input.trialDays !== undefined) updates.trial_days = input.trialDays;
    if (input.billingModel !== undefined) updates.billing_model = input.billingModel;
    if (input.enabledModules !== undefined) {
      updates.enabled_modules = input.enabledModules as unknown as Json;
    }
    if (input.sortOrder !== undefined) updates.sort_order = input.sortOrder;
    if (input.isActive !== undefined) updates.is_active = input.isActive;

    const { data, error } = await client
      .from('subscription_plans')
      .update(updates)
      .eq('id', planId)
      .select('*')
      .maybeSingle();

    if (error) throw new ValidationError(error.message);
    if (!data) throw new NotFoundError('SubscriptionPlan', planId);

    await this.logPlatformAction(client, {
      actor: authContext.user,
      action: 'platform.plan_updated',
      targetEntityType: 'subscription_plan',
      targetEntityId: data.id,
      summary: `Updated configurable subscription plan '${data.code}'`,
      metadata: { fields: Object.keys(updates) },
    });

    return this.mapPlanRow(data);
  }

  async listTenants(supabase: TypedSupabaseClient): Promise<PlatformTenantSummaryDto[]> {
    const client = this.getClient(supabase);
    const [orgsRes, subsRes, plansRes, grantsRes, empRes, devRes, brRes, memRes] = await Promise.all([
      client.from('organizations').select('*').order('created_at', { ascending: false }).limit(200),
      client.from('organization_subscriptions').select('*'),
      client.from('subscription_plans').select('*'),
      client
        .from('platform_support_access_grants')
        .select('organization_id, status, expires_at, revoked_at')
        .eq('status', 'active'),
      client.from('employees').select('organization_id, status'),
      client.from('devices').select('organization_id, is_active, active_status'),
      client.from('branches').select('organization_id, is_active'),
      client.from('user_organization_memberships').select('organization_id, status, is_active'),
    ]);

    if (orgsRes.error) throw new ValidationError(orgsRes.error.message);

    const planMap = new Map((plansRes.data ?? []).map((p) => [p.id, p]));
    const subByOrg = new Map((subsRes.data ?? []).map((s) => [s.organization_id, s]));
    const nowMs = Date.now();
    const activeGrantsByOrg = new Set<string>();
    for (const g of grantsRes.data ?? []) {
      if (!g.revoked_at && new Date(g.expires_at).getTime() > nowMs) {
        activeGrantsByOrg.add(g.organization_id);
      }
    }

    const empCount = new Map<string, number>();
    for (const e of empRes.data ?? []) {
      if (e.status !== 'terminated') {
        empCount.set(e.organization_id, (empCount.get(e.organization_id) ?? 0) + 1);
      }
    }
    const devCount = new Map<string, number>();
    for (const d of devRes.data ?? []) {
      if (d.is_active) {
        devCount.set(d.organization_id, (devCount.get(d.organization_id) ?? 0) + 1);
      }
    }
    const brCount = new Map<string, number>();
    for (const b of brRes.data ?? []) {
      if (b.is_active) {
        brCount.set(b.organization_id, (brCount.get(b.organization_id) ?? 0) + 1);
      }
    }
    const memCount = new Map<string, number>();
    for (const m of memRes.data ?? []) {
      if (m.status === 'active' && m.is_active) {
        memCount.set(m.organization_id, (memCount.get(m.organization_id) ?? 0) + 1);
      }
    }

    return (orgsRes.data ?? []).map((org) => {
      const sub = subByOrg.get(org.id);
      const plan = sub ? planMap.get(sub.plan_id) : undefined;
      return {
        id: org.id,
        name: org.name,
        slug: org.slug,
        status: org.status as OrganizationLifecycleStatus,
        isActive: org.is_active,
        contactEmail: org.contact_email,
        countryCode: org.country_code,
        planCode: plan?.code ?? 'trial',
        planName: plan?.name ?? 'Trial',
        subscriptionStatus: (sub?.status ?? 'trial') as TenantSubscriptionStatus,
        trialEndsAt: sub?.trial_ends_at ? new Date(sub.trial_ends_at) : null,
        endsAt: sub?.ends_at ? new Date(sub.ends_at) : null,
        maxEmployees: sub?.max_employees_override ?? plan?.max_employees ?? 25,
        maxDevices: sub?.max_devices_override ?? plan?.max_devices ?? 5,
        maxBranches: sub?.max_branches_override ?? plan?.max_branches ?? 3,
        usage: {
          activeEmployees: empCount.get(org.id) ?? 0,
          activeDevices: devCount.get(org.id) ?? 0,
          activeBranches: brCount.get(org.id) ?? 0,
          activeMemberships: memCount.get(org.id) ?? 0,
        },
        enabledModules: normalizeOrganizationModules(plan?.enabled_modules),
        hasActiveSupportGrant: activeGrantsByOrg.has(org.id),
        lastActivityAt: org.last_activity_at ? new Date(org.last_activity_at) : null,
        approvedAt: org.approved_at ? new Date(org.approved_at) : null,
        suspendedAt: org.suspended_at ? new Date(org.suspended_at) : null,
        suspensionReason: org.suspension_reason ?? sub?.suspension_reason ?? null,
        createdAt: new Date(org.created_at),
      };
    });
  }

  async approveOrganization(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    organizationId: string,
    input: ApproveOrganizationInput,
  ): Promise<{ organizationId: string; status: string; planCode: string }> {
    const client = this.getClient(supabase);
    const { data: org } = await client
      .from('organizations')
      .select('id, name, status')
      .eq('id', organizationId)
      .maybeSingle();
    if (!org) throw new NotFoundError('Organization', organizationId);

    const nowIso = new Date().toISOString();
    const { error: orgErr } = await client
      .from('organizations')
      .update({
        status: 'active',
        is_active: true,
        approved_at: nowIso,
        approved_by: authContext.user.id,
        suspended_at: null,
        suspended_by: null,
        suspension_reason: null,
      })
      .eq('id', organizationId);
    if (orgErr) throw new ValidationError(orgErr.message);

    let resolvedPlanCode = input.planCode ?? 'trial';
    if (input.planCode || input.trialDaysOverride !== undefined) {
      const { data: planRow } = await client
        .from('subscription_plans')
        .select('id, code, trial_days')
        .eq('code', resolvedPlanCode)
        .maybeSingle();
      if (!planRow) throw new NotFoundError('SubscriptionPlan', resolvedPlanCode);
      resolvedPlanCode = planRow.code;

      const trialDays = input.trialDaysOverride ?? planRow.trial_days;
      const trialEndsAt = new Date(Date.now() + trialDays * 86_400_000).toISOString();

      await client
        .from('organization_subscriptions')
        .update({
          plan_id: planRow.id,
          status: trialDays > 0 ? 'trial' : 'active',
          trial_ends_at: trialDays > 0 ? trialEndsAt : null,
          suspension_reason: null,
          updated_by: authContext.user.id,
        })
        .eq('organization_id', organizationId);
    }

    await this.logPlatformAction(client, {
      actor: authContext.user,
      action: 'platform.organization_approved',
      targetOrganizationId: organizationId,
      targetEntityType: 'organization',
      targetEntityId: organizationId,
      summary: `Approved organization '${org.name}' on plan '${resolvedPlanCode}'`,
      metadata: { previousStatus: org.status, note: input.note ?? null },
    });

    return { organizationId, status: 'active', planCode: resolvedPlanCode };
  }

  async suspendOrganization(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    organizationId: string,
    input: SuspendOrganizationInput,
  ): Promise<{ organizationId: string; status: string; reason: string }> {
    const client = this.getClient(supabase);
    const { data: org } = await client
      .from('organizations')
      .select('id, name')
      .eq('id', organizationId)
      .maybeSingle();
    if (!org) throw new NotFoundError('Organization', organizationId);

    const nowIso = new Date().toISOString();
    await client
      .from('organizations')
      .update({
        status: 'suspended',
        suspended_at: nowIso,
        suspended_by: authContext.user.id,
        suspension_reason: input.reason,
      })
      .eq('id', organizationId);

    await client
      .from('organization_subscriptions')
      .update({
        status: 'suspended',
        suspension_reason: input.reason,
        updated_by: authContext.user.id,
      })
      .eq('organization_id', organizationId);

    await this.logPlatformAction(client, {
      actor: authContext.user,
      action: 'platform.organization_suspended',
      targetOrganizationId: organizationId,
      targetEntityType: 'organization',
      targetEntityId: organizationId,
      summary: `Suspended organization '${org.name}': ${input.reason}`,
      metadata: { reason: input.reason },
    });

    return { organizationId, status: 'suspended', reason: input.reason };
  }

  async reactivateOrganization(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    organizationId: string,
  ): Promise<{ organizationId: string; status: string }> {
    const client = this.getClient(supabase);
    const { data: org } = await client
      .from('organizations')
      .select('id, name')
      .eq('id', organizationId)
      .maybeSingle();
    if (!org) throw new NotFoundError('Organization', organizationId);

    await client
      .from('organizations')
      .update({
        status: 'active',
        is_active: true,
        suspended_at: null,
        suspended_by: null,
        suspension_reason: null,
      })
      .eq('id', organizationId);

    await client
      .from('organization_subscriptions')
      .update({
        status: 'active',
        suspension_reason: null,
        updated_by: authContext.user.id,
      })
      .eq('organization_id', organizationId);

    await this.logPlatformAction(client, {
      actor: authContext.user,
      action: 'platform.organization_reactivated',
      targetOrganizationId: organizationId,
      targetEntityType: 'organization',
      targetEntityId: organizationId,
      summary: `Reactivated organization '${org.name}'`,
    });

    return { organizationId, status: 'active' };
  }

  async updateTenantSubscription(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    organizationId: string,
    input: UpdateTenantSubscriptionInput,
  ) {
    const client = this.getClient(supabase);
    const [{ data: org }, { data: plan }] = await Promise.all([
      client.from('organizations').select('id, name').eq('id', organizationId).maybeSingle(),
      client
        .from('subscription_plans')
        .select('id, code, name')
        .eq('code', input.planCode)
        .maybeSingle(),
    ]);

    if (!org) throw new NotFoundError('Organization', organizationId);
    if (!plan) throw new NotFoundError('SubscriptionPlan', input.planCode);

    const { error } = await client
      .from('organization_subscriptions')
      .update({
        plan_id: plan.id,
        status: input.status,
        trial_ends_at: input.trialEndsAt ?? null,
        ends_at: input.endsAt ?? null,
        max_employees_override: input.maxEmployeesOverride ?? null,
        max_devices_override: input.maxDevicesOverride ?? null,
        max_branches_override: input.maxBranchesOverride ?? null,
        suspension_reason: input.suspensionReason ?? null,
        notes: input.notes ?? null,
        updated_by: authContext.user.id,
      })
      .eq('organization_id', organizationId);

    if (error) throw new ValidationError(error.message);

    if (input.status === 'suspended' || input.status === 'cancelled') {
      await client
        .from('organizations')
        .update({
          status: 'suspended',
          suspended_at: new Date().toISOString(),
          suspended_by: authContext.user.id,
          suspension_reason: input.suspensionReason ?? `Subscription ${input.status}`,
        })
        .eq('id', organizationId);
    }

    await this.logPlatformAction(client, {
      actor: authContext.user,
      action: 'platform.subscription_updated',
      targetOrganizationId: organizationId,
      targetEntityType: 'organization_subscription',
      targetEntityId: organizationId,
      summary: `Updated '${org.name}' subscription to plan '${plan.code}' (${input.status})`,
      metadata: {
        planCode: plan.code,
        status: input.status,
        maxEmployeesOverride: input.maxEmployeesOverride ?? null,
        maxDevicesOverride: input.maxDevicesOverride ?? null,
        maxBranchesOverride: input.maxBranchesOverride ?? null,
      },
    });

    return this.enforcement.loadTenantOverview(client, organizationId);
  }

  async captureUsageSnapshot(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    organizationId: string,
  ): Promise<OrganizationUsageSnapshotRecord> {
    const client = this.getClient(supabase);
    const overview = await this.enforcement.loadTenantOverview(client, organizationId);
    if (!overview) throw new NotFoundError('Organization', organizationId);

    const monthStart = `${new Date().toISOString().slice(0, 7)}-01T00:00:00.000Z`;
    const today = new Date().toISOString().slice(0, 10);

    const [mobileRes, exportRes, apiLogRes] = await Promise.all([
      client
        .from('mobile_attendance_events')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId)
        .gte('created_at', monthStart),
      client
        .from('report_export_jobs')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId)
        .gte('created_at', monthStart),
      client
        .from('integration_logs')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId)
        .gte('created_at', monthStart),
    ]);

    const snapshotPayload = {
      organization_id: organizationId,
      snapshot_date: today,
      active_employees: overview.quotas.employees.used,
      active_branches: overview.quotas.branches.used,
      active_devices: overview.quotas.devices.used,
      active_memberships: overview.quotas.activeMemberships,
      mobile_punches_mtd: mobileRes.count ?? 0,
      report_exports_mtd: exportRes.count ?? 0,
      api_calls_mtd: apiLogRes.count ?? 0,
      calculated_at: new Date().toISOString(),
    };

    const { data: existing } = await client
      .from('organization_usage_snapshots')
      .select('id')
      .eq('organization_id', organizationId)
      .eq('snapshot_date', today)
      .maybeSingle();

    const { data, error } = existing
      ? await client
          .from('organization_usage_snapshots')
          .update(snapshotPayload)
          .eq('id', existing.id)
          .select('*')
          .single()
      : await client.from('organization_usage_snapshots').insert(snapshotPayload).select('*').single();

    if (error) throw new ValidationError(error.message);

    await this.logPlatformAction(client, {
      actor: authContext.user,
      action: 'platform.usage_snapshot_recorded',
      targetOrganizationId: organizationId,
      targetEntityType: 'organization_usage_snapshot',
      targetEntityId: data.id,
      summary: `Recorded aggregate usage snapshot for '${overview.organizationName}'`,
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      snapshotDate: data.snapshot_date,
      activeEmployees: data.active_employees,
      activeBranches: data.active_branches,
      activeDevices: data.active_devices,
      activeMemberships: data.active_memberships,
      mobilePunchesMtd: data.mobile_punches_mtd,
      reportExportsMtd: data.report_exports_mtd,
      apiCallsMtd: data.api_calls_mtd,
      calculatedAt: new Date(data.calculated_at),
    };
  }

  async getSystemHealth(supabase: TypedSupabaseClient): Promise<PlatformSystemHealthDto> {
    const client = this.getClient(supabase);
    const [orgsRes, subsRes, empRes, devRes, grantsRes] = await Promise.all([
      client.from('organizations').select('id, status, is_active'),
      client.from('organization_subscriptions').select('status, trial_ends_at, ends_at'),
      client.from('employees').select('id', { count: 'exact', head: true }).neq('status', 'terminated'),
      client.from('devices').select('id, connection_status, is_active'),
      client.from('platform_support_access_grants').select('id, status, expires_at, revoked_at').eq('status', 'active'),
    ]);

    const nowMs = Date.now();
    const sevenDaysMs = nowMs + 7 * 86_400_000;
    const orgs = orgsRes.data ?? [];
    const subs = subsRes.data ?? [];
    const devs = (devRes.data ?? []).filter((d) => d.is_active);
    const grants = (grantsRes.data ?? []).filter(
      (g) => !g.revoked_at && new Date(g.expires_at).getTime() > nowMs,
    );

    return {
      totalOrganizations: orgs.length,
      activeOrganizations: orgs.filter((o) => o.is_active && o.status === 'active').length,
      pendingApprovalOrganizations: orgs.filter((o) => o.status === 'pending_approval').length,
      suspendedOrganizations: orgs.filter((o) => !o.is_active || o.status === 'suspended').length,
      expiredOrPastDueSubscriptions: subs.filter(
        (s) =>
          s.status === 'expired' ||
          s.status === 'past_due' ||
          (s.ends_at !== null && new Date(s.ends_at).getTime() <= nowMs) ||
          (s.status === 'trial' && s.trial_ends_at !== null && new Date(s.trial_ends_at).getTime() <= nowMs),
      ).length,
      expiringTrialsWithin7Days: subs.filter(
        (s) =>
          s.status === 'trial' &&
          s.trial_ends_at !== null &&
          new Date(s.trial_ends_at).getTime() > nowMs &&
          new Date(s.trial_ends_at).getTime() <= sevenDaysMs,
      ).length,
      totalActiveEmployeesCount: empRes.count ?? 0,
      totalRegisteredDevicesCount: devs.length,
      onlineDevicesCount: devs.filter((d) => d.connection_status === 'online').length,
      activeSupportGrantsCount: grants.length,
      privacyNotice: PLATFORM_PRIVACY_HEALTH_NOTICE,
      generatedAtUtc: new Date().toISOString(),
    };
  }

  async listPlatformAuditLogs(
    supabase: TypedSupabaseClient,
    query: PlatformAuditQueryInput,
  ): Promise<{ items: PlatformAuditLogRecord[]; total: number; page: number; limit: number }> {
    const client = this.getClient(supabase);
    let q = client
      .from('platform_audit_logs')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false });

    if (query.targetOrganizationId) q = q.eq('target_organization_id', query.targetOrganizationId);
    if (query.action) q = q.eq('action', query.action);

    const from = (query.page - 1) * query.limit;
    const to = from + query.limit - 1;
    const { data, error, count } = await q.range(from, to);
    if (error) throw new ValidationError(error.message);

    return {
      items: (data ?? []).map((row) => ({
        id: row.id,
        actorUserId: row.actor_user_id,
        actorEmail: row.actor_email,
        action: row.action,
        targetOrganizationId: row.target_organization_id,
        targetEntityType: row.target_entity_type,
        targetEntityId: row.target_entity_id,
        summary: row.summary,
        metadata: (row.metadata as Record<string, unknown>) ?? {},
        createdAt: new Date(row.created_at),
      })),
      total: count ?? 0,
      page: query.page,
      limit: query.limit,
    };
  }

  async listSupportGrants(supabase: TypedSupabaseClient): Promise<SupportAccessGrantRecord[]> {
    const client = this.getClient(supabase);
    const [grantsRes, orgsRes] = await Promise.all([
      client
        .from('platform_support_access_grants')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
      client.from('organizations').select('id, name'),
    ]);
    if (grantsRes.error) throw new ValidationError(grantsRes.error.message);
    const orgNames = new Map((orgsRes.data ?? []).map((o) => [o.id, o.name]));
    return (grantsRes.data ?? []).map((row) =>
      this.mapGrantRow(row, orgNames.get(row.organization_id)),
    );
  }

  private async requireActiveSupportGrant(
    client: TypedSupabaseClient,
    organizationId: string,
    requiredScope: 'read' | 'write',
  ): Promise<Tables<'platform_support_access_grants'>> {
    const nowIso = new Date().toISOString();
    const { data: grants, error } = await client
      .from('platform_support_access_grants')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('status', 'active')
      .is('revoked_at', null)
      .gt('expires_at', nowIso)
      .order('expires_at', { ascending: false });

    if (error) throw new ValidationError(error.message);
    const grant = (grants ?? []).find((g) =>
      requiredScope === 'write' ? g.scope === 'config_write' : true,
    );

    if (!grant) {
      throw new ForbiddenError(
        requiredScope === 'write'
          ? 'Customer configuration updates require an active explicit customer config_write support authorization grant.'
          : 'Support inspection requires an active explicit customer support authorization grant.',
      );
    }
    return grant;
  }

  async getCustomerSupportConfig(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    organizationId: string,
  ): Promise<PlatformCustomerConfigViewDto> {
    const client = this.getClient(supabase);
    const grant = await this.requireActiveSupportGrant(client, organizationId, 'read');

    const [{ data: org }, { data: settings }] = await Promise.all([
      client.from('organizations').select('id, name').eq('id', organizationId).maybeSingle(),
      client
        .from('organization_settings')
        .select('timezone, date_format, time_format, week_start_day, retention_days, features')
        .eq('organization_id', organizationId)
        .maybeSingle(),
    ]);

    if (!org || !settings) {
      throw new NotFoundError('Organization', organizationId);
    }

    await client
      .from('platform_support_access_grants')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', grant.id);

    await this.logPlatformAction(client, {
      actor: authContext.user,
      action: 'platform.support_access_inspected',
      targetOrganizationId: organizationId,
      targetEntityType: 'platform_support_access_grant',
      targetEntityId: grant.id,
      summary: `Inspected non-PII configuration for '${org.name}' under explicit support grant`,
    });

    const weekDay =
      settings.week_start_day === 0 ||
      settings.week_start_day === 1 ||
      settings.week_start_day === 6
        ? settings.week_start_day
        : 1;

    return {
      organizationId: org.id,
      organizationName: org.name,
      grantId: grant.id,
      grantScope: grant.scope as SupportAccessScope,
      grantExpiresAt: new Date(grant.expires_at),
      timezone: settings.timezone,
      dateFormat: settings.date_format,
      timeFormat: settings.time_format === '12h' ? '12h' : '24h',
      weekStartDay: weekDay,
      retentionDays: settings.retention_days,
      features: normalizeOrganizationModules(settings.features),
    };
  }

  async updateCustomerConfigWithGrant(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    organizationId: string,
    input: UpdateCustomerConfigInput,
  ): Promise<PlatformCustomerConfigViewDto> {
    const client = this.getClient(supabase);
    const grant = await this.requireActiveSupportGrant(client, organizationId, 'write');

    const { data: current } = await client
      .from('organization_settings')
      .select('features')
      .eq('organization_id', organizationId)
      .single();

    const updates: TablesUpdate<'organization_settings'> = {};
    if (input.timezone !== undefined) updates.timezone = input.timezone;
    if (input.dateFormat !== undefined) updates.date_format = input.dateFormat;
    if (input.timeFormat !== undefined) updates.time_format = input.timeFormat;
    if (input.weekStartDay !== undefined) updates.week_start_day = input.weekStartDay;
    if (input.retentionDays !== undefined) updates.retention_days = input.retentionDays;
    if (input.features !== undefined) {
      const merged = {
        ...((current?.features as Record<string, unknown>) ?? {}),
        ...input.features,
      };
      updates.features = merged as Json;
    }

    if (Object.keys(updates).length > 0) {
      const { error } = await client
        .from('organization_settings')
        .update(updates)
        .eq('organization_id', organizationId);
      if (error) throw new ValidationError(error.message);
    }

    await this.logPlatformAction(client, {
      actor: authContext.user,
      action: 'platform.customer_config_updated',
      targetOrganizationId: organizationId,
      targetEntityType: 'organization_settings',
      targetEntityId: organizationId,
      summary: `Updated customer settings for org ${organizationId} under explicit support grant ${grant.id}`,
      metadata: { fields: Object.keys(updates), grantId: grant.id },
    });

    return this.getCustomerSupportConfig(supabase, authContext, organizationId);
  }
}
