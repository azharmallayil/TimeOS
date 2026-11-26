import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Json, TablesUpdate, TypedSupabaseClient } from '@timeos/database';
import {
  ZktecoAdmsAdapter,
  encryptDeviceSecret,
  generateDeviceCredential,
} from '@timeos/device-adapters';
import {
  AppError,
  DuplicateError,
  ForbiddenError,
  NotFoundError,
  OrganizationIsolationError,
  ValidationError,
  type AuthContext,
  type Device,
  type DeviceCommand,
  type DeviceCommandStatus,
  type DeviceCommandType,
  type DeviceConnectionType,
  type DeviceActiveStatus,
  type DeviceCredentialSummary,
  type DeviceHeartbeat,
  type DeviceModel,
  type DeviceProtocol,
  type DeviceRawTransaction,
  type DeviceStatus,
  type DeviceSyncLog,
  type DeviceType,
} from '@timeos/shared';
import {
  uuidSchema,
  type CreateDeviceCommandInput,
  type PaginationInput,
  type RegisterDeviceInput,
  type RotateDeviceCredentialInput,
  type SyncEmployeesToDeviceInput,
  type UpdateDeviceInput,
} from '@timeos/validation';
import { AuditService } from '../audit/audit.service';
import { SubscriptionEnforcementService } from '../platform/subscription-enforcement.service';

export interface DeviceListQuery extends PaginationInput {
  q?: string;
  protocol?: DeviceProtocol;
  branchId?: string;
  status?: DeviceStatus;
}

export interface RawTransactionsQuery extends PaginationInput {
  deviceId?: string;
  branchId?: string;
  q?: string;
}

const DEVICE_SELECT =
  'id, organization_id, branch_id, location_id, device_model_id, device_serial_number, device_name, model, device_type, firmware_version, protocol, connection_type, last_seen_at, last_sync_at, last_heartbeat_at, last_ip_address, connection_status, capabilities, timezone, active_status, is_active, created_at, updated_at';

