import { randomUUID } from 'node:crypto';
import type { ParsedAttendanceTransaction, ParsedCommandResult } from '@timeos/device-adapters';
import type { DeviceCommandType } from '@timeos/shared';
import type {
  GatewayCredentialRecord,
  GatewayDeviceRecord,
  GatewayRepository,
  IngestTransactionsResult,
  QueuedCommandRecord,
} from './gateway-repository';

export interface StoredRawTransaction extends ParsedAttendanceTransaction {
  id: string;
  organizationId: string;
  deviceId: string;
  employeeId: string | null;
  serverReceivedAt: Date;
}

export interface StoredHeartbeat {
  organizationId: string;
  deviceId: string;
  serialNumber: string;
  firmwareVersion: string | null;
  ipAddress: string | null;
  employeeCount: number | null;
  fingerprintCount: number | null;
  faceCount: number | null;
  transactionCount: number | null;
  receivedAt: Date;
}

export interface StoredSyncLog {
  organizationId: string | null;
  deviceId: string | null;
  serialNumber: string | null;
  level: 'info' | 'warn' | 'error';
  direction: 'inbound' | 'outbound' | 'internal';
  endpoint: string;
  message: string;
  details: Record<string, unknown>;
  createdAt: Date;
}

export interface StoredSyncJob {
  id: string;
  organizationId: string;
  deviceId: string;
  jobType: string;
  status: string;
  recordsReceived: number;
  recordsInserted: number;
  recordsDeduplicated: number;
  recordsFailed: number;
}

export class InMemoryGatewayRepository implements GatewayRepository {
  readonly devices = new Map<string, GatewayDeviceRecord>();
  readonly credentialsByDevice = new Map<string, GatewayCredentialRecord[]>();
  readonly employeeMappings = new Map<string, string>(); // `${deviceId}:${pin}` -> employeeId
  readonly transactions: StoredRawTransaction[] = [];
  readonly heartbeats: StoredHeartbeat[] = [];
  readonly syncJobs = new Map<string, StoredSyncJob>();
  readonly syncLogs: StoredSyncLog[] = [];
  readonly commands: (QueuedCommandRecord & {
    status: string;
    dispatchedAt: Date | null;
    acknowledgedAt: Date | null;
  })[] = [];
  readonly commandResults: Array<{
    organizationId: string;
    deviceId: string;
    commandSeq: number;
    returnCode: number;
    cmdReturn: string | null;
  }> = [];

  seedDevice(device: GatewayDeviceRecord, credential: GatewayCredentialRecord | null): void {
    this.devices.set(device.serialNumber, device);
    if (credential) {
      this.credentialsByDevice.set(device.id, [credential]);
    }
  }

  queueCommand(
    organizationId: string,
    deviceId: string,
    commandSeq: number,
    commandType: DeviceCommandType,
    commandPayload: string,
  ): void {
    this.commands.push({
      id: randomUUID(),
      organizationId,
      deviceId,
      commandSeq,
      commandType,
      commandPayload,
      status: 'pending',
      dispatchedAt: null,
      acknowledgedAt: null,
    });
  }

  async findDeviceBySerial(serialNumber: string) {
    const device = this.devices.get(serialNumber);
    if (!device) return null;
    const creds = this.credentialsByDevice.get(device.id) ?? [];
    const active = creds.find((c) => c.status === 'active') ?? null;
    return { device, credential: active };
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
    for (const dev of this.devices.values()) {
      if (dev.id === params.deviceId) {
        dev.lastSeenAt = params.seenAt ?? new Date();
        dev.connectionStatus = 'online';
        if (params.lastStamp) dev.lastStamp = params.lastStamp;
        if (params.lastOpStamp) dev.lastOpStamp = params.lastOpStamp;
      }
    }
  }

