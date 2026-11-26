export type LocationVerificationStatus =
  | 'verified'
  | 'outside-geofence'
  | 'inaccurate-location'
  | 'unverified';

export type MobilePlatform =
  | 'ios_pwa'
  | 'android_pwa'
  | 'mobile_web'
  | 'desktop_pwa'
  | 'unknown';

export type MobilePunchType = 'clock_in' | 'clock_out' | 'break_start' | 'break_end';

export type MobileNotificationCategory =
  | 'clock'
  | 'geofence'
  | 'leave'
  | 'overtime'
  | 'swap'
  | 'announcement'
  | 'system';

export const GPS_IDENTITY_DISCLAIMER =
  'GPS verification confirms coordinate proximity only and does not prove employee identity.';

export interface WorkLocationRecord {
  id: string;
  organizationId: string;
  branchId: string;
  name: string;
  code: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  geofenceRadiusMeters: number | null;
  isProjectSite: boolean;
  projectCode: string | null;
  requirePhotoVerification: boolean;
  maxAccuracyMeters: number;
  allowOutsideGeofence: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface EmployeeAuthorizedLocationRecord {
  id: string;
  organizationId: string;
  employeeId: string;
  employeeName?: string | null;
  employeeCode?: string | null;
  locationId: string;
  locationName?: string;
  locationCode?: string;
  isProjectSite?: boolean;
  geofenceRadiusMeters?: number | null;
  isPrimary: boolean;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  isActive: boolean;
  createdAt: Date;
}

export interface MobileDeviceRecord {
  id: string;
  organizationId: string;
  userId: string;
  employeeId: string | null;
  deviceFingerprint: string;
  deviceLabel: string;
  platform: MobilePlatform;
  userAgent: string | null;
  appVersion: string | null;
  isTrusted: boolean;
  isRevoked: boolean;
  lastSeenAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface MobileSessionRecord {
  id: string;
  organizationId: string;
  userId: string;
  employeeId: string | null;
  mobileDeviceId: string;
  sessionStatus: 'active' | 'revoked' | 'expired';
  isOfflineCapable: boolean;
  startedAt: Date;
  lastActivityAt: Date;
  endedAt: Date | null;
}

export interface MobileAttendanceEventRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  employeeId: string;
  employeeName?: string | null;
  employeeCode?: string | null;
  locationId: string | null;
  locationName?: string | null;
  mobileDeviceId: string | null;
  mobileSessionId: string | null;
  attendanceEventId: string | null;
  clientEventId: string;
  punchType: MobilePunchType;
  occurredAtUtc: Date;
  syncedAtUtc: Date | null;
  serverReceivedAtUtc: Date;
  isOfflineQueued: boolean;
  latitude: number | null;
  longitude: number | null;
  coordinatesMasked: boolean;
  gpsAccuracyMeters: number | null;
  distanceMeters: number | null;
  geofenceRadiusMeters: number | null;
  locationVerificationStatus: LocationVerificationStatus;
  verificationReason: string | null;
  identityDisclaimer: string;
  photoCaptured: boolean;
  photoDataUrl: string | null;
  photoSha256: string | null;
  coordinatesPurgedAt: Date | null;
  createdAt: Date;
}

export interface MobilePrivacyPolicyRecord {
  id?: string;
  organizationId: string;
  locationRetentionDays: number;
  photoRetentionDays: number;
  maxAcceptableGpsAccuracyMeters: number;
  allowManualSiteSelection: boolean;
  requirePhotoVerification: boolean;
  maskCoordinatesForNonManagers: boolean;
  continuousTrackingProhibited: true;
  updatedAt?: Date;
}

export interface MobileNotificationRecord {
  id: string;
  organizationId: string;
  userId: string | null;
  employeeId: string | null;
  category: MobileNotificationCategory;
  title: string;
  body: string;
  isRead: boolean;
  readAt: Date | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface MobilePunchSyncItemResult {
  clientEventId: string;
  status: 'accepted' | 'duplicate_ignored' | 'rejected';
  event: MobileAttendanceEventRecord | null;
  message: string;
}

export interface MobilePunchSyncBatchResult {
  processed: number;
  accepted: number;
  duplicatesIgnored: number;
  rejected: number;
  results: MobilePunchSyncItemResult[];
}
