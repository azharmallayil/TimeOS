import { Injectable, Optional } from '@nestjs/common';
import type { Tables, TablesUpdate, TypedSupabaseClient } from '@timeos/database';
import {
  AppError,
  DuplicateError,
  ForbiddenError,
  NotFoundError,
  OrganizationIsolationError,
  OrganizationPlan,
  ValidationError,
  normalizeOrganizationModules,
  type AuthContext,
  type Branch,
  type CostCenter,
  type Department,
  type Location,
  type OrganizationFeatures,
  type OrganizationLogoUpdateResultDto,
  type PlanBillingModel,
  type SubscriptionPlanRecord,
  type SupportAccessGrantRecord,
  type SupportAccessScope,
  type SupportGrantStatus,
  type TenantSubscriptionOverviewDto,
} from '@timeos/shared';
import type {
  CreateBranchInput,
  CreateCostCenterInput,
  CreateDepartmentInput,
  CreateLocationInput,
  CreateOrganizationInput,
  CreateSupportGrantInput,
  RegisterOrganizationPendingInput,
  UpdateOrganizationSettingsInput,
  UploadOrganizationLogoInput,
} from '@timeos/validation';
import { AuditService } from '../audit/audit.service';
import {
  clearOrganizationLogo,
  upsertOrganizationLogo,
} from '../common/storage/organization-logo.helper';
import { SubscriptionEnforcementService } from '../platform/subscription-enforcement.service';
import { SupabaseService } from '../supabase/supabase.service';

export interface OrganizationSummaryDto {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  logoUpdatedAt: Date | null;
  status: string;
  isActive: boolean;
  plan: OrganizationPlan | string;
  settings: {
    timezone: string;
    dateFormat: string;
    timeFormat: '12h' | '24h';
    weekStartDay: 0 | 1 | 6;
    retentionDays: number;
    maxEmployees: number;
    maxDevices: number;
    maxBranches: number;
    features: OrganizationFeatures;
  };
  createdAt: Date;
  updatedAt: Date;
}

const DEFAULT_FEATURES: OrganizationFeatures = {
  biometricAttendance: true,
  mobileAttendance: false,
  geofencing: false,
  leaveManagement: true,
  shiftManagement: true,
  overtimeRules: true,
  reporting: true,
  apiAccess: false,
};