  async recordCredentialUse(
    credentialId: string,
    nonce: string | null,
    _usedAt?: Date,
  ): Promise<void> {
    for (const creds of this.credentialsByDevice.values()) {
      for (const cred of creds) {
        if (cred.id === credentialId && nonce) {
          cred.lastNonce = nonce;
        }
      }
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
    this.heartbeats.push({
      organizationId: params.organizationId,
      deviceId: params.deviceId,
      serialNumber: params.serialNumber,
      firmwareVersion: params.firmwareVersion,
      ipAddress: params.ipAddress,
      employeeCount: params.employeeCount,
      fingerprintCount: params.fingerprintCount,
      faceCount: params.faceCount,
      transactionCount: params.transactionCount,
      receivedAt: new Date(),
    });
  }

  async createSyncJob(params: {
    organizationId: string;
    deviceId: string;
    jobType: string;
    recordsReceived: number;
  }): Promise<string> {
    const id = randomUUID();
    this.syncJobs.set(id, {
      id,
      organizationId: params.organizationId,
      deviceId: params.deviceId,
      jobType: params.jobType,
      status: 'running',
      recordsReceived: params.recordsReceived,
      recordsInserted: 0,
      recordsDeduplicated: 0,
      recordsFailed: 0,
    });
    return id;
  }

  async completeSyncJob(params: {
    jobId: string;
    status: 'completed' | 'partial' | 'failed';
    recordsInserted: number;
    recordsDeduplicated: number;
    recordsFailed: number;
  }): Promise<void> {
    const job = this.syncJobs.get(params.jobId);
    if (job) {
      job.status = params.status;
      job.recordsInserted = params.recordsInserted;
      job.recordsDeduplicated = params.recordsDeduplicated;
      job.recordsFailed = params.recordsFailed;
    }
  }

  async appendSyncLog(params: {
    organizationId: string | null;
    deviceId: string | null;
    serialNumber?: string | null;
    level: 'info' | 'warn' | 'error';
    direction: 'inbound' | 'outbound' | 'internal';
    endpoint: string;
    message: string;
    details?: Record<string, unknown>;
  }): Promise<void> {
    this.syncLogs.push({
      organizationId: params.organizationId,
      deviceId: params.deviceId,
      serialNumber: params.serialNumber ?? null,
      level: params.level,
      direction: params.direction,
      endpoint: params.endpoint,
      message: params.message,
      details: params.details ?? {},
      createdAt: new Date(),
    });
  }

  async ingestRawTransactions(params: {
    organizationId: string;
    deviceId: string;
    transactions: ParsedAttendanceTransaction[];
  }): Promise<IngestTransactionsResult> {
    let insertedCount = 0;
    let deduplicatedCount = 0;

    for (const tx of params.transactions) {
      const duplicateByHash = this.transactions.some(
        (existing) =>
          existing.organizationId === params.organizationId &&
          existing.deviceId === params.deviceId &&
          existing.payloadHash === tx.payloadHash,
      );
      const duplicateByExternalId =
        tx.deviceTransactionId !== null &&
        this.transactions.some(
          (existing) =>
            existing.organizationId === params.organizationId &&
            existing.deviceId === params.deviceId &&
            existing.deviceTransactionId === tx.deviceTransactionId,
        );

      if (duplicateByHash || duplicateByExternalId) {
        deduplicatedCount += 1;
        continue;
      }

      this.transactions.push({
        ...tx,
        id: randomUUID(),
        organizationId: params.organizationId,
        deviceId: params.deviceId,
        employeeId:
          this.employeeMappings.get(`${params.deviceId}:${tx.employeeDeviceIdentifier}`) ?? null,
        serverReceivedAt: new Date(),
      });
      insertedCount += 1;
    }

    return { insertedCount, deduplicatedCount };
  }

  async popPendingCommands(
    deviceId: string,
    organizationId: string,
    limit = 20,
  ): Promise<QueuedCommandRecord[]> {
    const matches = this.commands
      .filter(
        (c) =>
          c.deviceId === deviceId &&
          c.organizationId === organizationId &&
          c.status === 'pending',
      )
      .slice(0, limit);

    for (const cmd of matches) {
      cmd.status = 'dispatched';
      cmd.dispatchedAt = new Date();
    }

    return matches;
  }

  async recordCommandResults(params: {
    organizationId: string;
    deviceId: string;
    results: ParsedCommandResult[];
  }): Promise<void> {
    for (const res of params.results) {
      this.commandResults.push({
        organizationId: params.organizationId,
        deviceId: params.deviceId,
        commandSeq: res.commandSeq,
        returnCode: res.returnCode,
        cmdReturn: res.cmdReturn,
      });

      const cmd = this.commands.find(
        (c) =>
          c.deviceId === params.deviceId &&
          c.organizationId === params.organizationId &&
          c.commandSeq === res.commandSeq,
      );
      if (cmd) {
        cmd.status = res.returnCode === 0 ? 'acknowledged' : 'failed';
        cmd.acknowledgedAt = new Date();
      }
    }
  }

  async markStaleDevicesOffline(now: Date = new Date()): Promise<number> {
    let count = 0;
    const nowMs = now.getTime();
    for (const dev of this.devices.values()) {
      if (dev.connectionStatus === 'online' && dev.isActive) {
        const seenMs = dev.lastSeenAt ? dev.lastSeenAt.getTime() : 0;
        if (nowMs - seenMs > dev.offlineThresholdSeconds * 1000) {
          dev.connectionStatus = 'offline';
          count += 1;
          await this.appendSyncLog({
            organizationId: dev.organizationId,
            deviceId: dev.id,
            serialNumber: dev.serialNumber,
            level: 'warn',
            direction: 'internal',
            endpoint: 'heartbeat_monitor',
            message: `Device ${dev.serialNumber} marked offline`,
          });
        }
      }
    }
    return count;
  }
}
