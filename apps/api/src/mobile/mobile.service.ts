import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  SupabaseAttendanceStore,
  resolveEmployeeTimezone,
  toZonedWallClock,
} from '@timeos/attendance-engine';
import type { Json, TablesUpdate, TypedSupabaseClient } from '@timeos/database';
import {
  DuplicateError,
  ForbiddenError,
  GPS_IDENTITY_DISCLAIMER,
  NotFoundError,
  OrganizationIsolationError,
  ValidationError,
  evaluateCircularGeofence,
  type AuthContext,
  type EmployeeAuthorizedLocationRecord,
  type LocationVerificationStatus,
  type MobileAttendanceEventRecord,
  type MobileDeviceRecord,
  type MobileNotificationCategory,
  type MobileNotificationRecord,
  type MobilePlatform,
  type MobilePrivacyPolicyRecord,
  type MobilePunchSyncBatchResult,
  type MobilePunchSyncItemResult,
  type MobilePunchType,
  type MobileSessionRecord,
  type WorkLocationRecord,
} from '@timeos/shared';
import type {
  AssignAuthorizedLocationInput,
  CreateWorkLocationInput,
  MobileEventsQueryInput,
  MobileRetentionPurgeInput,
  RegisterMobileDeviceInput,
  SubmitMobilePunchInput,
  SyncMobilePunchesBatchInput,
  UpdateMobilePrivacyInput,
} from '@timeos/validation';
import { AuditService } from '../audit/audit.service';
import { SupabaseService } from '../supabase/supabase.service';
import {
  assertBranchAccess,
  hasFullHrVisibility,
  hasHrAdminPermission,
} from '../workforce/workforce-scope.helper';

@Injectable()
export class MobileService {
  constructor(
    private readonly auditService: AuditService,
    private readonly supabaseService: SupabaseService,
  ) {}

  private getPrivilegedClient(fallback: TypedSupabaseClient): TypedSupabaseClient {
    return this.supabaseService.hasAdminClient() ? this.supabaseService.getAdminClient() : fallback;
  }