function mapDeviceRow(row: {
  id: string;
  organization_id: string;
  branch_id: string | null;
  location_id: string | null;
  device_model_id: string | null;
  device_serial_number: string;
  device_name: string;
  model: string;
  device_type: string;
  firmware_version: string | null;
  protocol: string;
  connection_type: string;
  last_seen_at: string | null;
  last_sync_at: string | null;
  last_heartbeat_at: string | null;
  last_ip_address: string | null;
  connection_status: string;
  capabilities: Json;
  timezone: string;
  active_status: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}): Device {
  return {
    id: row.id,
    organizationId: row.organization_id,
    branchId: row.branch_id,
    locationId: row.location_id,
    deviceModelId: row.device_model_id,
    serialNumber: row.device_serial_number,
    name: row.device_name,
    type: row.device_type as DeviceType,
    protocol: row.protocol as DeviceProtocol,
    connectionType: row.connection_type as DeviceConnectionType,
    model: row.model,
    firmwareVersion: row.firmware_version,
    connectionStatus: row.connection_status as DeviceStatus,
    ipAddress: row.last_ip_address,
    timezone: row.timezone,
    capabilities:
      row.capabilities && typeof row.capabilities === 'object' && !Array.isArray(row.capabilities)
        ? (row.capabilities as Record<string, unknown>)
        : {},
    lastSeenAt: row.last_seen_at ? new Date(row.last_seen_at) : null,
    lastSyncAt: row.last_sync_at ? new Date(row.last_sync_at) : null,
    lastHeartbeatAt: row.last_heartbeat_at ? new Date(row.last_heartbeat_at) : null,
    activeStatus: row.active_status as DeviceActiveStatus,
    isActive: row.is_active,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

@Injectable()
export class DevicesService {
  private readonly admsAdapter = new ZktecoAdmsAdapter();
  private readonly encryptionKey: string | undefined;

  constructor(
    private readonly auditService: AuditService,
    private readonly configService: ConfigService,
    @Optional() private readonly subscriptionEnforcement?: SubscriptionEnforcementService,
  ) {
    this.encryptionKey =
      this.configService.get<string>('DEVICE_CREDENTIAL_ENCRYPTION_KEY') ??
      this.configService.get<string>('ADMS_GATEWAY_INTERNAL_SECRET');
  }

  private assertBranchAccess(authContext: AuthContext, branchId: string | null | undefined): void {
    const membership = authContext.activeMembership;
    if (!membership || membership.branchScopeMode !== 'assigned') {
      return;
    }
    if (!branchId || !membership.branchIds.includes(branchId)) {
      throw new ForbiddenError('Access denied for the specified branch scope');
    }
  }

  private async verifyOrgBranchAndLocation(
    supabase: TypedSupabaseClient,
    organizationId: string,
    branchId?: string | null,
    locationId?: string | null,
  ): Promise<void> {
    if (branchId) {
      const { data } = await supabase
        .from('branches')
        .select('id')
        .eq('id', branchId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (!data) {
        throw new OrganizationIsolationError();
      }
    }
    if (locationId) {
      const { data } = await supabase
        .from('locations')
        .select('id')
        .eq('id', locationId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (!data) {
        throw new OrganizationIsolationError();
      }
    }
  }

  async listModels(supabase: TypedSupabaseClient): Promise<DeviceModel[]> {
    const { data, error } = await supabase
      .from('device_models')
      .select(
        'id, vendor, model_code, display_name, device_type, supported_protocols, push_version, max_users, max_logs, supports_photo, supports_biometric_sync, limitations, is_active',
      )
      .eq('is_active', true)
      .order('vendor', { ascending: true })
      .order('display_name', { ascending: true });

    if (error) {
      throw new AppError(error.message, 'DEVICE_MODELS_QUERY_ERROR', 500);
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      vendor: row.vendor,
      modelCode: row.model_code,
      displayName: row.display_name,
      deviceType: row.device_type as DeviceType,
      supportedProtocols: row.supported_protocols as DeviceProtocol[],
      pushVersion: row.push_version,
      maxUsers: row.max_users,
      maxLogs: row.max_logs,
      supportsPhoto: row.supports_photo,
      supportsBiometricSync: row.supports_biometric_sync,
      limitations: row.limitations,
      isActive: row.is_active,
    }));
  }

  async listDevices(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    query: DeviceListQuery,
  ): Promise<{ items: Device[]; total: number; page: number; limit: number }> {
    const organizationId = authContext.activeOrganizationId as string;
    const membership = authContext.activeMembership!;

    if (query.branchId) {
      this.assertBranchAccess(authContext, query.branchId);
    }

    if (membership.branchScopeMode === 'assigned' && membership.branchIds.length === 0) {
      return { items: [], total: 0, page: query.page, limit: query.limit };
    }

    let dbQuery = supabase
      .from('devices')
      .select(DEVICE_SELECT, { count: 'exact' })
      .eq('organization_id', organizationId);

    if (membership.branchScopeMode === 'assigned') {
      dbQuery = dbQuery.in('branch_id', membership.branchIds);
    }
    if (query.branchId) dbQuery = dbQuery.eq('branch_id', query.branchId);
    if (query.protocol) dbQuery = dbQuery.eq('protocol', query.protocol);
    if (query.status) dbQuery = dbQuery.eq('connection_status', query.status);
    if (query.q) {
      const clean = query.q.replace(/[,()*%]/g, '').trim();
      if (clean) {
        const pattern = `%${clean}%`;
        dbQuery = dbQuery.or(
          `device_name.ilike.${pattern},device_serial_number.ilike.${pattern},model.ilike.${pattern}`,
        );
      }
    }

    const from = (query.page - 1) * query.limit;
    const to = from + query.limit - 1;
    const { data, error, count } = await dbQuery
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      throw new AppError(error.message, 'DEVICE_QUERY_ERROR', 500);
    }

    const items = (data ?? []).map(mapDeviceRow);
    return {
      items,
      total: count ?? items.length,
      page: query.page,
      limit: query.limit,
    };
  }

  async getDevice(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    deviceId: string,
  ): Promise<Device & { credentials: DeviceCredentialSummary[] }> {
    if (!uuidSchema.safeParse(deviceId).success) {
      throw new ValidationError('Invalid device ID format');
    }

    const organizationId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('devices')
      .select(DEVICE_SELECT)
      .eq('id', deviceId)
      .eq('organization_id', organizationId)
      .maybeSingle();

    if (error) {
      throw new AppError(error.message, 'DEVICE_QUERY_ERROR', 500);
    }
    if (!data) {
      throw new NotFoundError('Device', deviceId);
    }

    this.assertBranchAccess(authContext, data.branch_id);

    const credentials: DeviceCredentialSummary[] = [];
    if (authContext.permissions.includes('devices.manage')) {
      const { data: credRows, error: credErr } = await supabase
        .from('device_credentials')
        .select(
          'id, device_id, auth_scheme, credential_version, credential_prefix, status, last_used_at, rotated_at, expires_at, created_at',
        )
        .eq('device_id', deviceId)
        .eq('organization_id', organizationId)
        .order('credential_version', { ascending: false });

      if (credErr) {
        throw new AppError(credErr.message, 'CREDENTIAL_QUERY_ERROR', 500);
      }

      for (const c of credRows ?? []) {
        credentials.push({
          id: c.id,
          deviceId: c.device_id,
          authScheme: c.auth_scheme as DeviceCredentialSummary['authScheme'],
          credentialVersion: c.credential_version,
          credentialPrefix: c.credential_prefix,
          status: c.status as DeviceCredentialSummary['status'],
          lastUsedAt: c.last_used_at ? new Date(c.last_used_at) : null,
          rotatedAt: c.rotated_at ? new Date(c.rotated_at) : null,
          expiresAt: c.expires_at ? new Date(c.expires_at) : null,
          createdAt: new Date(c.created_at),
        });
      }
    }

    return {
      ...mapDeviceRow(data),
      credentials,
    };
  }

  async registerDevice(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: RegisterDeviceInput,
  ): Promise<{
    device: Device;
    issuedSecret: string;
    credential: DeviceCredentialSummary;
  }> {
    const organizationId = authContext.activeOrganizationId as string;
    this.assertBranchAccess(authContext, input.branchId);
    if (this.subscriptionEnforcement) {
      await this.subscriptionEnforcement.assertModuleAccess(
        supabase,
        organizationId,
        input.protocol === 'mobile_sdk' ? 'mobileAttendance' : 'biometricAttendance',
      );
      await this.subscriptionEnforcement.assertWithinQuota(supabase, organizationId, 'devices', 1);
    }
    await this.verifyOrgBranchAndLocation(
      supabase,
      organizationId,
      input.branchId,
      input.locationId,
    );

    const { data: modelRow } = await supabase
      .from('device_models')
      .select('id')
      .eq('model_code', input.model)
      .maybeSingle();

    const connectionType: DeviceConnectionType =
      input.protocol === 'tcp_connector'
        ? 'tcp_site_connector'
        : input.protocol === 'mobile_sdk'
          ? 'mobile_api'
          : 'https_push';

    const { data: created, error } = await supabase
      .from('devices')
      .insert({
        organization_id: organizationId,
        branch_id: input.branchId ?? null,
        location_id: input.locationId ?? null,
        device_model_id: modelRow?.id ?? null,
        device_serial_number: input.serialNumber,
        device_name: input.name,
        model: input.model,
        device_type: input.type,
        protocol: input.protocol,
        connection_type: connectionType,
        connection_status: 'pending_registration',
        timezone: input.timezone,
        heartbeat_interval_seconds: input.heartbeatIntervalSeconds,
        offline_threshold_seconds: input.offlineThresholdSeconds,
        capabilities: input.locationDescription
          ? ({ locationDescription: input.locationDescription } as Json)
          : ({} as Json),
        registered_by: authContext.user.id,
      })
      .select(DEVICE_SELECT)
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new DuplicateError('Device', 'serialNumber');
      }
      throw new ValidationError(error.message);
    }

    const generated = generateDeviceCredential();
    const authScheme =
      input.protocol === 'tcp_connector' ? 'site_connector_key' : 'bearer_token';
    const encryptedSecret = this.encryptionKey
      ? encryptDeviceSecret(generated.rawSecret, this.encryptionKey)
      : null;

    const { data: credRow, error: credErr } = await supabase
      .from('device_credentials')
      .insert({
        organization_id: organizationId,
        device_id: created.id,
        auth_scheme: authScheme,
        credential_version: 1,
        credential_prefix: generated.credentialPrefix,
        secret_hash: generated.secretHash,
        encrypted_secret: encryptedSecret,
        status: 'active',
        created_by: authContext.user.id,
      })
      .select(
        'id, device_id, auth_scheme, credential_version, credential_prefix, status, last_used_at, rotated_at, expires_at, created_at',
      )
      .single();

    if (credErr) {
      throw new AppError(`Failed to provision device credential: ${credErr.message}`, 'CREDENTIAL_ERROR', 500);
    }

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'device.registered',
      entityType: 'device',
      entityId: created.id,
      metadata: {
        serialNumber: created.device_serial_number,
        protocol: created.protocol,
        model: created.model,
      },
    });

    return {
      device: mapDeviceRow(created),
      issuedSecret: generated.rawSecret,
      credential: {
        id: credRow.id,
        deviceId: credRow.device_id,
        authScheme: credRow.auth_scheme as DeviceCredentialSummary['authScheme'],
        credentialVersion: credRow.credential_version,
        credentialPrefix: credRow.credential_prefix,
        status: credRow.status as DeviceCredentialSummary['status'],
        lastUsedAt: null,
        rotatedAt: null,
        expiresAt: null,
        createdAt: new Date(credRow.created_at),
      },
    };
  }

  async updateDevice(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    deviceId: string,
    input: UpdateDeviceInput,
  ): Promise<Device> {
    const organizationId = authContext.activeOrganizationId as string;
    const existing = await this.getDevice(supabase, authContext, deviceId);

    if (input.branchId !== undefined && input.branchId !== existing.branchId) {
      this.assertBranchAccess(authContext, input.branchId);
    }

    await this.verifyOrgBranchAndLocation(
      supabase,
      organizationId,
      input.branchId,
      input.locationId,
    );

    const updates: TablesUpdate<'devices'> = {};
    if (input.name !== undefined) updates.device_name = input.name;
    if (input.branchId !== undefined) updates.branch_id = input.branchId;
    if (input.locationId !== undefined) updates.location_id = input.locationId;
    if (input.timezone !== undefined) updates.timezone = input.timezone;
    if (input.heartbeatIntervalSeconds !== undefined) {
      updates.heartbeat_interval_seconds = input.heartbeatIntervalSeconds;
    }
    if (input.offlineThresholdSeconds !== undefined) {
      updates.offline_threshold_seconds = input.offlineThresholdSeconds;
    }
    if (input.activeStatus !== undefined) {
      updates.active_status = input.activeStatus;
      updates.is_active = input.activeStatus === 'active';
    }
    if (input.isActive !== undefined) {
      updates.is_active = input.isActive;
      updates.active_status = input.isActive ? 'active' : 'inactive';
    }

    if (Object.keys(updates).length === 0) {
      return existing;
    }

    const { data, error } = await supabase
      .from('devices')
      .update(updates)
      .eq('id', deviceId)
      .eq('organization_id', organizationId)
      .select(DEVICE_SELECT)
      .single();

    if (error) {
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'device.updated',
      entityType: 'device',
      entityId: deviceId,
      metadata: { fields: Object.keys(updates) },
    });

    return mapDeviceRow(data);
  }

  async rotateCredential(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    deviceId: string,
    input: RotateDeviceCredentialInput,
  ): Promise<{ issuedSecret: string; credential: DeviceCredentialSummary }> {
    const organizationId = authContext.activeOrganizationId as string;
    const device = await this.getDevice(supabase, authContext, deviceId);

    const latestVersion = device.credentials.reduce(
      (max, c) => Math.max(max, c.credentialVersion),
      0,
    );
    const nextVersion = latestVersion + 1;
    const nowIso = new Date().toISOString();

    const revokeUpdate: TablesUpdate<'device_credentials'> = {
      status: 'rotated',
      rotated_at: nowIso,
    };
    const { error: revokeErr } = await supabase
      .from('device_credentials')
      .update(revokeUpdate)
      .eq('device_id', deviceId)
      .eq('organization_id', organizationId)
      .eq('status', 'active');

    if (revokeErr) {
      throw new AppError(revokeErr.message, 'CREDENTIAL_ROTATION_ERROR', 500);
    }

    const generated = generateDeviceCredential();
    const authScheme =
      input.authScheme ??
      device.credentials[0]?.authScheme ??
      (device.protocol === 'tcp_connector' ? 'site_connector_key' : 'bearer_token');
    const encryptedSecret = this.encryptionKey
      ? encryptDeviceSecret(generated.rawSecret, this.encryptionKey)
      : null;

    const { data: credRow, error: insErr } = await supabase
      .from('device_credentials')
      .insert({
        organization_id: organizationId,
        device_id: deviceId,
        auth_scheme: authScheme,
        credential_version: nextVersion,
        credential_prefix: generated.credentialPrefix,
        secret_hash: generated.secretHash,
        encrypted_secret: encryptedSecret,
        status: 'active',
        created_by: authContext.user.id,
      })
      .select(
        'id, device_id, auth_scheme, credential_version, credential_prefix, status, last_used_at, rotated_at, expires_at, created_at',
      )
      .single();

    if (insErr) {
      throw new AppError(insErr.message, 'CREDENTIAL_ROTATION_ERROR', 500);
    }

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'device.credential_rotated',
      entityType: 'device_credential',
      entityId: credRow.id,
      metadata: { deviceId, credentialVersion: nextVersion },
    });

    return {
      issuedSecret: generated.rawSecret,
      credential: {
        id: credRow.id,
        deviceId: credRow.device_id,
        authScheme: credRow.auth_scheme as DeviceCredentialSummary['authScheme'],
        credentialVersion: credRow.credential_version,
        credentialPrefix: credRow.credential_prefix,
        status: credRow.status as DeviceCredentialSummary['status'],
        lastUsedAt: null,
        rotatedAt: null,
        expiresAt: null,
        createdAt: new Date(credRow.created_at),
      },
    };
  }

  async listHeartbeats(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    deviceId: string,
  ): Promise<DeviceHeartbeat[]> {
    const device = await this.getDevice(supabase, authContext, deviceId);
    const { data, error } = await supabase
      .from('device_heartbeats')
      .select(
        'id, device_id, organization_id, device_serial_number, received_at, firmware_version, employee_count, fingerprint_count, face_count, transaction_count, ip_address',
      )
      .eq('device_id', device.id)
      .eq('organization_id', device.organizationId)
      .order('received_at', { ascending: false })
      .limit(25);

    if (error) {
      throw new AppError(error.message, 'HEARTBEAT_QUERY_ERROR', 500);
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      deviceId: row.device_id,
      organizationId: row.organization_id,
      serialNumber: row.device_serial_number,
      timestamp: new Date(row.received_at),
      firmwareVersion: row.firmware_version,
      employeeCount: row.employee_count,
      fingerprintCount: row.fingerprint_count,
      faceCount: row.face_count,
      transactionCount: row.transaction_count,
      ipAddress: row.ip_address,
    }));
  }

  async listSyncLogs(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    deviceId: string,
  ): Promise<DeviceSyncLog[]> {
    const device = await this.getDevice(supabase, authContext, deviceId);
    const { data, error } = await supabase
      .from('device_sync_logs')
      .select(
        'id, organization_id, device_id, device_serial_number, level, direction, endpoint, message, details, created_at',
      )
      .eq('device_id', device.id)
      .eq('organization_id', device.organizationId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      throw new AppError(error.message, 'SYNC_LOG_QUERY_ERROR', 500);
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      deviceId: row.device_id,
      deviceSerialNumber: row.device_serial_number,
      level: row.level as DeviceSyncLog['level'],
      direction: row.direction as DeviceSyncLog['direction'],
      endpoint: row.endpoint,
      message: row.message,
      details:
        row.details && typeof row.details === 'object' && !Array.isArray(row.details)
          ? (row.details as Record<string, unknown>)
          : {},
      createdAt: new Date(row.created_at),
    }));
  }

  async listCommands(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    deviceId: string,
  ): Promise<DeviceCommand[]> {
    const device = await this.getDevice(supabase, authContext, deviceId);
    const { data, error } = await supabase
      .from('device_commands')
      .select(
        'id, organization_id, device_id, command_seq, command_type, command_payload, status, dispatched_at, acknowledged_at, expires_at, retry_count, created_at',
      )
      .eq('device_id', device.id)
      .eq('organization_id', device.organizationId)
      .order('command_seq', { ascending: false })
      .limit(50);

    if (error) {
      throw new AppError(error.message, 'COMMAND_QUERY_ERROR', 500);
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      deviceId: row.device_id,
      commandSeq: row.command_seq,
      commandType: row.command_type as DeviceCommandType,
      commandPayload: row.command_payload,
      status: row.status as DeviceCommandStatus,
      dispatchedAt: row.dispatched_at ? new Date(row.dispatched_at) : null,
      acknowledgedAt: row.acknowledged_at ? new Date(row.acknowledged_at) : null,
      expiresAt: new Date(row.expires_at),
      retryCount: row.retry_count,
      createdAt: new Date(row.created_at),
    }));
  }

  async queueCommand(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    deviceId: string,
    input: CreateDeviceCommandInput,
  ): Promise<DeviceCommand> {
    const device = await this.getDevice(supabase, authContext, deviceId);

    // Enforces documented command syntax & blocks biometric template transfer commands
    this.admsAdapter.formatCommandLine(0, input.commandType, input.commandPayload);

    const { data, error } = await supabase
      .from('device_commands')
      .insert({
        organization_id: device.organizationId,
        device_id: device.id,
        command_type: input.commandType,
        command_payload: input.commandPayload,
        status: 'pending',
        issued_by: authContext.user.id,
      })
      .select(
        'id, organization_id, device_id, command_seq, command_type, command_payload, status, dispatched_at, acknowledged_at, expires_at, retry_count, created_at',
      )
      .single();

    if (error) {
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId: device.organizationId,
      actorUserId: authContext.user.id,
      action: 'device.command_queued',
      entityType: 'device_command',
      entityId: data.id,
      metadata: { deviceId: device.id, commandType: input.commandType, seq: data.command_seq },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      deviceId: data.device_id,
      commandSeq: data.command_seq,
      commandType: data.command_type as DeviceCommandType,
      commandPayload: data.command_payload,
      status: data.status as DeviceCommandStatus,
      dispatchedAt: null,
      acknowledgedAt: null,
      expiresAt: new Date(data.expires_at),
      retryCount: data.retry_count,
      createdAt: new Date(data.created_at),
    };
  }

  async syncEmployeesToDevice(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    deviceId: string,
    input: SyncEmployeesToDeviceInput,
  ): Promise<{ syncJobId: string; queuedCommandsCount: number }> {
    const device = await this.getDevice(supabase, authContext, deviceId);
    const uniqueEmpIds = Array.from(new Set(input.employeeIds));

    const { data: employees, error: empErr } = await supabase
      .from('employees')
      .select('id, employee_code, first_name, last_name, branch_id')
      .eq('organization_id', device.organizationId)
      .in('id', uniqueEmpIds);

    if (empErr) {
      throw new AppError(empErr.message, 'EMPLOYEE_SYNC_ERROR', 500);
    }
    if ((employees?.length ?? 0) !== uniqueEmpIds.length) {
      throw new OrganizationIsolationError();
    }

    const { data: syncJob, error: jobErr } = await supabase
      .from('device_sync_jobs')
      .insert({
        organization_id: device.organizationId,
        device_id: device.id,
        job_type: 'userinfo_sync',
        status: 'queued',
        records_received: employees.length,
        metadata: { employeeCount: employees.length },
      })
      .select('id')
      .single();

    if (jobErr) {
      throw new AppError(jobErr.message, 'SYNC_JOB_ERROR', 500);
    }

    for (const emp of employees) {
      const { error: mapErr } = await supabase.from('device_employee_mappings').upsert(
        {
          organization_id: device.organizationId,
          device_id: device.id,
          employee_id: emp.id,
          device_employee_identifier: emp.employee_code,
          sync_status: 'queued',
        },
        { onConflict: 'device_id,employee_id' },
      );

      if (mapErr) {
        throw new AppError(mapErr.message, 'EMPLOYEE_MAPPING_ERROR', 500);
      }

      const payload = this.admsAdapter.formatUserInfoPayload({
        employeeCode: emp.employee_code,
        name: `${emp.first_name} ${emp.last_name}`.trim(),
        privilege: 0,
      });

      const { error: cmdErr } = await supabase.from('device_commands').insert({
        organization_id: device.organizationId,
        device_id: device.id,
        command_type: 'UPDATE_USERINFO',
        command_payload: payload,
        status: 'pending',
        issued_by: authContext.user.id,
      });

      if (cmdErr) {
        throw new AppError(cmdErr.message, 'COMMAND_QUEUE_ERROR', 500);
      }
    }

    await this.auditService.logAction(supabase, {
      organizationId: device.organizationId,
      actorUserId: authContext.user.id,
      action: 'device.employees_sync_queued',
      entityType: 'device_sync_job',
      entityId: syncJob.id,
      metadata: { deviceId: device.id, employeeCount: employees.length },
    });

    return {
      syncJobId: syncJob.id,
      queuedCommandsCount: employees.length,
    };
  }

  async listRawTransactions(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    query: RawTransactionsQuery,
  ): Promise<{ items: DeviceRawTransaction[]; total: number; page: number; limit: number }> {
    const organizationId = authContext.activeOrganizationId as string;
    const membership = authContext.activeMembership!;

    let scopedDeviceIds: string[] | null = null;
    if (membership.branchScopeMode === 'assigned' || query.branchId) {
      if (query.branchId) {
        this.assertBranchAccess(authContext, query.branchId);
      }

      let devQuery = supabase
        .from('devices')
        .select('id')
        .eq('organization_id', organizationId);

      if (membership.branchScopeMode === 'assigned') {
        if (membership.branchIds.length === 0) {
          return { items: [], total: 0, page: query.page, limit: query.limit };
        }
        devQuery = devQuery.in('branch_id', membership.branchIds);
      }
      if (query.branchId) {
        devQuery = devQuery.eq('branch_id', query.branchId);
      }

      const { data: devs, error: devErr } = await devQuery;
      if (devErr) {
        throw new AppError(devErr.message, 'DEVICE_QUERY_ERROR', 500);
      }
      scopedDeviceIds = (devs ?? []).map((d) => d.id);
      if (scopedDeviceIds.length === 0) {
        return { items: [], total: 0, page: query.page, limit: query.limit };
      }
    }

    if (query.deviceId) {
      if (!uuidSchema.safeParse(query.deviceId).success) {
        throw new ValidationError('Invalid deviceId filter');
      }
      if (scopedDeviceIds && !scopedDeviceIds.includes(query.deviceId)) {
        throw new ForbiddenError('Access denied for device outside active branch scope');
      }
    }

    let txQuery = supabase
      .from('device_raw_transactions')
      .select(
        'id, organization_id, device_id, device_serial_number, employee_device_identifier, employee_id, device_timestamp_raw, device_timestamp_utc, device_timezone, server_received_at, punch_type, punch_state_raw, verification_mode, verify_mode_raw, work_code, device_transaction_id, payload_hash, raw_payload, processing_status',
        { count: 'exact' },
      )
      .eq('organization_id', organizationId);

    if (query.deviceId) {
      txQuery = txQuery.eq('device_id', query.deviceId);
    } else if (scopedDeviceIds) {
      txQuery = txQuery.in('device_id', scopedDeviceIds);
    }

    if (query.q) {
      const clean = query.q.replace(/[,()*%]/g, '').trim();
      if (clean) {
        const pattern = `%${clean}%`;
        txQuery = txQuery.or(
          `employee_device_identifier.ilike.${pattern},device_serial_number.ilike.${pattern}`,
        );
      }
    }

    const from = (query.page - 1) * query.limit;
    const to = from + query.limit - 1;
    const { data, error, count } = await txQuery
      .order('server_received_at', { ascending: false })
      .range(from, to);

    if (error) {
      throw new AppError(error.message, 'RAW_TX_QUERY_ERROR', 500);
    }

    const items: DeviceRawTransaction[] = (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      deviceId: row.device_id,
      deviceSerialNumber: row.device_serial_number,
      employeeDeviceIdentifier: row.employee_device_identifier,
      employeeId: row.employee_id,
      deviceTimestampRaw: row.device_timestamp_raw,
      deviceTimestampUtc: new Date(row.device_timestamp_utc),
      deviceTimezone: row.device_timezone,
      serverReceivedAt: new Date(row.server_received_at),
      punchType: row.punch_type as DeviceRawTransaction['punchType'],
      punchStateRaw: row.punch_state_raw,
      verificationMode: row.verification_mode as DeviceRawTransaction['verificationMode'],
      verifyModeRaw: row.verify_mode_raw,
      workCode: row.work_code,
      deviceTransactionId: row.device_transaction_id,
      payloadHash: row.payload_hash,
      rawPayload: row.raw_payload,
      processingStatus: row.processing_status as DeviceRawTransaction['processingStatus'],
    }));

    return {
      items,
      total: count ?? items.length,
      page: query.page,
      limit: query.limit,
    };
  }
}
