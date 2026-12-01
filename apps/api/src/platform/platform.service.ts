import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Json, Tables, TablesUpdate, TypedSupabaseClient } from '@timeos/database';
import {
  DuplicateError,
  ForbiddenError,
  NotFoundError,
  PLATFORM_PRIVACY_HEALTH_NOTICE,
  ValidationError,
  computeSubscriptionWindow,
  evaluateSubscriptionStatus,
  normalizeOrganizationModules,
  type AuthContext,
  type OrganizationLifecycleStatus,
  type OrganizationLogoUpdateResultDto,
  type OrganizationUsageSnapshotRecord,
  type PlanBillingModel,
  type PlatformAuditLogRecord,
  type PlatformClientDocumentRecord,
  type PlatformClientDocumentType,
  type PlatformCustomerConfigViewDto,
  type PlatformRegisterClientResultDto,
  type PlatformSystemHealthDto,
  type PlatformTenantSummaryDto,
  type PlatformUserDirectoryItemDto,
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
  PlatformRegisterClientInput,
  SuspendOrganizationInput,
  UpdateCustomerConfigInput,
  UpdateSubscriptionPlanInput,
  UpdateTenantSubscriptionInput,
  UploadClientDocumentInput,
  UploadOrganizationLogoInput,
} from '@timeos/validation';
import {
  clearOrganizationLogo,
  upsertOrganizationLogo,
} from '../common/storage/organization-logo.helper';
import {
  downloadPdfFromStorageBucket,
  removePdfFromStorageBucket,
  uploadPdfToStorageBucket,
} from '../common/storage/pdf-storage.helper';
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
    const [orgsRes, subsRes, plansRes, grantsRes, empRes, devRes, brRes, memRes, docsRes] = await Promise.all([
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
      client
        .from('platform_client_documents')
        .select('id, organization_id, document_type, file_name, mime_type, file_size_bytes, uploaded_at'),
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

    const docsByOrg = new Map<string, PlatformClientDocumentRecord[]>();
    for (const d of docsRes.data ?? []) {
      const list = docsByOrg.get(d.organization_id) ?? [];
      list.push({
        id: d.id,
        organizationId: d.organization_id,
        documentType: d.document_type as PlatformClientDocumentType,
        fileName: d.file_name,
        mimeType: 'application/pdf',
        fileSizeBytes: d.file_size_bytes,
        uploadedAt: new Date(d.uploaded_at),
      });
      docsByOrg.set(d.organization_id, list);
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

    const summaries: PlatformTenantSummaryDto[] = [];
    for (const org of orgsRes.data ?? []) {
      const sub = subByOrg.get(org.id);
      const plan = sub ? planMap.get(sub.plan_id) : undefined;

      let effectiveStatus = org.status as OrganizationLifecycleStatus;
      let effectiveIsActive = org.is_active;
      let effectiveSubStatus = (sub?.status ?? 'trial') as TenantSubscriptionStatus;
      let effectiveSuspendedAt = org.suspended_at ? new Date(org.suspended_at) : null;
      let effectiveSuspensionReason = org.suspension_reason ?? sub?.suspension_reason ?? null;

      if (sub) {
        const verdict = evaluateSubscriptionStatus({
          organizationStatus: org.status,
          organizationIsActive: org.is_active,
          subscriptionStatus: sub.status,
          trialEndsAt: sub.trial_ends_at,
          endsAt: sub.ends_at,
        });
        if (
          !verdict.isOperational &&
          verdict.errorCode === 'SUBSCRIPTION_EXPIRED' &&
          sub.auto_suspend_on_expiry !== false
        ) {
          await this.enforcement.suspendExpiredTenantIfNeeded(client, {
            organizationId: org.id,
            orgStatus: org.status,
            orgIsActive: org.is_active,
            subStatus: sub.status,
            trialEndsAt: sub.trial_ends_at,
            endsAt: sub.ends_at,
            reason: verdict.reason ?? 'Subscription period expired',
          });
          effectiveStatus = 'suspended';
          effectiveIsActive = false;
          effectiveSubStatus = 'expired';
          effectiveSuspendedAt = effectiveSuspendedAt ?? new Date();
          effectiveSuspensionReason = verdict.reason ?? 'Subscription period expired';
        }
      }

      const startsAt = sub?.starts_at ? new Date(sub.starts_at) : null;
      const endsAt = sub?.ends_at ? new Date(sub.ends_at) : null;
      const trialEndsAt = sub?.trial_ends_at ? new Date(sub.trial_ends_at) : null;
      const windowEnd = endsAt ?? trialEndsAt;
      const durationDays =
        startsAt && windowEnd && windowEnd.getTime() > startsAt.getTime()
          ? Math.max(1, Math.round((windowEnd.getTime() - startsAt.getTime()) / 86_400_000))
          : null;

      summaries.push({
        id: org.id,
        name: org.name,
        slug: org.slug,
        logoUrl: org.logo_url ?? null,
        logoUpdatedAt: org.logo_updated_at ? new Date(org.logo_updated_at) : null,
        status: effectiveStatus,
        isActive: effectiveIsActive,
        contactEmail: org.contact_email,
        countryCode: org.country_code,
        planCode: plan?.code ?? 'trial',
        planName: plan?.name ?? 'Trial',
        subscriptionStatus: effectiveSubStatus,
        startsAt,
        trialEndsAt,
        endsAt,
        durationDays,
        autoSuspendOnExpiry: sub?.auto_suspend_on_expiry ?? true,
        documents: docsByOrg.get(org.id) ?? [],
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
        suspendedAt: effectiveSuspendedAt,
        suspensionReason: effectiveSuspensionReason,
        createdAt: new Date(org.created_at),
      });
    }

    return summaries;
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
    const [{ data: org }, { data: sub }] = await Promise.all([
      client.from('organizations').select('id, name').eq('id', organizationId).maybeSingle(),
      client
        .from('organization_subscriptions')
        .select('status, trial_ends_at, ends_at')
        .eq('organization_id', organizationId)
        .maybeSingle(),
    ]);
    if (!org) throw new NotFoundError('Organization', organizationId);

    const nowMs = Date.now();
    if (sub?.ends_at && new Date(sub.ends_at).getTime() <= nowMs) {
      throw new ValidationError(
        'Subscription time period has ended. Extend the subscription end date or duration via Manage Subscription before reactivating.',
      );
    }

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
    const [{ data: org }, { data: plan }, { data: existingSub }] = await Promise.all([
      client
        .from('organizations')
        .select('id, name, status, approved_at')
        .eq('id', organizationId)
        .maybeSingle(),
      client
        .from('subscription_plans')
        .select('id, code, name, trial_days')
        .eq('code', input.planCode)
        .maybeSingle(),
      client
        .from('organization_subscriptions')
        .select('id, starts_at, ends_at, trial_ends_at, auto_suspend_on_expiry')
        .eq('organization_id', organizationId)
        .maybeSingle(),
    ]);

    if (!org) throw new NotFoundError('Organization', organizationId);
    if (!plan) throw new NotFoundError('SubscriptionPlan', input.planCode);

    const windowStart =
      input.startsAt
        ? new Date(input.startsAt)
        : input.durationDays && !input.endsAt
          ? new Date()
          : existingSub?.starts_at
            ? new Date(existingSub.starts_at)
            : new Date();

    const win = computeSubscriptionWindow({
      status: input.status,
      startsAt: windowStart,
      endsAt: input.endsAt !== undefined ? input.endsAt : input.durationDays ? null : existingSub?.ends_at,
      trialEndsAt:
        input.trialEndsAt !== undefined
          ? input.trialEndsAt
          : input.durationDays
            ? null
            : existingSub?.trial_ends_at,
      durationDays: input.durationDays,
      defaultTrialDays: plan.trial_days,
    });

    const resolvedAutoSuspend =
      input.autoSuspendOnExpiry ?? existingSub?.auto_suspend_on_expiry ?? true;
    const nowIso = new Date().toISOString();

    const { error } = await client
      .from('organization_subscriptions')
      .update({
        plan_id: plan.id,
        status: input.status,
        starts_at: win.startsAt.toISOString(),
        trial_ends_at: win.trialEndsAt ? win.trialEndsAt.toISOString() : null,
        ends_at: win.endsAt ? win.endsAt.toISOString() : null,
        auto_suspend_on_expiry: resolvedAutoSuspend,
        max_employees_override: input.maxEmployeesOverride ?? null,
        max_devices_override: input.maxDevicesOverride ?? null,
        max_branches_override: input.maxBranchesOverride ?? null,
        suspension_reason: input.suspensionReason ?? null,
        notes: input.notes ?? null,
        updated_by: authContext.user.id,
      })
      .eq('organization_id', organizationId);

    if (error) throw new ValidationError(error.message);

    if (input.status === 'suspended' || input.status === 'cancelled' || input.status === 'expired') {
      await client
        .from('organizations')
        .update({
          status: 'suspended',
          is_active: false,
          suspended_at: nowIso,
          suspended_by: authContext.user.id,
          suspension_reason: input.suspensionReason ?? `Subscription ${input.status}`,
        })
        .eq('id', organizationId);
    } else if (input.status === 'active' || input.status === 'trial') {
      const verdict = evaluateSubscriptionStatus({
        organizationStatus: 'active',
        organizationIsActive: true,
        subscriptionStatus: input.status,
        trialEndsAt: win.trialEndsAt,
        endsAt: win.endsAt,
      });

      if (verdict.isOperational) {
        await client
          .from('organizations')
          .update({
            status: 'active',
            is_active: true,
            approved_at: org.approved_at ?? nowIso,
            approved_by: authContext.user.id,
            suspended_at: null,
            suspended_by: null,
            suspension_reason: null,
          })
          .eq('id', organizationId);
      } else if (verdict.errorCode === 'SUBSCRIPTION_EXPIRED' && resolvedAutoSuspend) {
        await this.enforcement.suspendExpiredTenantIfNeeded(client, {
          organizationId,
          orgStatus: org.status,
          orgIsActive: true,
          subStatus: input.status,
          trialEndsAt: win.trialEndsAt ? win.trialEndsAt.toISOString() : null,
          endsAt: win.endsAt ? win.endsAt.toISOString() : null,
          reason: verdict.reason,
        });
      }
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
        startsAt: win.startsAt.toISOString(),
        endsAt: win.endsAt ? win.endsAt.toISOString() : null,
        durationDays: win.durationDays,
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
      client
        .from('organization_subscriptions')
        .select('organization_id, status, trial_ends_at, ends_at, auto_suspend_on_expiry'),
      client.from('employees').select('id', { count: 'exact', head: true }).neq('status', 'terminated'),
      client.from('devices').select('id, connection_status, is_active'),
      client.from('platform_support_access_grants').select('id, status, expires_at, revoked_at').eq('status', 'active'),
    ]);

    const nowMs = Date.now();
    const sevenDaysMs = nowMs + 7 * 86_400_000;
    const orgs = (orgsRes.data ?? []).map((o) => ({ ...o }));
    const subs = (subsRes.data ?? []) as Array<
      Tables<'organization_subscriptions'>
    >;
    const subByOrgId = new Map(subs.map((s) => [s.organization_id, s]));

    for (const org of orgs) {
      const sub = subByOrgId.get(org.id);
      if (!sub) continue;
      const verdict = evaluateSubscriptionStatus({
        organizationStatus: org.status,
        organizationIsActive: org.is_active,
        subscriptionStatus: sub.status,
        trialEndsAt: sub.trial_ends_at,
        endsAt: sub.ends_at,
      });
      if (
        !verdict.isOperational &&
        verdict.errorCode === 'SUBSCRIPTION_EXPIRED' &&
        sub.auto_suspend_on_expiry !== false
      ) {
        await this.enforcement.suspendExpiredTenantIfNeeded(client, {
          organizationId: org.id,
          orgStatus: org.status,
          orgIsActive: org.is_active,
          subStatus: sub.status,
          trialEndsAt: sub.trial_ends_at,
          endsAt: sub.ends_at,
          reason: verdict.reason,
        });
        org.status = 'suspended';
        org.is_active = false;
        sub.status = 'expired';
      }
    }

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

  private async resolveOrCreateClientAdminUser(
    client: TypedSupabaseClient,
    params: {
      adminEmail: string;
      adminFullName?: string;
      adminInitialPassword?: string;
      timezone: string;
    },
  ): Promise<{ userId: string; passwordResetSent: boolean }> {
    const cleanEmail = params.adminEmail.trim().toLowerCase();
    const { data: existingPublicUser } = await client
      .from('users')
      .select('id')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (existingPublicUser?.id) {
      return { userId: existingPublicUser.id, passwordResetSent: false };
    }

    const adminAuth = client.auth?.admin;
    if (!adminAuth || typeof adminAuth.createUser !== 'function') {
      throw new ValidationError(
        'Server admin credentials (SUPABASE_SERVICE_ROLE_KEY) are required to create new client administrator accounts.',
      );
    }

    const passwordToSet =
      params.adminInitialPassword && params.adminInitialPassword.length >= 8
        ? params.adminInitialPassword
        : `${randomBytes(18).toString('base64url')}A1!`;

    let resolvedUserId: string | null = null;
    const { data: createdAuth, error: createErr } = await adminAuth.createUser({
      email: cleanEmail,
      password: passwordToSet,
      email_confirm: true,
      user_metadata: params.adminFullName ? { full_name: params.adminFullName } : undefined,
    });

    if (createErr) {
      // Fallback: check Auth user directory in case auth user exists without public.users row
      if (typeof adminAuth.listUsers === 'function') {
        const { data: listData } = await adminAuth.listUsers({ page: 1, perPage: 200 });
        const matched = (listData?.users ?? []).find(
          (u) => (u.email ?? '').toLowerCase() === cleanEmail,
        );
        if (matched?.id) {
          resolvedUserId = matched.id;
        }
      }
      if (!resolvedUserId) {
        throw new ValidationError(`Could not create client admin user: ${createErr.message}`);
      }
    } else if (createdAuth.user?.id) {
      resolvedUserId = createdAuth.user.id;
    }

    if (!resolvedUserId) {
      throw new ValidationError('Failed to resolve newly created user identifier');
    }

    await client
      .from('users')
      .upsert(
        {
          id: resolvedUserId,
          email: cleanEmail,
          is_platform_admin: false,
          is_active: true,
        },
        { onConflict: 'id' },
      );

    await client
      .from('user_profiles')
      .upsert(
        {
          id: resolvedUserId,
          display_name: params.adminFullName ?? cleanEmail.split('@')[0] ?? 'Client Admin',
          preferred_timezone: params.timezone,
        },
        { onConflict: 'id' },
      );

    let passwordResetSent = false;
    if (!params.adminInitialPassword && typeof client.auth?.resetPasswordForEmail === 'function') {
      try {
        await client.auth.resetPasswordForEmail(cleanEmail);
        passwordResetSent = true;
      } catch {
        passwordResetSent = false;
      }
    }

    return { userId: resolvedUserId, passwordResetSent };
  }

  async registerClient(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: PlatformRegisterClientInput,
  ): Promise<PlatformRegisterClientResultDto> {
    const client = this.getClient(supabase);
    const cleanSlug = input.slug.trim().toLowerCase();
    const cleanAdminEmail = input.adminEmail.trim().toLowerCase();

    const [{ data: existingOrg }, { data: plan }, { data: companyAdminRole }] = await Promise.all([
      client.from('organizations').select('id').eq('slug', cleanSlug).maybeSingle(),
      client
        .from('subscription_plans')
        .select('id, code, trial_days')
        .eq('code', input.planCode)
        .maybeSingle(),
      client
        .from('roles')
        .select('id')
        .eq('code', 'company_admin')
        .is('organization_id', null)
        .maybeSingle(),
    ]);

    if (existingOrg) {
      throw new DuplicateError('Organization', 'slug');
    }
    if (!plan) {
      throw new NotFoundError('SubscriptionPlan', input.planCode);
    }
    if (!companyAdminRole) {
      throw new NotFoundError('Role', 'company_admin');
    }

    const win = computeSubscriptionWindow({
      status: input.subscriptionStatus,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      durationDays: input.durationDays,
      defaultTrialDays: plan.trial_days,
    });

    const { userId: adminUserId, passwordResetSent } = await this.resolveOrCreateClientAdminUser(
      client,
      {
        adminEmail: cleanAdminEmail,
        adminFullName: input.adminFullName,
        adminInitialPassword: input.adminInitialPassword,
        timezone: input.timezone,
      },
    );

    const nowIso = new Date().toISOString();
    const { data: org, error: orgErr } = await client
      .from('organizations')
      .insert({
        name: input.name.trim(),
        slug: cleanSlug,
        status: 'active',
        is_active: true,
        contact_email: input.contactEmail ?? cleanAdminEmail,
        country_code: input.countryCode ?? null,
        approved_at: nowIso,
        approved_by: authContext.user.id,
        created_by: authContext.user.id,
      })
      .select('id, name, slug')
      .single();

    if (orgErr || !org) {
      throw new ValidationError(orgErr?.message ?? 'Failed to create client organization');
    }

    const [settingsRes, subRes, branchRes, memRes] = await Promise.all([
      client.from('organization_settings').insert({
        organization_id: org.id,
        timezone: input.timezone,
      }),
      client.from('organization_subscriptions').insert({
        organization_id: org.id,
        plan_id: plan.id,
        status: input.subscriptionStatus,
        starts_at: win.startsAt.toISOString(),
        trial_ends_at: win.trialEndsAt ? win.trialEndsAt.toISOString() : null,
        ends_at: win.endsAt ? win.endsAt.toISOString() : null,
        auto_suspend_on_expiry: input.autoSuspendOnExpiry,
        max_employees_override: input.maxEmployeesOverride ?? null,
        max_devices_override: input.maxDevicesOverride ?? null,
        max_branches_override: input.maxBranchesOverride ?? null,
        notes: input.notes ?? null,
        updated_by: authContext.user.id,
      }),
      client.from('branches').insert({
        organization_id: org.id,
        name: 'Headquarters',
        code: 'HQ',
        timezone: input.timezone,
        is_headquarters: true,
        is_active: true,
      }),
      client.from('user_organization_memberships').insert({
        organization_id: org.id,
        user_id: adminUserId,
        role_id: companyAdminRole.id,
        branch_scope_mode: 'all',
        status: 'active',
        is_active: true,
        joined_at: nowIso,
      }),
    ]);

    const firstFailure = [settingsRes.error, subRes.error, branchRes.error, memRes.error].find(Boolean);
    if (firstFailure) {
      throw new ValidationError(firstFailure.message);
    }

    await client
      .from('user_profiles')
      .update({ default_organization_id: org.id })
      .eq('id', adminUserId)
      .is('default_organization_id', null);

    await this.logPlatformAction(client, {
      actor: authContext.user,
      action: 'platform.client_registered',
      targetOrganizationId: org.id,
      targetEntityType: 'organization',
      targetEntityId: org.id,
      summary: `Registered client '${org.name}' (${org.slug}) on plan '${plan.code}'`,
      metadata: {
        planCode: plan.code,
        subscriptionStatus: input.subscriptionStatus,
        startsAt: win.startsAt.toISOString(),
        endsAt: win.endsAt ? win.endsAt.toISOString() : null,
        durationDays: win.durationDays,
        adminUserId,
        adminEmail: cleanAdminEmail,
      },
    });

    return {
      organizationId: org.id,
      slug: org.slug,
      name: org.name,
      adminUserId,
      adminEmail: cleanAdminEmail,
      planCode: plan.code,
      subscriptionStatus: input.subscriptionStatus,
      startsAt: win.startsAt,
      endsAt: win.endsAt,
      trialEndsAt: win.trialEndsAt,
      passwordResetSent,
    };
  }

  async uploadClientDocument(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    organizationId: string,
    input: UploadClientDocumentInput,
  ): Promise<PlatformClientDocumentRecord> {
    const client = this.getClient(supabase);
    const [{ data: org }, { data: existingDoc }] = await Promise.all([
      client.from('organizations').select('id, name').eq('id', organizationId).maybeSingle(),
      client
        .from('platform_client_documents')
        .select('id, storage_bucket, storage_path')
        .eq('organization_id', organizationId)
        .eq('document_type', input.documentType)
        .maybeSingle(),
    ]);

    if (!org) throw new NotFoundError('Organization', organizationId);

    const uploaded = await uploadPdfToStorageBucket(client, {
      bucket: 'platform-client-documents',
      pathPrefix: `${organizationId}/${input.documentType}`,
      fileName: input.fileName,
      contentBase64: input.contentBase64,
      previousBucket: existingDoc?.storage_bucket,
      previousPath: existingDoc?.storage_path,
    });

    const nowIso = new Date().toISOString();
    const payload = {
      organization_id: organizationId,
      document_type: input.documentType,
      file_name: uploaded.safeFileName,
      mime_type: 'application/pdf',
      file_size_bytes: uploaded.sizeBytes,
      storage_bucket: uploaded.bucket,
      storage_path: uploaded.path,
      uploaded_by: authContext.user.id,
      uploaded_at: nowIso,
    };

    const { data: savedDoc, error: saveErr } = existingDoc
      ? await client
          .from('platform_client_documents')
          .update(payload)
          .eq('id', existingDoc.id)
          .select('*')
          .single()
      : await client.from('platform_client_documents').insert(payload).select('*').single();

    if (saveErr || !savedDoc) {
      await removePdfFromStorageBucket(client, uploaded.bucket, uploaded.path);
      throw new ValidationError(saveErr?.message ?? 'Failed to record client compliance document');
    }

    await this.logPlatformAction(client, {
      actor: authContext.user,
      action: 'platform.client_document_uploaded',
      targetOrganizationId: organizationId,
      targetEntityType: 'platform_client_document',
      targetEntityId: savedDoc.id,
      summary: `Uploaded ${input.documentType.toUpperCase()} PDF '${uploaded.safeFileName}' for '${org.name}'`,
      metadata: {
        documentType: input.documentType,
        fileName: uploaded.safeFileName,
        fileSizeBytes: uploaded.sizeBytes,
      },
    });

    return {
      id: savedDoc.id,
      organizationId: savedDoc.organization_id,
      documentType: savedDoc.document_type as PlatformClientDocumentType,
      fileName: savedDoc.file_name,
      mimeType: 'application/pdf',
      fileSizeBytes: savedDoc.file_size_bytes,
      uploadedAt: new Date(savedDoc.uploaded_at),
    };
  }

  async downloadClientDocument(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    organizationId: string,
    documentId: string,
  ): Promise<{ buffer: Buffer; fileName: string; mimeType: 'application/pdf' }> {
    const client = this.getClient(supabase);
    const { data: doc, error } = await client
      .from('platform_client_documents')
      .select('*')
      .eq('id', documentId)
      .eq('organization_id', organizationId)
      .maybeSingle();

    if (error) throw new ValidationError(error.message);
    if (!doc) throw new NotFoundError('PlatformClientDocument', documentId);

    const buffer = await downloadPdfFromStorageBucket(client, {
      bucket: doc.storage_bucket,
      path: doc.storage_path,
      resourceName: 'PlatformClientDocumentFile',
      resourceId: documentId,
    });

    await this.logPlatformAction(client, {
      actor: authContext.user,
      action: 'platform.client_document_viewed',
      targetOrganizationId: organizationId,
      targetEntityType: 'platform_client_document',
      targetEntityId: doc.id,
      summary: `Viewed/downloaded ${doc.document_type.toUpperCase()} PDF '${doc.file_name}'`,
      metadata: { documentType: doc.document_type, fileName: doc.file_name },
    });

    return {
      buffer,
      fileName: doc.file_name,
      mimeType: 'application/pdf',
    };
  }

  async uploadClientLogo(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    organizationId: string,
    input: UploadOrganizationLogoInput,
  ): Promise<OrganizationLogoUpdateResultDto> {
    const client = this.getClient(supabase);
    const result = await upsertOrganizationLogo(client, organizationId, input);

    await this.logPlatformAction(client, {
      actor: authContext.user,
      action: 'platform.client_logo_updated',
      targetOrganizationId: organizationId,
      targetEntityType: 'organization',
      targetEntityId: organizationId,
      summary: `Updated company logo for '${result.name}' (${input.fileName})`,
      metadata: {
        fileName: input.fileName,
        mimeType: result.logoMimeType,
        logoUrl: result.logoUrl,
      },
    });

    return result;
  }

  async deleteClientLogo(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    organizationId: string,
  ): Promise<OrganizationLogoUpdateResultDto> {
    const client = this.getClient(supabase);
    const result = await clearOrganizationLogo(client, organizationId);

    await this.logPlatformAction(client, {
      actor: authContext.user,
      action: 'platform.client_logo_removed',
      targetOrganizationId: organizationId,
      targetEntityType: 'organization',
      targetEntityId: organizationId,
      summary: `Removed company logo for '${result.name}'`,
      metadata: {},
    });

    return result;
  }

  async listUsers(supabase: TypedSupabaseClient): Promise<PlatformUserDirectoryItemDto[]> {
    const client = this.getClient(supabase);
    const [usersRes, profilesRes, membershipsRes] = await Promise.all([
      client
        .from('users')
        .select('id, email, is_platform_admin, is_active, created_at')
        .order('created_at', { ascending: false })
        .limit(300),
      client.from('user_profiles').select('id, display_name, first_name, last_name'),
      client
        .from('user_organization_memberships')
        .select(
          'user_id, status, organizations(id, name, slug), roles(code, name)',
        )
        .limit(500),
    ]);

    if (usersRes.error) throw new ValidationError(usersRes.error.message);

    const lastSignInById = new Map<string, Date | null>();
    if (client.auth?.admin && typeof client.auth.admin.listUsers === 'function') {
      try {
        const { data: authUsersData } = await client.auth.admin.listUsers({
          page: 1,
          perPage: 300,
        });
        for (const authUser of authUsersData?.users ?? []) {
          lastSignInById.set(
            authUser.id,
            authUser.last_sign_in_at ? new Date(authUser.last_sign_in_at) : null,
          );
        }
      } catch {
        // Non-fatal if auth.admin directory is unavailable
      }
    }

    const profileMap = new Map(
      (profilesRes.data ?? []).map((p) => {
        const full = [p.first_name, p.last_name].filter(Boolean).join(' ').trim();
        return [p.id, p.display_name || full || null];
      }),
    );

    const membershipsByUser = new Map<string, PlatformUserDirectoryItemDto['memberships']>();
    for (const row of membershipsRes.data ?? []) {
      const m = row as unknown as {
        user_id: string;
        status: string;
        organizations: { id: string; name: string; slug: string } | null;
        roles: { code: string; name: string } | null;
      };
      if (!m.organizations) continue;
      const list = membershipsByUser.get(m.user_id) ?? [];
      list.push({
        organizationId: m.organizations.id,
        organizationName: m.organizations.name,
        organizationSlug: m.organizations.slug,
        roleCode: m.roles?.code ?? 'employee',
        roleName: m.roles?.name ?? 'Employee',
        status: m.status,
      });
      membershipsByUser.set(m.user_id, list);
    }

    return (usersRes.data ?? []).map((u) => ({
      id: u.id,
      email: u.email,
      fullName: profileMap.get(u.id) ?? null,
      isPlatformAdmin: u.is_platform_admin,
      isActive: u.is_active,
      createdAt: new Date(u.created_at),
      lastSignInAt: lastSignInById.get(u.id) ?? null,
      memberships: membershipsByUser.get(u.id) ?? [],
    }));
  }

  async triggerUserPasswordReset(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    userId: string,
  ): Promise<{ userId: string; email: string; sent: boolean }> {
    const client = this.getClient(supabase);
    const { data: user, error } = await client
      .from('users')
      .select('id, email')
      .eq('id', userId)
      .maybeSingle();

    if (error) throw new ValidationError(error.message);
    if (!user) throw new NotFoundError('User', userId);

    if (!client.auth || typeof client.auth.resetPasswordForEmail !== 'function') {
      throw new ValidationError('Auth password reset service is unavailable in this environment');
    }

    const { error: resetErr } = await client.auth.resetPasswordForEmail(user.email);
    if (resetErr) {
      throw new ValidationError(`Could not dispatch password reset email: ${resetErr.message}`);
    }

    await this.logPlatformAction(client, {
      actor: authContext.user,
      action: 'platform.user_password_reset_requested',
      targetEntityType: 'user',
      targetEntityId: user.id,
      summary: `Triggered password reset email for '${user.email}'`,
      metadata: { userId: user.id, email: user.email },
    });

    return { userId: user.id, email: user.email, sent: true };
  }
}
