export enum DeviceType {
  FINGERPRINT = 'fingerprint',
  FACE = 'face',
  PALM = 'palm',
  CARD = 'card',
  MULTI_BIOMETRIC = 'multi_biometric',
  MOBILE = 'mobile',
}

export enum DeviceProtocol {
  ADMS_PUSH = 'adms_push',
  TCP_CONNECTOR = 'tcp_connector',
  MOBILE_SDK = 'mobile_sdk',
}

export enum DeviceStatus {
  ONLINE = 'online',
  OFFLINE = 'offline',
  SYNCING = 'syncing',
  ERROR = 'error',
  PENDING_REGISTRATION = 'pending_registration',
  DISABLED = 'disabled',
}

export type DeviceConnectionType = 'https_push' | 'tcp_site_connector' | 'mobile_api';

export type DeviceActiveStatus = 'active' | 'inactive' | 'decommissioned';

export type DeviceCommandType =
  | 'CHECK'
  | 'INFO'
  | 'REBOOT'
  | 'UPDATE_USERINFO'
  | 'DELETE_USERINFO'
  | 'SET_OPTION';

export type DeviceCommandStatus =
  | 'pending'
  | 'dispatched'
  | 'acknowledged'
  | 'failed'
  | 'expired';

export interface Device {
  id: string;
  organizationId: string;
  branchId: string | null;
  locationId: string | null;
  deviceModelId?: string | null;
  serialNumber: string;
  name: string;
  type: DeviceType;
  protocol: DeviceProtocol;
  connectionType?: DeviceConnectionType;
  model: string;
  firmwareVersion: string | null;
  connectionStatus: DeviceStatus;
  ipAddress: string | null;
  timezone: string;
  capabilities?: Record<string, unknown>;
  lastSeenAt: Date | null;
  lastSyncAt: Date | null;
  lastHeartbeatAt?: Date | null;
  activeStatus?: DeviceActiveStatus;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface DeviceModel {
  id: string;
  vendor: string;
  modelCode: string;
  displayName: string;
  deviceType: DeviceType;
  supportedProtocols: DeviceProtocol[];
  pushVersion: string | null;
  maxUsers: number | null;
  maxLogs: number | null;
  supportsPhoto: boolean;
  supportsBiometricSync: boolean;
  limitations: string | null;
  isActive: boolean;
}

export interface DeviceCapability {
  id: string;
  capabilityKey: string;
  capabilityValue: string;
  verified: boolean;
}

export interface DeviceCredentialSummary {
  id: string;
  deviceId: string;
  authScheme: 'bearer_token' | 'adms_registry_token' | 'hmac_sha256' | 'site_connector_key';
  credentialVersion: number;
  credentialPrefix: string;
  status: 'active' | 'rotated' | 'revoked';
  lastUsedAt: Date | null;
  rotatedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
}

export interface DeviceHeartbeat {
  id?: string;
  deviceId: string;
  organizationId: string;
  serialNumber: string;
  timestamp: Date;
  firmwareVersion: string | null;
  employeeCount: number | null;
  fingerprintCount: number | null;
  faceCount?: number | null;
  transactionCount: number | null;
  ipAddress: string | null;
}

export interface DeviceRawTransaction {
  id: string;
  organizationId: string;
  deviceId: string;
  deviceSerialNumber: string;
  employeeDeviceIdentifier: string;
  employeeId: string | null;
  deviceTimestampRaw: string;
  deviceTimestampUtc: Date;
  deviceTimezone: string;
  serverReceivedAt: Date;
  punchType:
    | 'check_in'
    | 'check_out'
    | 'break_out'
    | 'break_in'
    | 'overtime_in'
    | 'overtime_out'
    | 'unknown';
  punchStateRaw: string | null;
  verificationMode:
    | 'password'
    | 'fingerprint'
    | 'rfid_card'
    | 'face'
    | 'palm'
    | 'multi'
    | 'mobile'
    | 'unknown';
  verifyModeRaw: string | null;
  workCode: string | null;
  deviceTransactionId: string | null;
  payloadHash: string;
  rawPayload: string;
  processingStatus: 'pending' | 'processed' | 'duplicate' | 'failed';
}

export interface DeviceCommand {
  id: string;
  organizationId: string;
  deviceId: string;
  commandSeq: number;
  commandType: DeviceCommandType;
  commandPayload: string;
  status: DeviceCommandStatus;
  dispatchedAt: Date | null;
  acknowledgedAt: Date | null;
  expiresAt: Date;
  retryCount: number;
  createdAt: Date;
}

export interface DeviceSyncJob {
  id: string;
  organizationId: string;
  deviceId: string;
  jobType: 'attlog_push' | 'userinfo_sync' | 'options_sync' | 'heartbeat_sweep' | 'manual_sync';
  status: 'queued' | 'running' | 'completed' | 'partial' | 'failed';
  startedAt: Date | null;
  completedAt: Date | null;
  recordsReceived: number;
  recordsInserted: number;
  recordsDeduplicated: number;
  recordsFailed: number;
  errorMessage: string | null;
  createdAt: Date;
}

export interface DeviceSyncLog {
  id: string;
  organizationId: string | null;
  deviceId: string | null;
  deviceSerialNumber: string | null;
  level: 'info' | 'warn' | 'error';
  direction: 'inbound' | 'outbound' | 'internal';
  endpoint: string;
  message: string;
  details: Record<string, unknown>;
  createdAt: Date;
}

export interface DeviceEmployeeMapping {
  id: string;
  organizationId: string;
  deviceId: string;
  employeeId: string;
  deviceEmployeeIdentifier: string;
  syncStatus: 'pending' | 'queued' | 'synced' | 'failed';
  lastSyncedAt: Date | null;
}