  private mapWorkLocation(row: {
    id: string;
    organization_id: string;
    branch_id: string;
    name: string;
    code: string;
    address: string | null;
    latitude: number | string | null;
    longitude: number | string | null;
    geofence_radius_meters: number | null;
    is_project_site: boolean;
    project_code: string | null;
    require_photo_verification: boolean;
    max_accuracy_meters: number;
    allow_outside_geofence: boolean;
    is_active: boolean;
    created_at: string;
    updated_at: string;
  }): WorkLocationRecord {
    return {
      id: row.id,
      organizationId: row.organization_id,
      branchId: row.branch_id,
      name: row.name,
      code: row.code,
      address: row.address,
      latitude: row.latitude != null ? Number(row.latitude) : null,
      longitude: row.longitude != null ? Number(row.longitude) : null,
      geofenceRadiusMeters: row.geofence_radius_meters,
      isProjectSite: row.is_project_site,
      projectCode: row.project_code,
      requirePhotoVerification: row.require_photo_verification,
      maxAccuracyMeters: row.max_accuracy_meters,
      allowOutsideGeofence: row.allow_outside_geofence,
      isActive: row.is_active,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  private mapMobileEvent(
    row: {
      id: string;
      organization_id: string;
      branch_id: string | null;
      employee_id: string;
      location_id: string | null;
      mobile_device_id: string | null;
      mobile_session_id: string | null;
      attendance_event_id: string | null;
      client_event_id: string;
      punch_type: string;
      occurred_at_utc: string;
      synced_at_utc: string | null;
      server_received_at_utc: string;
      is_offline_queued: boolean;
      latitude: number | string | null;
      longitude: number | string | null;
      gps_accuracy_meters: number | string | null;
      distance_meters: number | string | null;
      geofence_radius_meters: number | null;
      location_verification_status: string;
      verification_reason: string | null;
      identity_disclaimer: string;
      photo_captured: boolean;
      photo_data_url: string | null;
      photo_sha256: string | null;
      coordinates_purged_at: string | null;
      created_at: string;
      employees?: { employee_code?: string; first_name?: string; last_name?: string } | null;
      locations?: { name?: string } | null;
    },
    maskCoordinates: boolean,
  ): MobileAttendanceEventRecord {
    const emp = row.employees;
    const loc = row.locations;
    const hasRawCoords = row.latitude != null && row.longitude != null;

    return {
      id: row.id,
      organizationId: row.organization_id,
      branchId: row.branch_id,
      employeeId: row.employee_id,
      employeeCode: emp?.employee_code ?? null,
      employeeName: emp ? `${emp.first_name ?? ''} ${emp.last_name ?? ''}`.trim() : null,
      locationId: row.location_id,
      locationName: loc?.name ?? null,
      mobileDeviceId: row.mobile_device_id,
      mobileSessionId: row.mobile_session_id,
      attendanceEventId: row.attendance_event_id,
      clientEventId: row.client_event_id,
      punchType: row.punch_type as MobilePunchType,
      occurredAtUtc: new Date(row.occurred_at_utc),
      syncedAtUtc: row.synced_at_utc ? new Date(row.synced_at_utc) : null,
      serverReceivedAtUtc: new Date(row.server_received_at_utc),
      isOfflineQueued: row.is_offline_queued,
      latitude: maskCoordinates ? null : row.latitude != null ? Number(row.latitude) : null,
      longitude: maskCoordinates ? null : row.longitude != null ? Number(row.longitude) : null,
      coordinatesMasked: maskCoordinates && hasRawCoords,
      gpsAccuracyMeters:
        row.gps_accuracy_meters != null ? Number(row.gps_accuracy_meters) : null,
      distanceMeters: row.distance_meters != null ? Number(row.distance_meters) : null,
      geofenceRadiusMeters: row.geofence_radius_meters,
      locationVerificationStatus:
        row.location_verification_status as LocationVerificationStatus,
      verificationReason: row.verification_reason,
      identityDisclaimer: row.identity_disclaimer || GPS_IDENTITY_DISCLAIMER,
      photoCaptured: row.photo_captured,
      photoDataUrl: maskCoordinates ? null : row.photo_data_url,
      photoSha256: row.photo_sha256,
      coordinatesPurgedAt: row.coordinates_purged_at
        ? new Date(row.coordinates_purged_at)
        : null,
      createdAt: new Date(row.created_at),
    };
  }

  private async loadPrivacyPolicyRow(
    supabase: TypedSupabaseClient,
    orgId: string,
  ): Promise<MobilePrivacyPolicyRecord> {
    const { data } = await supabase
      .from('mobile_privacy_settings')
      .select('*')
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!data) {
      return {
        organizationId: orgId,
        locationRetentionDays: 90,
        photoRetentionDays: 30,
        maxAcceptableGpsAccuracyMeters: 100,
        allowManualSiteSelection: true,
        requirePhotoVerification: false,
        maskCoordinatesForNonManagers: true,
        continuousTrackingProhibited: true,
      };
    }

    return {
      id: data.id,
      organizationId: data.organization_id,
      locationRetentionDays: data.location_retention_days,
      photoRetentionDays: data.photo_retention_days,
      maxAcceptableGpsAccuracyMeters: data.max_acceptable_gps_accuracy_meters,
      allowManualSiteSelection: data.allow_manual_site_selection,
      requirePhotoVerification: data.require_photo_verification,
      maskCoordinatesForNonManagers: data.mask_coordinates_for_non_managers,
      continuousTrackingProhibited: true,
      updatedAt: new Date(data.updated_at),
    };
  }

  // ─── Locations, Project Sites & Authorized Assignments ───────────────────
  async getMobileLocationContext(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<{
    locations: WorkLocationRecord[];
    authorizedLocations: EmployeeAuthorizedLocationRecord[];
    privacyPolicy: MobilePrivacyPolicyRecord;
    identityDisclaimer: string;
  }> {
    const orgId = authContext.activeOrganizationId as string;
    const membership = authContext.activeMembership!;

    let locQuery = supabase
      .from('locations')
      .select('*')
      .eq('organization_id', orgId)
      .eq('is_active', true)
      .order('name', { ascending: true });

    if (membership.branchScopeMode === 'assigned' && membership.branchIds.length > 0) {
      locQuery = locQuery.in('branch_id', membership.branchIds);
    }

    const [locRes, authLocs, privacyPolicy] = await Promise.all([
      locQuery,
      this.listAuthorizedLocations(supabase, authContext),
      this.loadPrivacyPolicyRow(supabase, orgId),
    ]);

    return {
      locations: (locRes.data ?? []).map((r) => this.mapWorkLocation(r)),
      authorizedLocations: authLocs,
      privacyPolicy,
      identityDisclaimer: GPS_IDENTITY_DISCLAIMER,
    };
  }

  async createWorkLocation(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateWorkLocationInput,
  ): Promise<WorkLocationRecord> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to configure geofenced locations');
    }
    const orgId = authContext.activeOrganizationId as string;
    assertBranchAccess(authContext, input.branchId);

    const { data: branch } = await supabase
      .from('branches')
      .select('id')
      .eq('id', input.branchId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!branch) {
      throw new NotFoundError('Branch', input.branchId);
    }

    const { data, error } = await supabase
      .from('locations')
      .insert({
        organization_id: orgId,
        branch_id: input.branchId,
        name: input.name,
        code: input.code.toUpperCase(),
        address: input.address ?? null,
        latitude: input.latitude,
        longitude: input.longitude,
        geofence_radius_meters: input.geofenceRadiusMeters,
        is_project_site: input.isProjectSite,
        project_code: input.projectCode ?? null,
        require_photo_verification: input.requirePhotoVerification,
        max_accuracy_meters: input.maxAccuracyMeters,
        allow_outside_geofence: input.allowOutsideGeofence,
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') throw new DuplicateError('Location', 'code');
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'location.geofence_created',
      entityType: 'location',
      entityId: data.id,
      metadata: {
        code: data.code,
        radiusMeters: data.geofence_radius_meters,
        isProjectSite: data.is_project_site,
      },
    });

    return this.mapWorkLocation(data);
  }

  async listAuthorizedLocations(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    employeeId?: string,
  ): Promise<EmployeeAuthorizedLocationRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const fullVis = hasFullHrVisibility(authContext);
    const selfEmpId = authContext.activeMembership?.employeeId ?? null;

    let targetEmpId = employeeId;
    if (!fullVis) {
      if (!selfEmpId) return [];
      if (targetEmpId && targetEmpId !== selfEmpId) {
        throw new ForbiddenError('Employees can only inspect their own authorized locations');
      }
      targetEmpId = selfEmpId;
    }

