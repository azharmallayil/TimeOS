import type { Json, TablesInsert, TablesUpdate, TypedSupabaseClient } from '@timeos/database';
import type { ParsedAttendanceTransaction, ParsedCommandResult } from '@timeos/device-adapters';
import type { DeviceCommandType, DeviceProtocol } from '@timeos/shared';
import type {
  GatewayCredentialRecord,
  GatewayDeviceRecord,
  GatewayRepository,
  IngestTransactionsResult,
  QueuedCommandRecord,
} from './gateway-repository';

export class SupabaseGatewayRepository implements GatewayRepository {
  constructor(private readonly supabase: TypedSupabaseClient) {}

  async findDeviceBySerial(serialNumber: string): Promise<{
    device: GatewayDeviceRecord;
    credential: GatewayCredentialRecord | null;
  } | null> {
    const { data: dev, error: devErr } = await this.supabase
      .from('devices')
      .select(
        'id, organization_id, branch_id, device_serial_number, protocol, timezone, connection_status, active_status, is_active, last_stamp, last_op_stamp, last_seen_at, offline_threshold_seconds',
      )
      .eq('device_serial_number', serialNumber)
      .maybeSingle();

    if (devErr) {
      throw new Error(`Device lookup failed: ${devErr.message}`);
    }
    if (!dev) {
      return null;
    }

    const { data: cred, error: credErr } = await this.supabase
      .from('device_credentials')
      .select('id, auth_scheme, secret_hash, encrypted_secret, status, last_nonce, expires_at')
      .eq('device_id', dev.id)
      .eq('status', 'active')
      .order('credential_version', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (credErr) {
      throw new Error(`Credential lookup failed: ${credErr.message}`);
    }

    return {
      device: {
        id: dev.id,
        organizationId: dev.organization_id,
        branchId: dev.branch_id,
        serialNumber: dev.device_serial_number,
        protocol: dev.protocol as DeviceProtocol,
        timezone: dev.timezone,
        connectionStatus: dev.connection_status,
        activeStatus: dev.active_status,
        isActive: dev.is_active,
        lastStamp: dev.last_stamp,
        lastOpStamp: dev.last_op_stamp,
        lastSeenAt: dev.last_seen_at ? new Date(dev.last_seen_at) : null,
        offlineThresholdSeconds: dev.offline_threshold_seconds,
      },
      credential: cred
        ? {
            id: cred.id,
            authScheme: cred.auth_scheme,
            secretHash: cred.secret_hash,
            encryptedSecret: cred.encrypted_secret,
            status: cred.status,
            lastNonce: cred.last_nonce,
            expiresAt: cred.expires_at ? new Date(cred.expires_at) : null,
          }
        : null,
    };
  }

  async touchDeviceSeen(params: {
    deviceId: string;
    ipAddress: string | null;
    firmwareVersion?: string | null;
    lastStamp?: string | null;
    lastOpStamp?: string | null;
    capabilities?: Record<string, string>;
    markSynced?: boolean;
    markHeartbeat?: boolean;
    seenAt?: Date;
  }): Promise<void> {
    const nowIso = (params.seenAt ?? new Date()).toISOString();
    const updates: TablesUpdate<'devices'> = {
      last_seen_at: nowIso,
      connection_status: 'online',
    };
    if (params.ipAddress) updates.last_ip_address = params.ipAddress;
    if (params.firmwareVersion) updates.firmware_version = params.firmwareVersion;
    if (params.lastStamp) updates.last_stamp = params.lastStamp;
    if (params.lastOpStamp) updates.last_op_stamp = params.lastOpStamp;
    if (params.capabilities && Object.keys(params.capabilities).length > 0) {
      updates.capabilities = params.capabilities as Json;
    }
    if (params.markSynced) updates.last_sync_at = nowIso;
    if (params.markHeartbeat) updates.last_heartbeat_at = nowIso;

    const { error } = await this.supabase
      .from('devices')
      .update(updates)
      .eq('id', params.deviceId);
    if (error) {
      throw new Error(`Failed to update device status: ${error.message}`);
    }
  }

  async recordCredentialUse(
    credentialId: string,
    nonce: string | null,
    usedAt: Date = new Date(),
  ): Promise<void> {
    const { error } = await this.supabase
      .from('device_credentials')
      .update({
        last_used_at: usedAt.toISOString(),
        ...(nonce ? { last_nonce: nonce } : {}),
      })
      .eq('id', credentialId);

    if (error) {
      throw new Error(`Failed to update credential usage: ${error.message}`);
    }
  }

  async recordHeartbeat(params: {
    organizationId: string;
    deviceId: string;
    serialNumber: string;
    firmwareVersion: string | null;
    ipAddress: string | null;
    employeeCount: number | null;
    fingerprintCount: number | null;
    faceCount: number | null;
    transactionCount: number | null;
    payload: Record<string, unknown>;
  }): Promise<void> {
    const { error } = await this.supabase.from('device_heartbeats').insert({
      organization_id: params.organizationId,
      device_id: params.deviceId,
      device_serial_number: params.serialNumber,
      firmware_version: params.firmwareVersion,
      ip_address: params.ipAddress,
      employee_count: params.employeeCount,
      fingerprint_count: params.fingerprintCount,
      face_count: params.faceCount,
      transaction_count: params.transactionCount,
      payload: params.payload as Json,
    });

    if (error) {
      throw new Error(`Failed to persist heartbeat: ${error.message}`);
    }
  }

  async createSyncJob(params: {
    organizationId: string;
    deviceId: string;
    jobType: 'attlog_push' | 'userinfo_sync' | 'options_sync' | 'heartbeat_sweep' | 'manual_sync';
    recordsReceived: number;
    metadata?: Record<string, unknown>;
  }): Promise<string> {
    const { data, error } = await this.supabase
      .from('device_sync_jobs')
      .insert({
        organization_id: params.organizationId,
        device_id: params.deviceId,
        job_type: params.jobType,
        status: 'running',
        started_at: new Date().toISOString(),
        records_received: params.recordsReceived,
        metadata: (params.metadata ?? {}) as Json,
      })
      .select('id')
      .single();

    if (error) {
      throw new Error(`Failed to create sync job: ${error.message}`);
    }
    return data.id;
  }

  async completeSyncJob(params: {
    jobId: string;
    status: 'completed' | 'partial' | 'failed';
    recordsInserted: number;
    recordsDeduplicated: number;
    recordsFailed: number;
    errorMessage?: string | null;
  }): Promise<void> {
    const { error } = await this.supabase
      .from('device_sync_jobs')
      .update({
        status: params.status,
        completed_at: new Date().toISOString(),
        records_inserted: params.recordsInserted,
        records_deduplicated: params.recordsDeduplicated,
        records_failed: params.recordsFailed,
        error_message: params.errorMessage ?? null,
      })
      .eq('id', params.jobId);

    if (error) {
      throw new Error(`Failed to complete sync job: ${error.message}`);
    }
  }

  async appendSyncLog(params: {
    organizationId: string | null;
    deviceId: string | null;
    syncJobId?: string | null;
    serialNumber?: string | null;
    level: 'info' | 'warn' | 'error';
    direction: 'inbound' | 'outbound' | 'internal';
    endpoint: string;
    message: string;
    details?: Record<string, unknown>;
  }): Promise<void> {
    const { error } = await this.supabase.from('device_sync_logs').insert({
      organization_id: params.organizationId,
      device_id: params.deviceId,
      sync_job_id: params.syncJobId ?? null,
      device_serial_number: params.serialNumber ?? null,
      level: params.level,
      direction: params.direction,
      endpoint: params.endpoint,
      message: params.message,
      details: (params.details ?? {}) as Json,
    });

    if (error) {
      throw new Error(`Failed to write device sync log: ${error.message}`);
    }
  }

  async ingestRawTransactions(params: {
    organizationId: string;
    deviceId: string;
    transactions: ParsedAttendanceTransaction[];
  }): Promise<IngestTransactionsResult> {
    if (params.transactions.length === 0) {
      return { insertedCount: 0, deduplicatedCount: 0 };
    }

    const pins = Array.from(
      new Set(params.transactions.map((t) => t.employeeDeviceIdentifier)),
    );
    const { data: mappings, error: mapErr } = await this.supabase
      .from('device_employee_mappings')
      .select('employee_id, device_employee_identifier')
      .eq('device_id', params.deviceId)
      .in('device_employee_identifier', pins);

    if (mapErr) {
      throw new Error(`Failed to resolve device employee mappings: ${mapErr.message}`);
    }

    const pinToEmployeeId = new Map<string, string>();
    for (const row of mappings ?? []) {
      pinToEmployeeId.set(row.device_employee_identifier, row.employee_id);
    }

    let insertedCount = 0;
    let deduplicatedCount = 0;

    for (const tx of params.transactions) {
      const insertRow: TablesInsert<'device_raw_transactions'> = {
        organization_id: params.organizationId,
        device_id: params.deviceId,
        device_serial_number: tx.serialNumber,
        employee_device_identifier: tx.employeeDeviceIdentifier,
        employee_id: pinToEmployeeId.get(tx.employeeDeviceIdentifier) ?? null,
        device_timestamp_raw: tx.deviceTimestampRaw,
        device_timestamp_utc: tx.deviceTimestampUtc.toISOString(),
        device_timezone: tx.deviceTimezone,
        punch_type: tx.punchType,
        punch_state_raw: tx.punchStateRaw,
        verification_mode: tx.verificationMode,
        verify_mode_raw: tx.verifyModeRaw,
        work_code: tx.workCode,
        device_transaction_id: tx.deviceTransactionId,
        payload_hash: tx.payloadHash,
        raw_payload: tx.rawPayload,
        processing_status: 'pending',
      };

      const { error } = await this.supabase.from('device_raw_transactions').insert(insertRow);
      if (!error) {
        insertedCount += 1;
      } else if (error.code === '23505') {
        deduplicatedCount += 1;
      } else {
        throw new Error(`Failed to insert raw transaction: ${error.message}`);
      }
    }

    return { insertedCount, deduplicatedCount };
  }

  async popPendingCommands(
    deviceId: string,
    organizationId: string,
    limit = 20,
  ): Promise<QueuedCommandRecord[]> {
    const nowIso = new Date().toISOString();
    const { data, error } = await this.supabase
      .from('device_commands')
      .select('id, organization_id, device_id, command_seq, command_type, command_payload')
      .eq('device_id', deviceId)
      .eq('organization_id', organizationId)
      .eq('status', 'pending')
      .gt('expires_at', nowIso)
      .order('command_seq', { ascending: true })
      .limit(limit);

    if (error) {
      throw new Error(`Failed to load pending device commands: ${error.message}`);
    }

    const rows = data ?? [];
    if (rows.length > 0) {
      const ids = rows.map((r) => r.id);
      const { error: updErr } = await this.supabase
        .from('device_commands')
        .update({
          status: 'dispatched',
          dispatched_at: nowIso,
        })
        .in('id', ids)
        .eq('status', 'pending');
      if (updErr) {
        throw new Error(`Failed to mark commands dispatched: ${updErr.message}`);
      }
    }

    return rows.map((r) => ({
      id: r.id,
      organizationId: r.organization_id,
      deviceId: r.device_id,
      commandSeq: r.command_seq,
      commandType: r.command_type as DeviceCommandType,
      commandPayload: r.command_payload,
    }));
  }

  async recordCommandResults(params: {
    organizationId: string;
    deviceId: string;
    results: ParsedCommandResult[];
  }): Promise<void> {
    const nowIso = new Date().toISOString();
    for (const res of params.results) {
      const { data: cmd } = await this.supabase
        .from('device_commands')
        .select('id')
        .eq('device_id', params.deviceId)
        .eq('organization_id', params.organizationId)
        .eq('command_seq', res.commandSeq)
        .maybeSingle();

      if (!cmd) {
        await this.appendSyncLog({
          organizationId: params.organizationId,
          deviceId: params.deviceId,
          level: 'warn',
          direction: 'inbound',
          endpoint: '/iclock/devicecmd',
          message: `Received receipt for unknown command sequence ID=${res.commandSeq}`,
          details: { returnCode: res.returnCode },
        });
        continue;
      }

      const { error: resErr } = await this.supabase.from('device_command_results').insert({
        organization_id: params.organizationId,
        device_id: params.deviceId,
        command_id: cmd.id,
        command_seq: res.commandSeq,
        return_code: res.returnCode,
        cmd_return: res.cmdReturn,
        raw_response: res.rawResponse,
      });

      if (resErr) {
        throw new Error(`Failed to persist command result: ${resErr.message}`);
      }

      const nextStatus = res.returnCode === 0 ? 'acknowledged' : 'failed';
      const { error: cmdUpdErr } = await this.supabase
        .from('device_commands')
        .update({
          status: nextStatus,
          acknowledged_at: nowIso,
        })
        .eq('id', cmd.id);

      if (cmdUpdErr) {
        throw new Error(`Failed to update command acknowledgement state: ${cmdUpdErr.message}`);
      }
    }
  }

  async markStaleDevicesOffline(now: Date = new Date()): Promise<number> {
    const { data, error } = await this.supabase
      .from('devices')
      .select('id, organization_id, device_serial_number, last_seen_at, offline_threshold_seconds')
      .eq('connection_status', 'online')
      .eq('is_active', true);

    if (error) {
      throw new Error(`Offline monitor sweep query failed: ${error.message}`);
    }

    let offlineCount = 0;
    const nowMs = now.getTime();
    for (const dev of data ?? []) {
      const seenMs = dev.last_seen_at ? new Date(dev.last_seen_at).getTime() : 0;
      const thresholdMs = dev.offline_threshold_seconds * 1000;
      if (nowMs - seenMs > thresholdMs) {
        const { error: updErr } = await this.supabase
          .from('devices')
          .update({ connection_status: 'offline' })
          .eq('id', dev.id);
        if (!updErr) {
          offlineCount += 1;
          await this.appendSyncLog({
            organizationId: dev.organization_id,
            deviceId: dev.id,
            serialNumber: dev.device_serial_number,
            level: 'warn',
            direction: 'internal',
            endpoint: 'heartbeat_monitor',
            message: `Device ${dev.device_serial_number} marked offline after exceeding ${dev.offline_threshold_seconds}s silence`,
          });
        }
      }
    }

    return offlineCount;
  }
}