function parseFeatures(raw: unknown): OrganizationFeatures {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_FEATURES };
  }
  const obj = raw as Record<string, unknown>;
  return {
    biometricAttendance:
      typeof obj.biometricAttendance === 'boolean'
        ? obj.biometricAttendance
        : DEFAULT_FEATURES.biometricAttendance,
    mobileAttendance:
      typeof obj.mobileAttendance === 'boolean'
        ? obj.mobileAttendance
        : DEFAULT_FEATURES.mobileAttendance,
    geofencing:
      typeof obj.geofencing === 'boolean' ? obj.geofencing : DEFAULT_FEATURES.geofencing,
    leaveManagement:
      typeof obj.leaveManagement === 'boolean'
        ? obj.leaveManagement
        : DEFAULT_FEATURES.leaveManagement,
    shiftManagement:
      typeof obj.shiftManagement === 'boolean'
        ? obj.shiftManagement
        : DEFAULT_FEATURES.shiftManagement,
    overtimeRules:
      typeof obj.overtimeRules === 'boolean'
        ? obj.overtimeRules
        : DEFAULT_FEATURES.overtimeRules,
    reporting: typeof obj.reporting === 'boolean' ? obj.reporting : DEFAULT_FEATURES.reporting,
    apiAccess: typeof obj.apiAccess === 'boolean' ? obj.apiAccess : DEFAULT_FEATURES.apiAccess,
  };
}

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly auditService: AuditService,
    @Optional() private readonly subscriptionEnforcement?: SubscriptionEnforcementService,
    @Optional() private readonly supabaseService?: SupabaseService,
  ) {}

  private getStorageClient(fallback: TypedSupabaseClient): TypedSupabaseClient {
    return this.supabaseService?.hasAdminClient() ? this.supabaseService.getAdminClient() : fallback;
  }

  async createOrganization(
    supabase: TypedSupabaseClient,
    input: CreateOrganizationInput,
  ): Promise<{
    organizationId: string;
    slug: string;
    defaultBranchId: string;
    membershipId: string;
  }> {
    const { data, error } = await supabase.rpc('create_organization_with_owner', {
      p_name: input.name,
      p_slug: input.slug,
      p_timezone: input.timezone,
    });

    if (error) {
      if (error.code === '23505' || error.message.toLowerCase().includes('duplicate')) {
        throw new DuplicateError('Organization', 'slug');
      }
      throw new ValidationError(error.message);
    }

    const payload = (data ?? {}) as Record<string, unknown>;
    return {
      organizationId: String(payload.organization_id),
      slug: String(payload.slug),
      defaultBranchId: String(payload.default_branch_id),
      membershipId: String(payload.membership_id),
    };
  }

  async switchOrganization(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    organizationId: string,
  ): Promise<{ activeOrganizationId: string }> {
    const hasMembership = authContext.memberships.some(
      (m) => m.organizationId === organizationId && m.isActive,
    );
    if (!hasMembership) {
      throw new OrganizationIsolationError();
    }

    const { data, error } = await supabase.rpc('switch_active_organization', {
      p_organization_id: organizationId,
    });

    if (error) {
      throw new ForbiddenError(error.message);
    }

    const payload = (data ?? {}) as Record<string, unknown>;
    return {
      activeOrganizationId: String(payload.active_organization_id ?? organizationId),
    };
  }

  async getCurrentOrganization(
    supabase: TypedSupabaseClient,
    organizationId: string,
  ): Promise<OrganizationSummaryDto> {
    const [orgRes, settingsRes, subRes] = await Promise.all([
      supabase
        .from('organizations')
        .select('id, name, slug, status, is_active, logo_url, logo_updated_at, created_at, updated_at')
        .eq('id', organizationId)
        .maybeSingle(),
      supabase
        .from('organization_settings')
        .select('timezone, date_format, time_format, week_start_day, retention_days, features')
        .eq('organization_id', organizationId)
        .maybeSingle(),
      supabase
        .from('organization_subscriptions')
        .select(
          'status, max_employees_override, max_branches_override, max_devices_override, subscription_plans(code, max_employees, max_branches, max_devices)',
        )
        .eq('organization_id', organizationId)
        .maybeSingle(),
    ]);

    if (orgRes.error) {
      throw new AppError(orgRes.error.message, 'ORGANIZATION_QUERY_ERROR', 500);
    }
    if (!orgRes.data) {
      throw new NotFoundError('Organization', organizationId);
    }

    const settings = settingsRes.data;
    const sub = subRes.data as unknown as {
      status: string;
      max_employees_override: number | null;
      max_branches_override: number | null;
      max_devices_override: number | null;
      subscription_plans: {
        code: string;
        max_employees: number;
        max_branches: number;
        max_devices: number;
      } | null;
    } | null;

    const plan = sub?.subscription_plans;
    const weekStartDay =
      settings?.week_start_day === 0 ||
      settings?.week_start_day === 1 ||
      settings?.week_start_day === 6
        ? settings.week_start_day
        : 1;

    return {
      id: orgRes.data.id,
      name: orgRes.data.name,
      slug: orgRes.data.slug,
      logoUrl: orgRes.data.logo_url ?? null,
      logoUpdatedAt: orgRes.data.logo_updated_at ? new Date(orgRes.data.logo_updated_at) : null,
      status: orgRes.data.status,
      isActive: orgRes.data.is_active,
      plan: plan?.code ?? OrganizationPlan.TRIAL,
      settings: {
        timezone: settings?.timezone ?? 'UTC',
        dateFormat: settings?.date_format ?? 'YYYY-MM-DD',
        timeFormat: settings?.time_format === '12h' ? '12h' : '24h',
        weekStartDay,
        retentionDays: settings?.retention_days ?? 365,
        maxEmployees: sub?.max_employees_override ?? plan?.max_employees ?? 25,
        maxDevices: sub?.max_devices_override ?? plan?.max_devices ?? 2,
        maxBranches: sub?.max_branches_override ?? plan?.max_branches ?? 2,
        features: parseFeatures(settings?.features),
      },
      createdAt: new Date(orgRes.data.created_at),
      updatedAt: new Date(orgRes.data.updated_at),
    };
  }

  async updateCurrentSettings(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: UpdateOrganizationSettingsInput,
  ): Promise<OrganizationSummaryDto> {
    const organizationId = authContext.activeOrganizationId as string;

    if (input.name !== undefined) {
      const { error: orgErr } = await supabase
        .from('organizations')
        .update({ name: input.name })
        .eq('id', organizationId);
      if (orgErr) {
        throw new ValidationError(orgErr.message);
      }
    }

    const settingsUpdates: TablesUpdate<'organization_settings'> = {};
    if (input.timezone !== undefined) settingsUpdates.timezone = input.timezone;
    if (input.dateFormat !== undefined) settingsUpdates.date_format = input.dateFormat;
    if (input.timeFormat !== undefined) settingsUpdates.time_format = input.timeFormat;
    if (input.weekStartDay !== undefined) settingsUpdates.week_start_day = input.weekStartDay;
    if (input.retentionDays !== undefined) settingsUpdates.retention_days = input.retentionDays;

    if (Object.keys(settingsUpdates).length > 0) {
      const { error: settingsErr } = await supabase
        .from('organization_settings')
        .update(settingsUpdates)
        .eq('organization_id', organizationId);

      if (settingsErr) {
        throw new ValidationError(settingsErr.message);
      }
    }

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'organization.settings_updated',
      entityType: 'organization_settings',
      entityId: organizationId,
      metadata: { fields: Object.keys(input) },
    });

    return this.getCurrentOrganization(supabase, organizationId);
  }

  async uploadCurrentLogo(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: UploadOrganizationLogoInput,
  ): Promise<OrganizationLogoUpdateResultDto> {
    const organizationId = authContext.activeOrganizationId as string;
    const storageClient = this.getStorageClient(supabase);
    const result = await upsertOrganizationLogo(storageClient, organizationId, input);

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'organization.logo_updated',
      entityType: 'organization',
      entityId: organizationId,
      metadata: {
        fileName: input.fileName,
        mimeType: result.logoMimeType,
        logoUrl: result.logoUrl,
      },
    });

    return result;
  }

  async deleteCurrentLogo(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<OrganizationLogoUpdateResultDto> {
    const organizationId = authContext.activeOrganizationId as string;
    const storageClient = this.getStorageClient(supabase);
    const result = await clearOrganizationLogo(storageClient, organizationId);

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'organization.logo_removed',
      entityType: 'organization',
      entityId: organizationId,
      metadata: {},
    });

    return result;
  }

  async listBranches(supabase: TypedSupabaseClient, authContext: AuthContext): Promise<Branch[]> {
    const organizationId = authContext.activeOrganizationId as string;
    const membership = authContext.activeMembership!;

    if (membership.branchScopeMode === 'assigned' && membership.branchIds.length === 0) {
      return [];
    }

    let query = supabase
      .from('branches')
      .select(
        'id, organization_id, name, code, address, city, country, timezone, latitude, longitude, is_headquarters, is_active, created_at, updated_at',
      )
      .eq('organization_id', organizationId)
      .order('is_headquarters', { ascending: false })
      .order('name', { ascending: true });

    if (membership.branchScopeMode === 'assigned') {
      query = query.in('id', membership.branchIds);
    }

    const { data, error } = await query;
    if (error) {
      throw new AppError(error.message, 'BRANCH_QUERY_ERROR', 500);
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      name: row.name,
      code: row.code,
      address: row.address,
      city: row.city,
      country: row.country,
      timezone: row.timezone,
      latitude: row.latitude,
      longitude: row.longitude,
      isHeadquarters: row.is_headquarters,
      isActive: row.is_active,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    }));
  }

  async createBranch(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateBranchInput,
  ): Promise<Branch> {
    const organizationId = authContext.activeOrganizationId as string;
    await this.subscriptionEnforcement?.assertWithinQuota(supabase, organizationId, 'branches', 1);
    const { data, error } = await supabase
      .from('branches')
      .insert({
        organization_id: organizationId,
        name: input.name,
        code: input.code,
        address: input.address ?? null,
        city: input.city ?? null,
        country: input.country ?? null,
        timezone: input.timezone,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        is_headquarters: input.isHeadquarters ?? false,
      })
      .select(
        'id, organization_id, name, code, address, city, country, timezone, latitude, longitude, is_headquarters, is_active, created_at, updated_at',
      )
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new DuplicateError('Branch', 'code');
      }
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'branch.created',
      entityType: 'branch',
      entityId: data.id,
      metadata: { code: data.code, name: data.name },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      name: data.name,
      code: data.code,
      address: data.address,
      city: data.city,
      country: data.country,
      timezone: data.timezone,
      latitude: data.latitude,
      longitude: data.longitude,
      isHeadquarters: data.is_headquarters,
      isActive: data.is_active,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    };
  }

  async listLocations(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<Location[]> {
    const organizationId = authContext.activeOrganizationId as string;
    const membership = authContext.activeMembership!;

    if (membership.branchScopeMode === 'assigned' && membership.branchIds.length === 0) {
      return [];
    }

    let query = supabase
      .from('locations')
      .select(
        'id, organization_id, branch_id, name, code, address, latitude, longitude, geofence_radius_meters, is_active, created_at, updated_at',
      )
      .eq('organization_id', organizationId)
      .order('name', { ascending: true });

    if (membership.branchScopeMode === 'assigned') {
      query = query.in('branch_id', membership.branchIds);
    }

    const { data, error } = await query;
    if (error) {
      throw new AppError(error.message, 'LOCATION_QUERY_ERROR', 500);
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      branchId: row.branch_id,
      name: row.name,
      code: row.code,
      address: row.address,
      latitude: row.latitude,
      longitude: row.longitude,
      geofenceRadiusMeters: row.geofence_radius_meters,
      isActive: row.is_active,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    }));
  }

  async createLocation(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateLocationInput,
  ): Promise<Location> {
    const organizationId = authContext.activeOrganizationId as string;

    const { data: branch, error: branchErr } = await supabase
      .from('branches')
      .select('id')
      .eq('id', input.branchId)
      .eq('organization_id', organizationId)
      .maybeSingle();

    if (branchErr) {
      throw new AppError(branchErr.message, 'BRANCH_QUERY_ERROR', 500);
    }
    if (!branch) {
      throw new NotFoundError('Branch', input.branchId);
    }

    const { data, error } = await supabase
      .from('locations')
      .insert({
        organization_id: organizationId,
        branch_id: input.branchId,
        name: input.name,
        code: input.code,
        address: input.address ?? null,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        geofence_radius_meters: input.geofenceRadiusMeters ?? null,
      })
      .select(
        'id, organization_id, branch_id, name, code, address, latitude, longitude, geofence_radius_meters, is_active, created_at, updated_at',
      )
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new DuplicateError('Location', 'code');
      }
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'location.created',
      entityType: 'location',
      entityId: data.id,
      metadata: { code: data.code, branchId: data.branch_id },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      branchId: data.branch_id,
      name: data.name,
      code: data.code,
      address: data.address,
      latitude: data.latitude,
      longitude: data.longitude,
      geofenceRadiusMeters: data.geofence_radius_meters,
      isActive: data.is_active,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    };
  }

  async listDepartments(
    supabase: TypedSupabaseClient,
    organizationId: string,
  ): Promise<Department[]> {
    const { data, error } = await supabase
      .from('departments')
      .select(
        'id, organization_id, name, code, parent_id, manager_employee_id, is_active, created_at, updated_at',
      )
      .eq('organization_id', organizationId)
      .order('name', { ascending: true });

    if (error) {
      throw new AppError(error.message, 'DEPARTMENT_QUERY_ERROR', 500);
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      name: row.name,
      code: row.code,
      parentId: row.parent_id,
      managerId: row.manager_employee_id,
      isActive: row.is_active,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    }));
  }

  async createDepartment(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateDepartmentInput,
  ): Promise<Department> {
    const organizationId = authContext.activeOrganizationId as string;

    if (input.parentId) {
      const { data: parent } = await supabase
        .from('departments')
        .select('id')
        .eq('id', input.parentId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (!parent) {
        throw new NotFoundError('Parent department', input.parentId);
      }
    }

    if (input.managerId) {
      const { data: manager } = await supabase
        .from('employees')
        .select('id')
        .eq('id', input.managerId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (!manager) {
        throw new NotFoundError('Manager employee', input.managerId);
      }
    }

    const { data, error } = await supabase
      .from('departments')
      .insert({
        organization_id: organizationId,
        name: input.name,
        code: input.code,
        parent_id: input.parentId ?? null,
        manager_employee_id: input.managerId ?? null,
      })
      .select(
        'id, organization_id, name, code, parent_id, manager_employee_id, is_active, created_at, updated_at',
      )
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new DuplicateError('Department', 'code');
      }
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'department.created',
      entityType: 'department',
      entityId: data.id,
      metadata: { code: data.code, name: data.name },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      name: data.name,
      code: data.code,
      parentId: data.parent_id,
      managerId: data.manager_employee_id,
      isActive: data.is_active,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    };
  }

  async listCostCenters(
    supabase: TypedSupabaseClient,
    organizationId: string,
  ): Promise<CostCenter[]> {
    const { data, error } = await supabase
      .from('cost_centers')
      .select('id, organization_id, name, code, description, is_active, created_at, updated_at')
      .eq('organization_id', organizationId)
      .order('name', { ascending: true });

    if (error) {
      throw new AppError(error.message, 'COST_CENTER_QUERY_ERROR', 500);
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      name: row.name,
      code: row.code,
      description: row.description,
      isActive: row.is_active,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    }));
  }

  async createCostCenter(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateCostCenterInput,
  ): Promise<CostCenter> {
    const organizationId = authContext.activeOrganizationId as string;

    const { data, error } = await supabase
      .from('cost_centers')
      .insert({
        organization_id: organizationId,
        name: input.name,
        code: input.code,
        description: input.description ?? null,
      })
      .select('id, organization_id, name, code, description, is_active, created_at, updated_at')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new DuplicateError('Cost center', 'code');
      }
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'cost_center.created',
      entityType: 'cost_center',
      entityId: data.id,
      metadata: { code: data.code, name: data.name },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      name: data.name,
      code: data.code,
      description: data.description,
      isActive: data.is_active,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    };
  }

  async listPublicPlans(supabase: TypedSupabaseClient): Promise<SubscriptionPlanRecord[]> {
    const { data, error } = await supabase
      .from('subscription_plans')
      .select('*')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });
    if (error) throw new ValidationError(error.message);

    return (data ?? []).map((row) => ({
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
    }));
  }

  async registerOrganizationPending(
    supabase: TypedSupabaseClient,
    input: RegisterOrganizationPendingInput,
  ): Promise<{
    organizationId: string;
    slug: string;
    status: string;
    defaultBranchId: string;
    membershipId: string;
  }> {
    const { data, error } = await supabase.rpc('register_organization_pending', {
      p_name: input.name,
      p_slug: input.slug,
      p_timezone: input.timezone,
      p_plan_code: input.planCode,
      p_contact_email: input.contactEmail,
      p_country_code: input.countryCode,
    });
    if (error) {
      if (error.code === '23505' || error.message.toLowerCase().includes('duplicate')) {
        throw new DuplicateError('Organization', 'slug');
      }
      throw new ValidationError(error.message);
    }

    const payload = (data ?? {}) as Record<string, unknown>;
    return {
      organizationId: String(payload.organization_id),
      slug: String(payload.slug),
      status: String(payload.status ?? 'pending_approval'),
      defaultBranchId: String(payload.default_branch_id),
      membershipId: String(payload.membership_id),
    };
  }

  async getCurrentSubscription(
    supabase: TypedSupabaseClient,
    organizationId: string,
  ): Promise<TenantSubscriptionOverviewDto | null> {
    if (!this.subscriptionEnforcement) {
      return null;
    }
    return this.subscriptionEnforcement.loadTenantOverview(supabase, organizationId);
  }

  private mapSupportGrant(row: Tables<'platform_support_access_grants'>): SupportAccessGrantRecord {
    const expired =
      row.status === 'active' && !row.revoked_at && new Date(row.expires_at).getTime() <= Date.now();
    return {
      id: row.id,
      organizationId: row.organization_id,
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

  async listSupportGrants(
    supabase: TypedSupabaseClient,
    organizationId: string,
  ): Promise<SupportAccessGrantRecord[]> {
    const { data, error } = await supabase
      .from('platform_support_access_grants')
      .select('*')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw new ValidationError(error.message);
    return (data ?? []).map((r) => this.mapSupportGrant(r));
  }

  async createSupportGrant(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateSupportGrantInput,
  ): Promise<SupportAccessGrantRecord> {
    const organizationId = authContext.activeOrganizationId as string;
    const expiresAt = new Date(Date.now() + input.durationHours * 3_600_000).toISOString();

    const { data, error } = await supabase
      .from('platform_support_access_grants')
      .insert({
        organization_id: organizationId,
        requested_by_user_id: authContext.user.id,
        granted_by_user_id: authContext.user.id,
        support_user_id: input.supportUserId ?? null,
        reason: input.reason,
        scope: input.scope,
        status: 'active',
        approved_at: new Date().toISOString(),
        expires_at: expiresAt,
      })
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'support_access.granted',
      entityType: 'platform_support_access_grant',
      entityId: data.id,
      metadata: { scope: input.scope, expiresAt, reason: input.reason },
    });

    return this.mapSupportGrant(data);
  }

  async revokeSupportGrant(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    grantId: string,
  ): Promise<SupportAccessGrantRecord> {
    const organizationId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('platform_support_access_grants')
      .update({
        status: 'revoked',
        revoked_at: new Date().toISOString(),
      })
      .eq('id', grantId)
      .eq('organization_id', organizationId)
      .select('*')
      .maybeSingle();

    if (error) throw new ValidationError(error.message);
    if (!data) throw new NotFoundError('SupportAccessGrant', grantId);

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'support_access.revoked',
      entityType: 'platform_support_access_grant',
      entityId: data.id,
      metadata: {},
    });

    return this.mapSupportGrant(data);
  }
}
