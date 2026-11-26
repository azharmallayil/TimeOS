import type { ParsedAttendanceTransaction, ParsedCommandResult } from '@timeos/device-adapters';
import type { DeviceCommandType, DeviceProtocol } from '@timeos/shared';

export interface GatewayDeviceRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  serialNumber: string;
  protocol: DeviceProtocol;
  timezone: string;
  connectionStatus: string;
  activeStatus: string;
  isActive: boolean;
  lastStamp: string | null;
  lastOpStamp: string | null;
  lastSeenAt: Date | null;
  offlineThresholdSeconds: number;
}

export interface GatewayCredentialRecord {
  id: string;
  authScheme: string;
  secretHash: string;
  encryptedSecret: string | null;
  status: string;
  lastNonce: string | null;
  expiresAt: Date | null;
}

export interface QueuedCommandRecord {
  id: string;
  organizationId: string;
  deviceId: string;
  commandSeq: number;
  commandType: DeviceCommandType;
  commandPayload: string;
}

export interface IngestTransactionsResult {
  insertedCount: number;
  deduplicatedCount: number;
}

export interface GatewayRepository {
  findDeviceBySerial(serialNumber: string): Promise<{
    device: GatewayDeviceRecord;
    credential: GatewayCredentialRecord | null;
  } | null>;

  touchDeviceSeen(params: {
    deviceId: string;
    ipAddress: string | null;
    firmwareVersion?: string | null;
    lastStamp?: string | null;
    lastOpStamp?: string | null;
    capabilities?: Record<string, string>;
    markSynced?: boolean;
    markHeartbeat?: boolean;
    seenAt?: Date;
  }): Promise<void>;

  recordCredentialUse(credentialId: string, nonce: string | null, usedAt?: Date): Promise<void>;

  recordHeartbeat(params: {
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
  }): Promise<void>;

  createSyncJob(params: {
    organizationId: string;
    deviceId: string;
    jobType: 'attlog_push' | 'userinfo_sync' | 'options_sync' | 'heartbeat_sweep' | 'manual_sync';
    recordsReceived: number;
    metadata?: Record<string, unknown>;
  }): Promise<string>;

  completeSyncJob(params: {
    jobId: string;
    status: 'completed' | 'partial' | 'failed';
    recordsInserted: number;
    recordsDeduplicated: number;
    recordsFailed: number;
    errorMessage?: string | null;
  }): Promise<void>;

  appendSyncLog(params: {
    organizationId: string | null;
    deviceId: string | null;
    syncJobId?: string | null;
    serialNumber?: string | null;
    level: 'info' | 'warn' | 'error';
    direction: 'inbound' | 'outbound' | 'internal';
    endpoint: string;
    message: string;
    details?: Record<string, unknown>;
  }): Promise<void>;

  ingestRawTransactions(params: {
    organizationId: string;
    deviceId: string;
    transactions: ParsedAttendanceTransaction[];
  }): Promise<IngestTransactionsResult>;

  popPendingCommands(
    deviceId: string,
    organizationId: string,
    limit?: number,
  ): Promise<QueuedCommandRecord[]>;

  recordCommandResults(params: {
    organizationId: string;
    deviceId: string;
    results: ParsedCommandResult[];
  }): Promise<void>;

  markStaleDevicesOffline(now?: Date): Promise<number>;
}