    let query = supabase
      .from('employee_authorized_locations')
      .select(
        '*, employees(employee_code, first_name, last_name), locations(name, code, is_project_site, geofence_radius_meters)',
      )
      .eq('organization_id', orgId)
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (targetEmpId) query = query.eq('employee_id', targetEmpId);

    const { data, error } = await query;
    if (error) throw new ValidationError(error.message);

    return (data ?? []).map((row) => {
      const emp = row.employees as unknown as {
        employee_code: string;
        first_name: string;
        last_name: string;
      } | null;
      const loc = row.locations as unknown as {
        name: string;
        code: string;
        is_project_site: boolean;
        geofence_radius_meters: number | null;
      } | null;

      return {
        id: row.id,
        organizationId: row.organization_id,
        employeeId: row.employee_id,
        employeeCode: emp?.employee_code ?? null,
        employeeName: emp ? `${emp.first_name} ${emp.last_name}`.trim() : null,
        locationId: row.location_id,
        locationName: loc?.name,
        locationCode: loc?.code,
        isProjectSite: loc?.is_project_site,
        geofenceRadiusMeters: loc?.geofence_radius_meters ?? null,
        isPrimary: row.is_primary,
        effectiveFrom: row.effective_from,
        effectiveTo: row.effective_to,
        isActive: row.is_active,
        createdAt: new Date(row.created_at),
      };
    });
  }

  async assignAuthorizedLocation(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: AssignAuthorizedLocationInput,
  ): Promise<EmployeeAuthorizedLocationRecord> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to assign employee work locations');
    }
    const orgId = authContext.activeOrganizationId as string;

    const [{ data: emp }, { data: loc }] = await Promise.all([
      supabase
        .from('employees')
        .select('id, branch_id, employee_code, first_name, last_name')
        .eq('id', input.employeeId)
        .eq('organization_id', orgId)
        .maybeSingle(),
      supabase
        .from('locations')
        .select('id, branch_id, name, code, is_project_site, geofence_radius_meters')
        .eq('id', input.locationId)
        .eq('organization_id', orgId)
        .maybeSingle(),
    ]);

    if (!emp) throw new OrganizationIsolationError();
    if (!loc) throw new NotFoundError('Location', input.locationId);
    assertBranchAccess(authContext, emp.branch_id ?? loc.branch_id);

    const { data, error } = await supabase
      .from('employee_authorized_locations')
      .upsert(
        {
          organization_id: orgId,
          employee_id: input.employeeId,
          location_id: input.locationId,
          is_primary: input.isPrimary,
          effective_from: input.effectiveFrom ?? null,
          effective_to: input.effectiveTo ?? null,
          is_active: true,
          created_by: authContext.user.id,
        },
        { onConflict: 'organization_id,employee_id,location_id' },
      )
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'employee.authorized_location_assigned',
      entityType: 'employee_authorized_location',
      entityId: data.id,
      metadata: { employeeId: emp.id, locationId: loc.id, isPrimary: input.isPrimary },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      employeeId: data.employee_id,
      employeeCode: emp.employee_code,
      employeeName: `${emp.first_name} ${emp.last_name}`.trim(),
      locationId: data.location_id,
      locationName: loc.name,
      locationCode: loc.code,
      isProjectSite: loc.is_project_site,
      geofenceRadiusMeters: loc.geofence_radius_meters,
      isPrimary: data.is_primary,
      effectiveFrom: data.effective_from,
      effectiveTo: data.effective_to,
      isActive: data.is_active,
      createdAt: new Date(data.created_at),
    };
  }

  async removeAuthorizedLocation(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    id: string,
  ): Promise<void> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to remove employee work location assignment');
    }
    const orgId = authContext.activeOrganizationId as string;
    const { error } = await supabase
      .from('employee_authorized_locations')
      .delete()
      .eq('id', id)
      .eq('organization_id', orgId);

    if (error) throw new ValidationError(error.message);
  }

  // ─── Mobile Device & Session Registration ────────────────────────────────
  async listMobileDevices(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<{ devices: MobileDeviceRecord[]; sessions: MobileSessionRecord[] }> {
    const orgId = authContext.activeOrganizationId as string;
    const isAdmin = hasHrAdminPermission(authContext);

    let devQuery = supabase
      .from('mobile_devices')
      .select('*')
      .eq('organization_id', orgId)
      .order('last_seen_at', { ascending: false });

    let sessQuery = supabase
      .from('mobile_sessions')
      .select('*')
      .eq('organization_id', orgId)
      .order('started_at', { ascending: false })
      .limit(25);

    if (!isAdmin) {
      devQuery = devQuery.eq('user_id', authContext.user.id);
      sessQuery = sessQuery.eq('user_id', authContext.user.id);
    }

    const [devRes, sessRes] = await Promise.all([devQuery, sessQuery]);
    if (devRes.error) throw new ValidationError(devRes.error.message);
    if (sessRes.error) throw new ValidationError(sessRes.error.message);

    return {
      devices: (devRes.data ?? []).map((d) => ({
        id: d.id,
        organizationId: d.organization_id,
        userId: d.user_id,
        employeeId: d.employee_id,
        deviceFingerprint: d.device_fingerprint,
        deviceLabel: d.device_label,
        platform: d.platform as MobilePlatform,
        userAgent: d.user_agent,
        appVersion: d.app_version,
        isTrusted: d.is_trusted,
        isRevoked: d.is_revoked,
        lastSeenAt: new Date(d.last_seen_at),
        revokedAt: d.revoked_at ? new Date(d.revoked_at) : null,
        createdAt: new Date(d.created_at),
      })),
      sessions: (sessRes.data ?? []).map((s) => ({
        id: s.id,
        organizationId: s.organization_id,
        userId: s.user_id,
        employeeId: s.employee_id,
        mobileDeviceId: s.mobile_device_id,
        sessionStatus: s.session_status as 'active' | 'revoked' | 'expired',
        isOfflineCapable: s.is_offline_capable,
        startedAt: new Date(s.started_at),
        lastActivityAt: new Date(s.last_activity_at),
        endedAt: s.ended_at ? new Date(s.ended_at) : null,
      })),
    };
  }

  async registerMobileDevice(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: RegisterMobileDeviceInput,
  ): Promise<{ device: MobileDeviceRecord; session: MobileSessionRecord }> {
    const orgId = authContext.activeOrganizationId as string;
    const employeeId = authContext.activeMembership?.employeeId ?? null;
    const nowIso = new Date().toISOString();

    const { data: devRow, error: devErr } = await supabase
      .from('mobile_devices')
      .upsert(
        {
          organization_id: orgId,
          user_id: authContext.user.id,
          employee_id: employeeId,
          device_fingerprint: input.deviceFingerprint,
          device_label: input.deviceLabel,
          platform: input.platform,
          user_agent: input.userAgent ?? null,
          app_version: input.appVersion ?? '1.0.0',
          last_seen_at: nowIso,
        },
        { onConflict: 'organization_id,user_id,device_fingerprint' },
      )
      .select('*')
      .single();

    if (devErr) throw new ValidationError(devErr.message);
    if (devRow.is_revoked) {
      throw new ForbiddenError('This mobile device has been revoked by an administrator');
    }

    const { data: sessionRow, error: sessErr } = await supabase
      .from('mobile_sessions')
      .insert({
        organization_id: orgId,
        user_id: authContext.user.id,
        employee_id: employeeId,
        mobile_device_id: devRow.id,
        session_status: 'active',
        is_offline_capable: true,
        last_activity_at: nowIso,
      })
      .select('*')
      .single();

    if (sessErr) throw new ValidationError(sessErr.message);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'mobile_device.registered',
      entityType: 'mobile_device',
      entityId: devRow.id,
      metadata: { platform: devRow.platform, sessionId: sessionRow.id },
    });

    return {
      device: {
        id: devRow.id,
        organizationId: devRow.organization_id,
        userId: devRow.user_id,
        employeeId: devRow.employee_id,
        deviceFingerprint: devRow.device_fingerprint,
        deviceLabel: devRow.device_label,
        platform: devRow.platform as MobilePlatform,
        userAgent: devRow.user_agent,
        appVersion: devRow.app_version,
        isTrusted: devRow.is_trusted,
        isRevoked: devRow.is_revoked,
        lastSeenAt: new Date(devRow.last_seen_at),
        revokedAt: devRow.revoked_at ? new Date(devRow.revoked_at) : null,
        createdAt: new Date(devRow.created_at),
      },
      session: {
        id: sessionRow.id,
        organizationId: sessionRow.organization_id,
        userId: sessionRow.user_id,
        employeeId: sessionRow.employee_id,
        mobileDeviceId: sessionRow.mobile_device_id,
        sessionStatus: sessionRow.session_status as 'active' | 'revoked' | 'expired',
        isOfflineCapable: sessionRow.is_offline_capable,
        startedAt: new Date(sessionRow.started_at),
        lastActivityAt: new Date(sessionRow.last_activity_at),
        endedAt: sessionRow.ended_at ? new Date(sessionRow.ended_at) : null,
      },
    };
  }

  async revokeMobileDevice(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    deviceId: string,
  ): Promise<void> {
    const orgId = authContext.activeOrganizationId as string;
    const isAdmin = hasHrAdminPermission(authContext);

    const { data: existing } = await supabase
      .from('mobile_devices')
      .select('id, user_id')
      .eq('id', deviceId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!existing) throw new NotFoundError('MobileDevice', deviceId);
    if (!isAdmin && existing.user_id !== authContext.user.id) {
      throw new ForbiddenError('Cannot revoke another member’s mobile device');
    }

    const nowIso = new Date().toISOString();
    await supabase
      .from('mobile_devices')
      .update({
        is_revoked: true,
        is_trusted: false,
        revoked_at: nowIso,
        revoked_by: authContext.user.id,
      })
      .eq('id', deviceId)
      .eq('organization_id', orgId);

    await supabase
      .from('mobile_sessions')
      .update({ session_status: 'revoked', ended_at: nowIso })
      .eq('mobile_device_id', deviceId)
      .eq('organization_id', orgId);
  }

  // ─── Mobile Clock IN / OUT & Offline Batch Sync ──────────────────────────
  async submitMobilePunch(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: SubmitMobilePunchInput,
  ): Promise<MobilePunchSyncItemResult> {
    const orgId = authContext.activeOrganizationId as string;
    const canManage = authContext.permissions.includes('employees.manage');
    const employeeId = input.employeeId ?? authContext.activeMembership?.employeeId;

    if (!employeeId) {
      throw new ValidationError(
        'Your membership is not linked to an employee profile; link employeeId to use mobile clock',
      );
    }
    if (!canManage && authContext.activeMembership?.employeeId !== employeeId) {
      throw new ForbiddenError('Employees can only submit mobile clock punches for themselves');
    }

    const occurredDate = new Date(input.occurredAtUtc);
    const now = new Date();
    if (occurredDate.getTime() > now.getTime() + 5 * 60_000) {
      throw new ValidationError('occurredAtUtc cannot be more than 5 minutes in the future');
    }

    const [writer, privacyPolicy] = [
      this.getPrivilegedClient(supabase),
      await this.loadPrivacyPolicyRow(supabase, orgId),
    ];
    const maskDuplicateCoords =
      !hasFullHrVisibility(authContext) && privacyPolicy.maskCoordinatesForNonManagers;

    // 1. Idempotency / duplicate submission check (never alter previously queued timestamps!)
    const { data: existingEvent } = await writer
      .from('mobile_attendance_events')
      .select('*, employees(employee_code, first_name, last_name), locations(name)')
      .eq('organization_id', orgId)
      .eq('employee_id', employeeId)
      .eq('client_event_id', input.clientEventId)
      .maybeSingle();

    if (existingEvent) {
      return {
        clientEventId: input.clientEventId,
        status: 'duplicate_ignored',
        event: this.mapMobileEvent(
          existingEvent as unknown as Parameters<typeof this.mapMobileEvent>[0],
          maskDuplicateCoords,
        ),
        message: 'Duplicate clientEventId ignored; original punch timestamp preserved.',
      };
    }

    // 2. Load employee and organization timezone settings
    const [{ data: emp }, { data: settingsRow }] = await Promise.all([
      supabase
        .from('employees')
        .select('id, branch_id, timezone, first_name, last_name, employee_code')
        .eq('id', employeeId)
        .eq('organization_id', orgId)
        .maybeSingle(),
      supabase
        .from('organization_settings')
        .select('timezone')
        .eq('organization_id', orgId)
        .maybeSingle(),
    ]);

    if (!emp) throw new OrganizationIsolationError();

    if (input.mobileDeviceId) {
      const { data: dev } = await supabase
        .from('mobile_devices')
        .select('id, is_revoked, user_id')
        .eq('id', input.mobileDeviceId)
        .eq('organization_id', orgId)
        .maybeSingle();
      if (dev?.is_revoked) {
        throw new ForbiddenError('Cannot accept punches from a revoked mobile device');
      }
      if (dev && !canManage && dev.user_id && dev.user_id !== authContext.user.id) {
        throw new ForbiddenError('Cannot submit mobile punches using another member’s device');
      }
    }

    const todayIso = occurredDate.toISOString().slice(0, 10);
    const { data: authAssigns } = await supabase
      .from('employee_authorized_locations')
      .select('location_id, effective_from, effective_to, locations(*)')
      .eq('organization_id', orgId)
      .eq('employee_id', employeeId)
      .eq('is_active', true);

    const activeAssignedLocations = (authAssigns ?? [])
      .filter((a) => {
        if (a.effective_from && a.effective_from > todayIso) return false;
        if (a.effective_to && a.effective_to < todayIso) return false;
        return Boolean(a.locations);
      })
      .map((a) => a.locations as unknown as Parameters<typeof this.mapWorkLocation>[0]);

    let candidateLocations = activeAssignedLocations;
    if (candidateLocations.length === 0) {
      let locQ = supabase
        .from('locations')
        .select('*')
        .eq('organization_id', orgId)
        .eq('is_active', true);
      if (emp.branch_id && !privacyPolicy.allowManualSiteSelection) {
        locQ = locQ.eq('branch_id', emp.branch_id);
      }
      const { data: orgLocs } = await locQ;
      candidateLocations = (orgLocs ?? []) as unknown as Array<
        Parameters<typeof this.mapWorkLocation>[0]
      >;
    }

    const evaluation = evaluateCircularGeofence({
      latitude: input.latitude,
      longitude: input.longitude,
      gpsAccuracyMeters: input.gpsAccuracyMeters,
      preferredLocationId: input.locationId ?? null,
      fallbackMaxAccuracyMeters: privacyPolicy.maxAcceptableGpsAccuracyMeters,
      candidates: candidateLocations.map((l) => ({
        id: l.id,
        name: l.name,
        latitude: l.latitude != null ? Number(l.latitude) : null,
        longitude: l.longitude != null ? Number(l.longitude) : null,
        geofenceRadiusMeters: l.geofence_radius_meters,
        maxAccuracyMeters: l.max_accuracy_meters,
      })),
    });

    const matchedLoc = candidateLocations.find((l) => l.id === evaluation.matchedLocationId);
    if (
      matchedLoc &&
      !matchedLoc.allow_outside_geofence &&
      evaluation.status === 'outside-geofence'
    ) {
      throw new ValidationError(
        `Punch rejected: outside strict geofence boundary for "${matchedLoc.name}"`,
      );
    }

    const requiresPhoto =
      privacyPolicy.requirePhotoVerification || Boolean(matchedLoc?.require_photo_verification);
    if (requiresPhoto && !input.photoDataUrl) {
      throw new ValidationError('Optional photo verification is required for this work site');
    }

    const photoSha256 = input.photoDataUrl
      ? createHash('sha256').update(input.photoDataUrl).digest('hex')
      : null;

    // 3. Persist immutable normalized attendance event into Phase 4 attendance_events ledger
    const empTz = resolveEmployeeTimezone(emp.timezone, null, settingsRow?.timezone ?? 'UTC');
    const wall = toZonedWallClock(occurredDate, empTz);
    const directionMap: Record<MobilePunchType, string> = {
      clock_in: 'check_in',
      clock_out: 'check_out',
      break_start: 'break_out',
      break_end: 'break_in',
    };
    const payloadHash = createHash('sha256')
      .update(`${orgId}|${employeeId}|${input.clientEventId}`)
      .digest('hex');

    let attendanceEventId: string | null = null;
    if (this.supabaseService.hasAdminClient()) {
      const { data: attInserted, error: attErr } = await writer
        .from('attendance_events')
        .upsert(
          {
            organization_id: orgId,
            branch_id: emp.branch_id ?? matchedLoc?.branch_id ?? null,
            employee_id: employeeId,
            device_id: null,
            raw_transaction_id: null,
            event_source: 'mobile',
            verification_mode: 'mobile',
            occurred_at_utc: occurredDate.toISOString(),
            server_received_at_utc: now.toISOString(),
            device_local_timestamp: wall.localTimestamp,
            device_timezone: empTz,
            device_timezone_offset: wall.offsetString,
            employee_timezone: empTz,
            employee_local_date: wall.isoDate,
            work_date: wall.isoDate,
            device_direction: directionMap[input.punchType],
            classified_direction: input.punchType === 'clock_in' ? 'in' : input.punchType === 'clock_out' ? 'out' : input.punchType,
            classification_reason: `Mobile PWA ${input.punchType} (${evaluation.status})`,
            is_duplicate: false,
            sync_delay_seconds: Math.max(0, Math.round((now.getTime() - occurredDate.getTime()) / 1000)),
            device_transaction_id: input.clientEventId,
            payload_hash: payloadHash,
            raw_payload: {
              clientEventId: input.clientEventId,
              locationId: evaluation.matchedLocationId,
              verificationStatus: evaluation.status,
              distanceMeters: evaluation.distanceMeters,
              isOfflineQueued: input.isOfflineQueued,
            } as Json,
          },
          { onConflict: 'organization_id,payload_hash' },
        )
        .select('id')
        .single();

      if (!attErr && attInserted) {
        attendanceEventId = attInserted.id;
      }
    }

    // 4. Insert mobile_attendance_events record
    const { data: mobileInserted, error: mobErr } = await writer
      .from('mobile_attendance_events')
      .insert({
        organization_id: orgId,
        branch_id: emp.branch_id ?? matchedLoc?.branch_id ?? null,
        employee_id: employeeId,
        location_id: evaluation.matchedLocationId,
        mobile_device_id: input.mobileDeviceId ?? null,
        mobile_session_id: input.mobileSessionId ?? null,
        attendance_event_id: attendanceEventId,
        client_event_id: input.clientEventId,
        punch_type: input.punchType,
        occurred_at_utc: occurredDate.toISOString(),
        synced_at_utc: input.isOfflineQueued
          ? (input.syncedAtUtc ?? now.toISOString())
          : (input.syncedAtUtc ?? null),
        server_received_at_utc: now.toISOString(),
        is_offline_queued: input.isOfflineQueued,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        gps_accuracy_meters: input.gpsAccuracyMeters ?? null,
        distance_meters: evaluation.distanceMeters,
        geofence_radius_meters: evaluation.geofenceRadiusMeters,
        location_verification_status: evaluation.status,
        verification_reason: evaluation.reason,
        identity_disclaimer: GPS_IDENTITY_DISCLAIMER,
        photo_captured: Boolean(input.photoDataUrl),
        photo_data_url: input.photoDataUrl ?? null,
        photo_sha256: photoSha256,
      })
      .select('*, employees(employee_code, first_name, last_name), locations(name)')
      .single();

    if (mobErr) throw new ValidationError(mobErr.message);

    // 5. Trigger Phase 4 calculation engine incrementally when service role is configured
    if (this.supabaseService.hasAdminClient()) {
      try {
        const store = new SupabaseAttendanceStore(writer);
        await store.executeRecalculation({
          organizationId: orgId,
          periodStart: wall.isoDate,
          periodEnd: wall.isoDate,
          branchId: emp.branch_id ?? undefined,
          employeeIds: [employeeId],
          triggerType: 'api_on_demand',
          triggeredBy: authContext.user.id,
        });
      } catch {
        // Best-effort incremental calculation; raw event is safely persisted for sweep
      }
    }

    // 6. Emit in-app notification on outside-geofence / inaccurate-location or clock event
    await writer.from('mobile_notifications').insert({
      organization_id: orgId,
      user_id: authContext.user.id,
      employee_id: employeeId,
      category:
        evaluation.status === 'outside-geofence' || evaluation.status === 'inaccurate-location'
          ? 'geofence'
          : 'clock',
      title:
        evaluation.status === 'verified'
          ? `Mobile ${input.punchType === 'clock_in' ? 'Clock IN' : 'Clock OUT'} Recorded`
          : `Geofence Notice (${evaluation.status})`,
      body: evaluation.reason,
      metadata: {
        mobileEventId: mobileInserted.id,
        locationVerificationStatus: evaluation.status,
      } as Json,
    });

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'mobile_attendance.punched',
      entityType: 'mobile_attendance_event',
      entityId: mobileInserted.id,
      metadata: {
        punchType: input.punchType,
        locationVerificationStatus: evaluation.status,
        isOfflineQueued: input.isOfflineQueued,
        clientEventId: input.clientEventId,
      },
    });

    const maskCoords =
      !hasFullHrVisibility(authContext) && privacyPolicy.maskCoordinatesForNonManagers;

    return {
      clientEventId: input.clientEventId,
      status: 'accepted',
      event: this.mapMobileEvent(
        mobileInserted as unknown as Parameters<typeof this.mapMobileEvent>[0],
        maskCoords,
      ),
      message: evaluation.reason,
    };
  }

  async syncMobilePunchesBatch(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: SyncMobilePunchesBatchInput,
  ): Promise<MobilePunchSyncBatchResult> {
    const ordered = [...input.events].sort((a, b) =>
      a.occurredAtUtc.localeCompare(b.occurredAtUtc),
    );
    const results: MobilePunchSyncItemResult[] = [];
    let accepted = 0;
    let duplicatesIgnored = 0;
    let rejected = 0;

    for (const item of ordered) {
      try {
        const res = await this.submitMobilePunch(supabase, authContext, {
          ...item,
          isOfflineQueued: true,
          syncedAtUtc: item.syncedAtUtc ?? new Date().toISOString(),
        });
        results.push(res);
        if (res.status === 'accepted') accepted += 1;
        else if (res.status === 'duplicate_ignored') duplicatesIgnored += 1;
        else rejected += 1;
      } catch (err) {
        rejected += 1;
        results.push({
          clientEventId: item.clientEventId,
          status: 'rejected',
          event: null,
          message: err instanceof Error ? err.message : 'Unable to sync queued punch',
        });
      }
    }

    return {
      processed: ordered.length,
      accepted,
      duplicatesIgnored,
      rejected,
      results,
    };
  }

  async listMobilePunches(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    query: MobileEventsQueryInput,
  ): Promise<{ items: MobileAttendanceEventRecord[]; coordinatesMaskedForRole: boolean }> {
    const orgId = authContext.activeOrganizationId as string;
    const membership = authContext.activeMembership!;
    const fullVis = hasFullHrVisibility(authContext);

    if (query.branchId) assertBranchAccess(authContext, query.branchId);

    let empScopeId = query.employeeId;
    if (!fullVis) {
      if (!membership.employeeId) {
        return { items: [], coordinatesMaskedForRole: true };
      }
      if (empScopeId && empScopeId !== membership.employeeId) {
        throw new ForbiddenError('Employees can only inspect their own mobile attendance history');
      }
      empScopeId = membership.employeeId;
    }

    const privacyPolicy = await this.loadPrivacyPolicyRow(supabase, orgId);
    const maskCoords = !fullVis && privacyPolicy.maskCoordinatesForNonManagers;

    let q = supabase
      .from('mobile_attendance_events')
      .select('*, employees(employee_code, first_name, last_name), locations(name)')
      .eq('organization_id', orgId)
      .order('occurred_at_utc', { ascending: false })
      .limit(query.limit);

    if (empScopeId) q = q.eq('employee_id', empScopeId);
    else if (query.branchId) q = q.eq('branch_id', query.branchId);
    else if (membership.branchScopeMode === 'assigned' && membership.branchIds.length > 0) {
      q = q.in('branch_id', membership.branchIds);
    }

    if (query.locationId) q = q.eq('location_id', query.locationId);
    if (query.verificationStatus) {
      q = q.eq('location_verification_status', query.verificationStatus);
    }
    if (query.startDate) q = q.gte('occurred_at_utc', `${query.startDate}T00:00:00Z`);
    if (query.endDate) q = q.lte('occurred_at_utc', `${query.endDate}T23:59:59Z`);

    const { data, error } = await q;
    if (error) throw new ValidationError(error.message);

    return {
      items: (data ?? []).map((row) =>
        this.mapMobileEvent(
          row as unknown as Parameters<typeof this.mapMobileEvent>[0],
          maskCoords,
        ),
      ),
      coordinatesMaskedForRole: maskCoords,
    };
  }

  // ─── Privacy Policy, Data Retention Purge & Notifications ────────────────
  async getPrivacyPolicy(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<MobilePrivacyPolicyRecord> {
    const orgId = authContext.activeOrganizationId as string;
    return this.loadPrivacyPolicyRow(supabase, orgId);
  }

  async updatePrivacyPolicy(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: UpdateMobilePrivacyInput,
  ): Promise<MobilePrivacyPolicyRecord> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to configure mobile privacy policy');
    }
    const orgId = authContext.activeOrganizationId as string;

    const { data, error } = await supabase
      .from('mobile_privacy_settings')
      .upsert(
        {
          organization_id: orgId,
          ...(input.locationRetentionDays !== undefined
            ? { location_retention_days: input.locationRetentionDays }
            : {}),
          ...(input.photoRetentionDays !== undefined
            ? { photo_retention_days: input.photoRetentionDays }
            : {}),
          ...(input.maxAcceptableGpsAccuracyMeters !== undefined
            ? { max_acceptable_gps_accuracy_meters: input.maxAcceptableGpsAccuracyMeters }
            : {}),
          ...(input.allowManualSiteSelection !== undefined
            ? { allow_manual_site_selection: input.allowManualSiteSelection }
            : {}),
          ...(input.requirePhotoVerification !== undefined
            ? { require_photo_verification: input.requirePhotoVerification }
            : {}),
          ...(input.maskCoordinatesForNonManagers !== undefined
            ? { mask_coordinates_for_non_managers: input.maskCoordinatesForNonManagers }
            : {}),
          continuous_tracking_prohibited: true,
          updated_by: authContext.user.id,
        },
        { onConflict: 'organization_id' },
      )
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'mobile_privacy.updated',
      entityType: 'mobile_privacy_settings',
      entityId: data.id,
      metadata: input as unknown as Record<string, unknown>,
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      locationRetentionDays: data.location_retention_days,
      photoRetentionDays: data.photo_retention_days,
      maxAcceptableGpsAccuracyMeters: data.max_acceptable_gps_accuracy_meters,
      allowManualSiteSelection: data.allow_manual_site_selection,
      requirePhotoVerification: data.require_photo_verification,
      maskCoordinatesForNonManagers: data.mask_coordinates_for_non_managers,
      continuousTrackingProhibited: true,
      updatedAt: new Date(data.updated_at),
    };
  }

  async purgeExpiredLocationData(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: MobileRetentionPurgeInput,
  ): Promise<{ coordinatesRedacted: number; photosRedacted: number }> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to purge location retention records');
    }
    const orgId = authContext.activeOrganizationId as string;
    const policy = await this.loadPrivacyPolicyRow(supabase, orgId);

    const locDays = input.overrideLocationDays ?? policy.locationRetentionDays;
    const photoDays = input.overridePhotoDays ?? policy.photoRetentionDays;
    const locCutoffIso = new Date(Date.now() - locDays * 86_400_000).toISOString();
    const photoCutoffIso = new Date(Date.now() - photoDays * 86_400_000).toISOString();
    const nowIso = new Date().toISOString();

    const writer = this.getPrivilegedClient(supabase);
    const coordUpdate: TablesUpdate<'mobile_attendance_events'> = {
      latitude: null,
      longitude: null,
      gps_accuracy_meters: null,
      coordinates_purged_at: nowIso,
    };

    const [{ data: purgedCoords }, { data: purgedPhotos }] = await Promise.all([
      writer
        .from('mobile_attendance_events')
        .update(coordUpdate)
        .eq('organization_id', orgId)
        .lt('occurred_at_utc', locCutoffIso)
        .is('coordinates_purged_at', null)
        .select('id'),
      writer
        .from('mobile_attendance_events')
        .update({ photo_data_url: null } as TablesUpdate<'mobile_attendance_events'>)
        .eq('organization_id', orgId)
        .lt('occurred_at_utc', photoCutoffIso)
        .eq('photo_captured', true)
        .not('photo_data_url', 'is', null)
        .select('id'),
    ]);

    const coordinatesRedacted = purgedCoords?.length ?? 0;
    const photosRedacted = purgedPhotos?.length ?? 0;

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'mobile_privacy.retention_purged',
      entityType: 'mobile_privacy_settings',
      entityId: orgId,
      metadata: { locDays, photoDays, coordinatesRedacted, photosRedacted },
    });

    return { coordinatesRedacted, photosRedacted };
  }

  async listNotifications(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<MobileNotificationRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const fullVis = hasFullHrVisibility(authContext);
    const empId = authContext.activeMembership?.employeeId ?? null;

    let q = supabase
      .from('mobile_notifications')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (!fullVis) {
      q = empId
        ? q.or(`user_id.eq.${authContext.user.id},employee_id.eq.${empId}`)
        : q.eq('user_id', authContext.user.id);
    }

    const { data, error } = await q;
    if (error) throw new ValidationError(error.message);

    return (data ?? []).map((n) => ({
      id: n.id,
      organizationId: n.organization_id,
      userId: n.user_id,
      employeeId: n.employee_id,
      category: n.category as MobileNotificationCategory,
      title: n.title,
      body: n.body,
      isRead: n.is_read,
      readAt: n.read_at ? new Date(n.read_at) : null,
      metadata:
        n.metadata && typeof n.metadata === 'object' && !Array.isArray(n.metadata)
          ? (n.metadata as Record<string, unknown>)
          : {},
      createdAt: new Date(n.created_at),
    }));
  }

  async markNotificationRead(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    notificationId: string,
  ): Promise<void> {
    const orgId = authContext.activeOrganizationId as string;
    const { data: existing } = await supabase
      .from('mobile_notifications')
      .select('id, user_id, employee_id')
      .eq('id', notificationId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!existing) {
      throw new NotFoundError('Notification', notificationId);
    }

    const fullVis = hasFullHrVisibility(authContext);
    const empId = authContext.activeMembership?.employeeId ?? null;
    if (
      !fullVis &&
      existing.user_id !== authContext.user.id &&
      (!empId || existing.employee_id !== empId)
    ) {
      throw new ForbiddenError('Cannot mark another user’s notification read');
    }

    await supabase
      .from('mobile_notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', notificationId)
      .eq('organization_id', orgId);
  }
}
