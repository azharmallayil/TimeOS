import type {
  AiAssistantMessageRecord,
  AiProviderConfigRecord,
  AiReportSummaryRecord,
  AnnouncementRecord,
  AttendanceAdjustmentRecord,
  AttendanceAdjustmentStatus,
  AttendanceCalculationRunRecord,
  AttendanceDailySummaryRecord,
  AttendanceExceptionRecord,
  AttendanceExceptionSeverity,
  AttendanceExceptionStatus,
  AttendanceRuleSet,
  AttendanceSegmentRecord,
  AuditLogEntry,
  AuthContext,
  Branch,
  BulkEmployeeImportResult,
  CostCenter,
  Department,
  Device,
  DeviceCommand,
  DeviceCredentialSummary,
  DeviceHeartbeat,
  DeviceModel,
  DeviceRawTransaction,
  DeviceSyncLog,
  Employee,
  EmployeeAuthorizedLocationRecord,
  EmployeeDocumentRecord,
  HolidayRecord,
  IntegrationApiKeyRecord,
  IntegrationLogRecord,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  Location,
  MobileAttendanceEventRecord,
  MobileDeviceRecord,
  MobileNotificationRecord,
  MobilePrivacyPolicyRecord,
  MobilePunchSyncBatchResult,
  MobilePunchSyncItemResult,
  MobileSessionRecord,
  NormalizedAttendanceEvent,
  NotificationChannel,
  NotificationDeliveryRecord,
  NotificationPreferenceRecord,
  NotificationProviderConfigRecord,
  NotificationTemplateRecord,
  OrganizationInvitation,
  OrganizationLogoUpdateResultDto,
  OrganizationUsageSnapshotRecord,
  OvertimeComparisonRecord,
  OvertimeRequestRecord,
  OvertimeRuleRecord,
  PayrollPeriodRecord,
  PayrollPolicyRecord,
  PayrollSummaryRecord,
  PlatformAuditLogRecord,
  PlatformClientDocumentRecord,
  PlatformCustomerConfigViewDto,
  PlatformRegisterClientResultDto,
  PlatformSystemHealthDto,
  PlatformTenantSummaryDto,
  PlatformUserDirectoryItemDto,
  PublicOrganizationBrandingDto,
  ReportCatalogItem,
  ReportDataset,
  ReportExportJobRecord,
  RosterConflictRecord,
  RosterEntryRecord,
  RosterHistoryRecord,
  ShiftPatternRecord,
  ShiftSwapRequestRecord,
  ShiftTemplateRecord,
  SubscriptionPlanRecord,
  SupportAccessGrantRecord,
  TenantSubscriptionOverviewDto,
  UserProfile,
  WebhookSubscriptionRecord,
  WorkLocationRecord,
  WorkforceInsightRecord,
  WorkforceIntelligenceOverview,
} from '@timeos/shared';
import type {
  AccrueLeaveInput,
  ApproveOrganizationInput,
  AskAiAssistantInput,
  AssignAuthorizedLocationInput,
  BulkAssignRosterInput,
  BulkImportEmployeesInput,
  CalculatePayrollPeriodInput,
  CreateAnnouncementInput,
  CreateApiKeyInput,
  CreateAttendanceAdjustmentInput,
  CreateAttendanceRuleSetInput,
  CreateBranchInput,
  CreateCostCenterInput,
  CreateDepartmentInput,
  CreateDeviceCommandInput,
  CreateEmployeeDocumentInput,
  CreateEmployeeInput,
  CreateHolidayInput,
  CreateInvitationInput,
  CreateLeaveRequestInput,
  CreateLeaveTypeInput,
  CreateLocationInput,
  CreateOrganizationInput,
  CreateOvertimeRequestInput,
  CreateOvertimeRuleInput,
  CreatePayrollPeriodInput,
  CreateShiftPatternInput,
  CreateShiftSwapInput,
  CreateShiftTemplateInput,
  CreateSubscriptionPlanInput,
  CreateSupportGrantInput,
  CreateWebhookSubscriptionInput,
  CreateWorkLocationInput,
  GenerateReportInput,
  LockPayrollPeriodInput,
  MobileRetentionPurgeInput,
  PlatformRegisterClientInput,
  RecalculateAttendanceInput,
  RegisterDeviceInput,
  RegisterMobileDeviceInput,
  RegisterOrganizationPendingInput,
  ReviewAttendanceAdjustmentInput,
  ReviewLeaveRequestInput,
  ReviewOvertimeRequestInput,
  ReviewShiftSwapInput,
  RotateDeviceCredentialInput,
  RunIntelligenceScanInput,
  SendDocumentRemindersInput,
  SendNotificationInput,
  SubmitMobilePunchInput,
  SummarizeReportInput,
  SuspendOrganizationInput,
  SyncMobilePunchesBatchInput,
  UpdateAiProviderConfigInput,
  UpdateAttendanceRuleSetInput,
  UpdateCustomerConfigInput,
  UpdateDeviceInput,
  UpdateEmployeeDocumentInput,
  UpdateEmployeeInput,
  UpdateInsightStatusInput,
  UpdateMembershipInput,
  UpdateMobilePrivacyInput,
  UpdateNotificationPreferenceInput,
  UpdateNotificationProviderInput,
  UpdateOrganizationSettingsInput,
  UpdateSubscriptionPlanInput,
  UpdateTenantSubscriptionInput,
  UpdateUserProfileInput,
  UpdateWebhookSubscriptionInput,
  UploadClientDocumentInput,
  UploadEmployeeDocumentPdfInput,
  UploadOrganizationLogoInput,
  UpsertNotificationTemplateInput,
  UpsertPayrollPolicyInput,
} from '@timeos/validation';

export class ApiClientError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  logoUpdatedAt: Date | string | null;
  status: string;
  isActive: boolean;
  plan: string;
  settings: {
    timezone: string;
    dateFormat: string;
    timeFormat: '12h' | '24h';
    weekStartDay: 0 | 1 | 6;
    retentionDays: number;
    maxEmployees: number;
    maxDevices: number;
    maxBranches: number;
  };
}

export interface RoleSummary {
  id: string;
  code: string;
  name: string;
  description: string | null;
  hierarchyLevel: number;
  isSystem: boolean;
}

export interface OrganizationMember {
  id: string;
  organizationId: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  displayName: string | null;
  roleId: string;
  roleCode: string;
  roleName: string;
  hierarchyLevel: number;
  branchScopeMode: 'all' | 'assigned';
  branchIds: string[];
  employeeId: string | null;
  status: string;
  isActive: boolean;
  joinedAt: string | null;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

/** Resolves relative `/api/...` asset URLs against `VITE_API_BASE_URL` while keeping absolute URLs intact. */
export function resolveAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('/api/')) {
    return `${API_BASE_URL}${url}`;
  }
  return url;
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    token?: string;
    organizationId?: string | null;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.organizationId) {
    headers['x-organization-id'] = options.organizationId;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/v1${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (err) {
    const endpoint = API_BASE_URL || (typeof window !== 'undefined' ? window.location.origin : '');
    const detail = err instanceof Error ? err.message : 'Network error';
    throw new ApiClientError(
      0,
      'API_UNREACHABLE',
      `Failed to connect to TimeOS API (${endpoint}). Ensure the API server is running and reachable (${detail}).`,
    );
  }

  if (!response.ok) {
    let code = 'API_ERROR';
    let message = `Request failed (${response.status})`;
    try {
      const errBody = (await response.json()) as { code?: string; message?: string };
      if (errBody.code) code = errBody.code;
      if (errBody.message) message = errBody.message;
    } catch {
      // keep default error text when body is not JSON
    }
    throw new ApiClientError(response.status, code, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

async function fetchAuthorizedPdfBlob(
  path: string,
  options: {
    token: string;
    organizationId?: string | null;
    download?: boolean;
  },
): Promise<{ blob: Blob; contentType: string }> {
  const query = options.download ? '?download=1' : '';
  const headers: Record<string, string> = {
    Authorization: `Bearer ${options.token}`,
  };
  if (options.organizationId) {
    headers['x-organization-id'] = options.organizationId;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/v1${path}${query}`, { headers });
  } catch (err) {
    const endpoint = API_BASE_URL || (typeof window !== 'undefined' ? window.location.origin : '');
    const detail = err instanceof Error ? err.message : 'Network error';
    throw new ApiClientError(
      0,
      'API_UNREACHABLE',
      `Failed to fetch PDF from TimeOS API (${endpoint}): ${detail}`,
    );
  }
  if (!response.ok) {
    let code = 'DOCUMENT_FETCH_ERROR';
    let message = `Unable to load PDF (${response.status})`;
    try {
      const errBody = (await response.json()) as { code?: string; message?: string };
      if (errBody.code) code = errBody.code;
      if (errBody.message) message = errBody.message;
    } catch {
      // Ignore non-JSON error body
    }
    throw new ApiClientError(response.status, code, message);
  }
  return {
    blob: await response.blob(),
    contentType: response.headers.get('Content-Type') ?? 'application/pdf',
  };
}

export const timeosApi = {
  getMe(token: string, organizationId?: string | null): Promise<AuthContext> {
    return apiRequest<AuthContext>('/auth/me', { token, organizationId });
  },

  getPublicOrganizationBranding(
    slug: string,
  ): Promise<{ found: boolean; branding: PublicOrganizationBrandingDto | null }> {
    const clean = encodeURIComponent(slug.trim().toLowerCase());
    return apiRequest(`/auth/branding?slug=${clean}`);
  },

  createOrganization(
    token: string,
    body: CreateOrganizationInput,
  ): Promise<{
    organizationId: string;
    slug: string;
    defaultBranchId: string;
    membershipId: string;
  }> {
    return apiRequest('/organizations', { method: 'POST', token, body });
  },

  switchOrganization(
    token: string,
    organizationId: string,
  ): Promise<{ activeOrganizationId: string }> {
    return apiRequest('/organizations/switch', {
      method: 'POST',
      token,
      body: { organizationId },
    });
  },

  getCurrentOrganization(
    token: string,
    organizationId: string,
  ): Promise<OrganizationSummary> {
    return apiRequest('/organizations/current', { token, organizationId });
  },

  updateOrganizationSettings(
    token: string,
    organizationId: string,
    body: UpdateOrganizationSettingsInput,
  ): Promise<OrganizationSummary> {
    return apiRequest('/organizations/current/settings', {
      method: 'PATCH',
      token,
      organizationId,
      body,
    });
  },

  uploadCurrentOrganizationLogo(
    token: string,
    organizationId: string,
    body: UploadOrganizationLogoInput,
  ): Promise<OrganizationLogoUpdateResultDto> {
    return apiRequest('/organizations/current/logo', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  deleteCurrentOrganizationLogo(
    token: string,
    organizationId: string,
  ): Promise<OrganizationLogoUpdateResultDto> {
    return apiRequest('/organizations/current/logo', {
      method: 'DELETE',
      token,
      organizationId,
    });
  },

  listBranches(token: string, organizationId: string): Promise<Branch[]> {
    return apiRequest('/organizations/current/branches', { token, organizationId });
  },

  createBranch(
    token: string,
    organizationId: string,
    body: CreateBranchInput,
  ): Promise<Branch> {
    return apiRequest('/organizations/current/branches', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  listLocations(token: string, organizationId: string): Promise<Location[]> {
    return apiRequest('/organizations/current/locations', { token, organizationId });
  },

  createLocation(
    token: string,
    organizationId: string,
    body: CreateLocationInput,
  ): Promise<Location> {
    return apiRequest('/organizations/current/locations', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  listDepartments(token: string, organizationId: string): Promise<Department[]> {
    return apiRequest('/organizations/current/departments', { token, organizationId });
  },

  createDepartment(
    token: string,
    organizationId: string,
    body: CreateDepartmentInput,
  ): Promise<Department> {
    return apiRequest('/organizations/current/departments', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  listCostCenters(token: string, organizationId: string): Promise<CostCenter[]> {
    return apiRequest('/organizations/current/cost-centers', { token, organizationId });
  },

  createCostCenter(
    token: string,
    organizationId: string,
    body: CreateCostCenterInput,
  ): Promise<CostCenter> {
    return apiRequest('/organizations/current/cost-centers', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  updateProfile(token: string, body: UpdateUserProfileInput): Promise<UserProfile> {
    return apiRequest('/profile', { method: 'PATCH', token, body });
  },

  listRoles(token: string, organizationId: string): Promise<RoleSummary[]> {
    return apiRequest('/roles', { token, organizationId });
  },

  listMemberships(token: string, organizationId: string): Promise<OrganizationMember[]> {
    return apiRequest('/memberships', { token, organizationId });
  },

  updateMembership(
    token: string,
    organizationId: string,
    membershipId: string,
    body: UpdateMembershipInput,
  ): Promise<OrganizationMember> {
    return apiRequest(`/memberships/${membershipId}`, {
      method: 'PATCH',
      token,
      organizationId,
      body,
    });
  },

  listInvitations(token: string, organizationId: string): Promise<OrganizationInvitation[]> {
    return apiRequest('/invitations', { token, organizationId });
  },

  createInvitation(
    token: string,
    organizationId: string,
    body: CreateInvitationInput,
  ): Promise<{ invitation: OrganizationInvitation; inviteToken: string }> {
    return apiRequest('/invitations', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  acceptInvitation(
    token: string,
    inviteToken: string,
  ): Promise<{ organizationId: string; membershipId: string }> {
    return apiRequest('/invitations/accept', {
      method: 'POST',
      token,
      body: { token: inviteToken },
    });
  },

  listEmployees(
    token: string,
    organizationId: string,
    params?: {
      q?: string;
      branchId?: string;
      departmentId?: string;
      status?: string;
      page?: number;
      limit?: number;
    },
  ): Promise<PaginatedResponse<Employee>> {
    const search = new URLSearchParams();
    if (params?.q) search.set('q', params.q);
    if (params?.branchId) search.set('branchId', params.branchId);
    if (params?.departmentId) search.set('departmentId', params.departmentId);
    if (params?.status) search.set('status', params.status);
    if (params?.page) search.set('page', String(params.page));
    if (params?.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    return apiRequest(`/employees${qs ? `?${qs}` : ''}`, { token, organizationId });
  },

  createEmployee(
    token: string,
    organizationId: string,
    body: CreateEmployeeInput,
  ): Promise<Employee> {
    return apiRequest('/employees', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  updateEmployee(
    token: string,
    organizationId: string,
    employeeId: string,
    body: UpdateEmployeeInput,
  ): Promise<Employee> {
    return apiRequest(`/employees/${employeeId}`, {
      method: 'PATCH',
      token,
      organizationId,
      body,
    });
  },

  listAuditLogs(
    token: string,
    organizationId: string,
    page = 1,
    limit = 25,
  ): Promise<PaginatedResponse<AuditLogEntry>> {
    return apiRequest(`/audit-logs?page=${page}&limit=${limit}`, { token, organizationId });
  },

  listDeviceModels(token: string, organizationId: string): Promise<DeviceModel[]> {
    return apiRequest('/devices/models', { token, organizationId });
  },

  listDevices(
    token: string,
    organizationId: string,
    params?: {
      q?: string;
      protocol?: string;
      branchId?: string;
      status?: string;
      page?: number;
      limit?: number;
    },
  ): Promise<PaginatedResponse<Device>> {
    const search = new URLSearchParams();
    if (params?.q) search.set('q', params.q);
    if (params?.protocol) search.set('protocol', params.protocol);
    if (params?.branchId) search.set('branchId', params.branchId);
    if (params?.status) search.set('status', params.status);
    if (params?.page) search.set('page', String(params.page));
    if (params?.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    return apiRequest(`/devices${qs ? `?${qs}` : ''}`, { token, organizationId });
  },

  getDevice(
    token: string,
    organizationId: string,
    deviceId: string,
  ): Promise<Device & { credentials: DeviceCredentialSummary[] }> {
    return apiRequest(`/devices/${deviceId}`, { token, organizationId });
  },

  registerDevice(
    token: string,
    organizationId: string,
    body: RegisterDeviceInput,
  ): Promise<{
    device: Device;
    issuedSecret: string;
    credential: DeviceCredentialSummary;
  }> {
    return apiRequest('/devices', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  updateDevice(
    token: string,
    organizationId: string,
    deviceId: string,
    body: UpdateDeviceInput,
  ): Promise<Device> {
    return apiRequest(`/devices/${deviceId}`, {
      method: 'PATCH',
      token,
      organizationId,
      body,
    });
  },

  rotateDeviceCredential(
    token: string,
    organizationId: string,
    deviceId: string,
    body: RotateDeviceCredentialInput = {},
  ): Promise<{ issuedSecret: string; credential: DeviceCredentialSummary }> {
    return apiRequest(`/devices/${deviceId}/credentials/rotate`, {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  listDeviceHeartbeats(
    token: string,
    organizationId: string,
    deviceId: string,
  ): Promise<DeviceHeartbeat[]> {
    return apiRequest(`/devices/${deviceId}/heartbeats`, { token, organizationId });
  },

  listDeviceSyncLogs(
    token: string,
    organizationId: string,
    deviceId: string,
  ): Promise<DeviceSyncLog[]> {
    return apiRequest(`/devices/${deviceId}/sync-logs`, { token, organizationId });
  },

  listDeviceCommands(
    token: string,
    organizationId: string,
    deviceId: string,
  ): Promise<DeviceCommand[]> {
    return apiRequest(`/devices/${deviceId}/commands`, { token, organizationId });
  },

  queueDeviceCommand(
    token: string,
    organizationId: string,
    deviceId: string,
    body: CreateDeviceCommandInput,
  ): Promise<DeviceCommand> {
    return apiRequest(`/devices/${deviceId}/commands`, {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  syncEmployeesToDevice(
    token: string,
    organizationId: string,
    deviceId: string,
    employeeIds: string[],
  ): Promise<{ syncJobId: string; queuedCommandsCount: number }> {
    return apiRequest(`/devices/${deviceId}/sync-employees`, {
      method: 'POST',
      token,
      organizationId,
      body: { employeeIds },
    });
  },

  listRawTransactions(
    token: string,
    organizationId: string,
    params?: {
      deviceId?: string;
      branchId?: string;
      q?: string;
      page?: number;
      limit?: number;
    },
  ): Promise<PaginatedResponse<DeviceRawTransaction>> {
    const search = new URLSearchParams();
    if (params?.deviceId) search.set('deviceId', params.deviceId);
    if (params?.branchId) search.set('branchId', params.branchId);
    if (params?.q) search.set('q', params.q);
    if (params?.page) search.set('page', String(params.page));
    if (params?.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    return apiRequest(`/attendance/raw-transactions${qs ? `?${qs}` : ''}`, {
      token,
      organizationId,
    });
  },

  listAttendanceRuleSets(token: string, organizationId: string): Promise<AttendanceRuleSet[]> {
    return apiRequest('/attendance/rule-sets', { token, organizationId });
  },

  createAttendanceRuleSet(
    token: string,
    organizationId: string,
    body: CreateAttendanceRuleSetInput,
  ): Promise<AttendanceRuleSet> {
    return apiRequest('/attendance/rule-sets', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  updateAttendanceRuleSet(
    token: string,
    organizationId: string,
    ruleSetId: string,
    body: UpdateAttendanceRuleSetInput,
  ): Promise<AttendanceRuleSet> {
    return apiRequest(`/attendance/rule-sets/${ruleSetId}`, {
      method: 'PATCH',
      token,
      organizationId,
      body,
    });
  },

  deleteAttendanceRuleSet(
    token: string,
    organizationId: string,
    ruleSetId: string,
  ): Promise<void> {
    return apiRequest(`/attendance/rule-sets/${ruleSetId}`, {
      method: 'DELETE',
      token,
      organizationId,
    });
  },

  listDailyAttendance(
    token: string,
    organizationId: string,
    params?: {
      employeeId?: string;
      branchId?: string;
      startDate?: string;
      endDate?: string;
      status?: string;
      onlyWithExceptions?: boolean;
      q?: string;
      page?: number;
      limit?: number;
    },
  ): Promise<PaginatedResponse<AttendanceDailySummaryRecord>> {
    const search = new URLSearchParams();
    if (params?.employeeId) search.set('employeeId', params.employeeId);
    if (params?.branchId) search.set('branchId', params.branchId);
    if (params?.startDate) search.set('startDate', params.startDate);
    if (params?.endDate) search.set('endDate', params.endDate);
    if (params?.status && params.status !== 'all') search.set('status', params.status);
    if (params?.onlyWithExceptions) search.set('onlyWithExceptions', 'true');
    if (params?.q) search.set('q', params.q);
    if (params?.page) search.set('page', String(params.page));
    if (params?.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    return apiRequest(`/attendance/daily${qs ? `?${qs}` : ''}`, { token, organizationId });
  },

  getDailyAttendanceDetail(
    token: string,
    organizationId: string,
    summaryId: string,
  ): Promise<{
    summary: AttendanceDailySummaryRecord;
    segments: AttendanceSegmentRecord[];
    exceptions: AttendanceExceptionRecord[];
    events: NormalizedAttendanceEvent[];
    adjustments: AttendanceAdjustmentRecord[];
  }> {
    return apiRequest(`/attendance/daily/${summaryId}`, { token, organizationId });
  },

  listAttendanceEvents(
    token: string,
    organizationId: string,
    params?: {
      employeeId?: string;
      branchId?: string;
      startDate?: string;
      endDate?: string;
      page?: number;
      limit?: number;
    },
  ): Promise<PaginatedResponse<NormalizedAttendanceEvent>> {
    const search = new URLSearchParams();
    if (params?.employeeId) search.set('employeeId', params.employeeId);
    if (params?.branchId) search.set('branchId', params.branchId);
    if (params?.startDate) search.set('startDate', params.startDate);
    if (params?.endDate) search.set('endDate', params.endDate);
    if (params?.page) search.set('page', String(params.page));
    if (params?.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    return apiRequest(`/attendance/events${qs ? `?${qs}` : ''}`, { token, organizationId });
  },

  listAttendanceExceptions(
    token: string,
    organizationId: string,
    params?: {
      employeeId?: string;
      branchId?: string;
      status?: AttendanceExceptionStatus;
      severity?: AttendanceExceptionSeverity;
      startDate?: string;
      endDate?: string;
      page?: number;
      limit?: number;
    },
  ): Promise<PaginatedResponse<AttendanceExceptionRecord>> {
    const search = new URLSearchParams();
    if (params?.employeeId) search.set('employeeId', params.employeeId);
    if (params?.branchId) search.set('branchId', params.branchId);
    if (params?.status) search.set('status', params.status);
    if (params?.severity) search.set('severity', params.severity);
    if (params?.startDate) search.set('startDate', params.startDate);
    if (params?.endDate) search.set('endDate', params.endDate);
    if (params?.page) search.set('page', String(params.page));
    if (params?.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    return apiRequest(`/attendance/exceptions${qs ? `?${qs}` : ''}`, { token, organizationId });
  },

  listCalculationRuns(
    token: string,
    organizationId: string,
    params?: { page?: number; limit?: number },
  ): Promise<PaginatedResponse<AttendanceCalculationRunRecord>> {
    const search = new URLSearchParams();
    if (params?.page) search.set('page', String(params.page));
    if (params?.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    return apiRequest(`/attendance/runs${qs ? `?${qs}` : ''}`, { token, organizationId });
  },

  listAttendanceAdjustments(
    token: string,
    organizationId: string,
    params?: {
      employeeId?: string;
      branchId?: string;
      status?: AttendanceAdjustmentStatus;
      workDate?: string;
      page?: number;
      limit?: number;
    },
  ): Promise<PaginatedResponse<AttendanceAdjustmentRecord>> {
    const search = new URLSearchParams();
    if (params?.employeeId) search.set('employeeId', params.employeeId);
    if (params?.branchId) search.set('branchId', params.branchId);
    if (params?.status) search.set('status', params.status);
    if (params?.workDate) search.set('workDate', params.workDate);
    if (params?.page) search.set('page', String(params.page));
    if (params?.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    return apiRequest(`/attendance/adjustments${qs ? `?${qs}` : ''}`, { token, organizationId });
  },

  createAttendanceAdjustment(
    token: string,
    organizationId: string,
    body: CreateAttendanceAdjustmentInput,
  ): Promise<AttendanceAdjustmentRecord> {
    return apiRequest('/attendance/adjustments', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  reviewAttendanceAdjustment(
    token: string,
    organizationId: string,
    adjustmentId: string,
    body: ReviewAttendanceAdjustmentInput,
  ): Promise<AttendanceAdjustmentRecord> {
    return apiRequest(`/attendance/adjustments/${adjustmentId}/review`, {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  recalculateAttendance(
    token: string,
    organizationId: string,
    body: RecalculateAttendanceInput,
  ): Promise<{
    runId: string;
    engineVersion: string;
    ruleSnapshotHash: string;
    inputDigest: string;
    outputDigest: string;
    eventsProcessed: number;
    summariesWritten: number;
    exceptionsRaised: number;
  }> {
    return apiRequest('/attendance/recalculate', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  // ─── Phase 5: Employee Documents, Bulk Import, Roster, Leave, Overtime, ESS ─
  async downloadEmployeeImportTemplate(token: string, organizationId: string): Promise<string> {
    const response = await fetch(`${API_BASE_URL}/api/v1/employees/import/template`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        'x-organization-id': organizationId,
      },
    });
    if (!response.ok) {
      throw new ApiClientError(
        response.status,
        'API_ERROR',
        `Template download failed (${response.status})`,
      );
    }
    return response.text();
  },

  bulkImportEmployees(
    token: string,
    organizationId: string,
    body: BulkImportEmployeesInput,
  ): Promise<BulkEmployeeImportResult> {
    return apiRequest('/employees/import', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  listEmployeeDocuments(
    token: string,
    organizationId: string,
    employeeId: string,
  ): Promise<EmployeeDocumentRecord[]> {
    return apiRequest(`/employees/${employeeId}/documents`, { token, organizationId });
  },

  createEmployeeDocument(
    token: string,
    organizationId: string,
    employeeId: string,
    body: CreateEmployeeDocumentInput,
  ): Promise<EmployeeDocumentRecord> {
    return apiRequest(`/employees/${employeeId}/documents`, {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  updateEmployeeDocument(
    token: string,
    organizationId: string,
    employeeId: string,
    docId: string,
    body: UpdateEmployeeDocumentInput,
  ): Promise<EmployeeDocumentRecord> {
    return apiRequest(`/employees/${employeeId}/documents/${docId}`, {
      method: 'PATCH',
      token,
      organizationId,
      body,
    });
  },

  deleteEmployeeDocument(
    token: string,
    organizationId: string,
    employeeId: string,
    docId: string,
  ): Promise<void> {
    return apiRequest(`/employees/${employeeId}/documents/${docId}`, {
      method: 'DELETE',
      token,
      organizationId,
    });
  },

  uploadEmployeeDocumentFile(
    token: string,
    organizationId: string,
    employeeId: string,
    docId: string,
    body: UploadEmployeeDocumentPdfInput,
  ): Promise<EmployeeDocumentRecord> {
    return apiRequest(`/employees/${employeeId}/documents/${docId}/file`, {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  fetchEmployeeDocumentBlob(
    token: string,
    organizationId: string,
    employeeId: string,
    docId: string,
    download = false,
  ): Promise<{ blob: Blob; contentType: string }> {
    return fetchAuthorizedPdfBlob(`/employees/${employeeId}/documents/${docId}/file`, {
      token,
      organizationId,
      download,
    });
  },

  listShiftTemplates(token: string, organizationId: string): Promise<ShiftTemplateRecord[]> {
    return apiRequest('/workforce/shift-templates', { token, organizationId });
  },

  createShiftTemplate(
    token: string,
    organizationId: string,
    body: CreateShiftTemplateInput,
  ): Promise<ShiftTemplateRecord> {
    return apiRequest('/workforce/shift-templates', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  deleteShiftTemplate(token: string, organizationId: string, id: string): Promise<void> {
    return apiRequest(`/workforce/shift-templates/${id}`, {
      method: 'DELETE',
      token,
      organizationId,
    });
  },

  listShiftPatterns(token: string, organizationId: string): Promise<ShiftPatternRecord[]> {
    return apiRequest('/workforce/shift-patterns', { token, organizationId });
  },

  createShiftPattern(
    token: string,
    organizationId: string,
    body: CreateShiftPatternInput,
  ): Promise<ShiftPatternRecord> {
    return apiRequest('/workforce/shift-patterns', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  getRosterGrid(
    token: string,
    organizationId: string,
    params: { startDate: string; endDate: string; branchId?: string; employeeId?: string },
  ): Promise<{
    entries: RosterEntryRecord[];
    conflicts: RosterConflictRecord[];
    history: RosterHistoryRecord[];
  }> {
    const search = new URLSearchParams({
      startDate: params.startDate,
      endDate: params.endDate,
    });
    if (params.branchId) search.set('branchId', params.branchId);
    if (params.employeeId) search.set('employeeId', params.employeeId);
    return apiRequest(`/workforce/roster?${search.toString()}`, { token, organizationId });
  },

  bulkAssignRoster(
    token: string,
    organizationId: string,
    body: BulkAssignRosterInput,
  ): Promise<{ assignedCount: number; conflicts: RosterConflictRecord[] }> {
    return apiRequest('/workforce/roster/bulk-assign', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  listShiftSwaps(token: string, organizationId: string): Promise<ShiftSwapRequestRecord[]> {
    return apiRequest('/workforce/shift-swaps', { token, organizationId });
  },

  createShiftSwap(
    token: string,
    organizationId: string,
    body: CreateShiftSwapInput,
  ): Promise<ShiftSwapRequestRecord> {
    return apiRequest('/workforce/shift-swaps', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  reviewShiftSwap(
    token: string,
    organizationId: string,
    swapId: string,
    body: ReviewShiftSwapInput,
  ): Promise<ShiftSwapRequestRecord> {
    return apiRequest(`/workforce/shift-swaps/${swapId}/review`, {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  listLeaveTypes(token: string, organizationId: string): Promise<LeaveTypeRecord[]> {
    return apiRequest('/workforce/leave/types', { token, organizationId });
  },

  createLeaveType(
    token: string,
    organizationId: string,
    body: CreateLeaveTypeInput,
  ): Promise<LeaveTypeRecord> {
    return apiRequest('/workforce/leave/types', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  seedStandardLeaveTypes(token: string, organizationId: string): Promise<LeaveTypeRecord[]> {
    return apiRequest('/workforce/leave/types/seed-defaults', {
      method: 'POST',
      token,
      organizationId,
    });
  },

  listLeaveBalances(
    token: string,
    organizationId: string,
    params?: { branchId?: string; employeeId?: string; year?: number; page?: number; limit?: number },
  ): Promise<LeaveBalanceRecord[]> {
    const search = new URLSearchParams();
    if (params?.branchId) search.set('branchId', params.branchId);
    if (params?.employeeId) search.set('employeeId', params.employeeId);
    if (params?.year) search.set('year', String(params.year));
    if (params?.page) search.set('page', String(params.page));
    if (params?.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    return apiRequest(`/workforce/leave/balances${qs ? `?${qs}` : ''}`, { token, organizationId });
  },

  accrueLeaveBalances(
    token: string,
    organizationId: string,
    body: AccrueLeaveInput,
  ): Promise<{ updatedCount: number }> {
    return apiRequest('/workforce/leave/accrue', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  listLeaveRequests(
    token: string,
    organizationId: string,
    params?: {
      branchId?: string;
      employeeId?: string;
      status?: string;
      startDate?: string;
      endDate?: string;
      page?: number;
      limit?: number;
    },
  ): Promise<LeaveRequestRecord[]> {
    const search = new URLSearchParams();
    if (params?.branchId) search.set('branchId', params.branchId);
    if (params?.employeeId) search.set('employeeId', params.employeeId);
    if (params?.status) search.set('status', params.status);
    if (params?.startDate) search.set('startDate', params.startDate);
    if (params?.endDate) search.set('endDate', params.endDate);
    if (params?.page) search.set('page', String(params.page));
    if (params?.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    return apiRequest(`/workforce/leave/requests${qs ? `?${qs}` : ''}`, { token, organizationId });
  },

  createLeaveRequest(
    token: string,
    organizationId: string,
    body: CreateLeaveRequestInput,
  ): Promise<LeaveRequestRecord> {
    return apiRequest('/workforce/leave/requests', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  reviewLeaveRequest(
    token: string,
    organizationId: string,
    id: string,
    body: ReviewLeaveRequestInput,
  ): Promise<LeaveRequestRecord> {
    return apiRequest(`/workforce/leave/requests/${id}/review`, {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  listOvertimeRules(token: string, organizationId: string): Promise<OvertimeRuleRecord[]> {
    return apiRequest('/workforce/overtime/rules', { token, organizationId });
  },

  createOvertimeRule(
    token: string,
    organizationId: string,
    body: CreateOvertimeRuleInput,
  ): Promise<OvertimeRuleRecord> {
    return apiRequest('/workforce/overtime/rules', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  listOvertimeRequests(
    token: string,
    organizationId: string,
    params?: { branchId?: string; employeeId?: string; status?: string },
  ): Promise<OvertimeRequestRecord[]> {
    const search = new URLSearchParams();
    if (params?.branchId) search.set('branchId', params.branchId);
    if (params?.employeeId) search.set('employeeId', params.employeeId);
    if (params?.status) search.set('status', params.status);
    const qs = search.toString();
    return apiRequest(`/workforce/overtime/requests${qs ? `?${qs}` : ''}`, {
      token,
      organizationId,
    });
  },

  createOvertimeRequest(
    token: string,
    organizationId: string,
    body: CreateOvertimeRequestInput,
  ): Promise<OvertimeRequestRecord> {
    return apiRequest('/workforce/overtime/requests', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  reviewOvertimeRequest(
    token: string,
    organizationId: string,
    id: string,
    body: ReviewOvertimeRequestInput,
  ): Promise<OvertimeRequestRecord> {
    return apiRequest(`/workforce/overtime/requests/${id}/review`, {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  getOvertimeComparison(
    token: string,
    organizationId: string,
    params: { startDate: string; endDate: string; branchId?: string },
  ): Promise<OvertimeComparisonRecord[]> {
    const search = new URLSearchParams({
      startDate: params.startDate,
      endDate: params.endDate,
    });
    if (params.branchId) search.set('branchId', params.branchId);
    return apiRequest(`/workforce/overtime/comparison?${search.toString()}`, {
      token,
      organizationId,
    });
  },

  listHolidays(
    token: string,
    organizationId: string,
    year?: number,
  ): Promise<HolidayRecord[]> {
    return apiRequest(`/workforce/holidays${year ? `?year=${year}` : ''}`, {
      token,
      organizationId,
    });
  },

  createHoliday(
    token: string,
    organizationId: string,
    body: CreateHolidayInput,
  ): Promise<HolidayRecord> {
    return apiRequest('/workforce/holidays', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  deleteHoliday(token: string, organizationId: string, id: string): Promise<void> {
    return apiRequest(`/workforce/holidays/${id}`, {
      method: 'DELETE',
      token,
      organizationId,
    });
  },

  listAnnouncements(token: string, organizationId: string): Promise<AnnouncementRecord[]> {
    return apiRequest('/workforce/announcements', { token, organizationId });
  },

  createAnnouncement(
    token: string,
    organizationId: string,
    body: CreateAnnouncementInput,
  ): Promise<AnnouncementRecord> {
    return apiRequest('/workforce/announcements', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  getSelfServiceOverview(
    token: string,
    organizationId: string,
    month?: string,
  ): Promise<{
    linkedEmployeeId: string | null;
    month: string;
    timesheetSummary: {
      totalDays: number;
      presentDays: number;
      lateDays: number;
      absentDays: number;
      totalNetMinutes: number;
      totalOvertimeMinutes: number;
    };
    announcements: AnnouncementRecord[];
    holidays: HolidayRecord[];
  }> {
    return apiRequest(
      `/workforce/self-service/overview${month ? `?month=${encodeURIComponent(month)}` : ''}`,
      { token, organizationId },
    );
  },

  // ─── Phase 6: Mobile Attendance & Location Intelligence ──────────

  getMobileContext(
    token: string,
    organizationId: string,
  ): Promise<{
    locations: WorkLocationRecord[];
    authorizedLocations: EmployeeAuthorizedLocationRecord[];
    privacyPolicy: MobilePrivacyPolicyRecord;
    identityDisclaimer: string;
  }> {
    return apiRequest('/mobile/locations', { token, organizationId });
  },

  createWorkLocation(
    token: string,
    organizationId: string,
    body: CreateWorkLocationInput,
  ): Promise<WorkLocationRecord> {
    return apiRequest('/mobile/locations', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  listAuthorizedLocations(
    token: string,
    organizationId: string,
    employeeId?: string,
  ): Promise<EmployeeAuthorizedLocationRecord[]> {
    const qs = employeeId ? `?employeeId=${employeeId}` : '';
    return apiRequest(`/mobile/authorized-locations${qs}`, { token, organizationId });
  },

  assignAuthorizedLocation(
    token: string,
    organizationId: string,
    body: AssignAuthorizedLocationInput,
  ): Promise<EmployeeAuthorizedLocationRecord> {
    return apiRequest('/mobile/authorized-locations', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  removeAuthorizedLocation(
    token: string,
    organizationId: string,
    id: string,
  ): Promise<void> {
    return apiRequest(`/mobile/authorized-locations/${id}`, {
      method: 'DELETE',
      token,
      organizationId,
    });
  },

  listMobileDevices(
    token: string,
    organizationId: string,
  ): Promise<{ devices: MobileDeviceRecord[]; sessions: MobileSessionRecord[] }> {
    return apiRequest('/mobile/devices', { token, organizationId });
  },

  registerMobileDevice(
    token: string,
    organizationId: string,
    body: RegisterMobileDeviceInput,
  ): Promise<{ device: MobileDeviceRecord; session: MobileSessionRecord }> {
    return apiRequest('/mobile/devices/register', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  revokeMobileDevice(
    token: string,
    organizationId: string,
    deviceId: string,
  ): Promise<void> {
    return apiRequest(`/mobile/devices/${deviceId}/revoke`, {
      method: 'POST',
      token,
      organizationId,
    });
  },

  listMobilePunches(
    token: string,
    organizationId: string,
    params?: {
      employeeId?: string;
      branchId?: string;
      locationId?: string;
      verificationStatus?: string;
      startDate?: string;
      endDate?: string;
      page?: number;
      limit?: number;
    },
  ): Promise<{ items: MobileAttendanceEventRecord[]; coordinatesMaskedForRole: boolean }> {
    const search = new URLSearchParams();
    if (params?.employeeId) search.set('employeeId', params.employeeId);
    if (params?.branchId) search.set('branchId', params.branchId);
    if (params?.locationId) search.set('locationId', params.locationId);
    if (params?.verificationStatus) search.set('verificationStatus', params.verificationStatus);
    if (params?.startDate) search.set('startDate', params.startDate);
    if (params?.endDate) search.set('endDate', params.endDate);
    if (params?.page) search.set('page', String(params.page));
    if (params?.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    return apiRequest(`/mobile/punches${qs ? `?${qs}` : ''}`, { token, organizationId });
  },

  submitMobilePunch(
    token: string,
    organizationId: string,
    body: SubmitMobilePunchInput,
  ): Promise<MobilePunchSyncItemResult> {
    return apiRequest('/mobile/punches', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  syncMobilePunchesBatch(
    token: string,
    organizationId: string,
    body: SyncMobilePunchesBatchInput,
  ): Promise<MobilePunchSyncBatchResult> {
    return apiRequest('/mobile/punches/sync', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  getMobilePrivacyPolicy(
    token: string,
    organizationId: string,
  ): Promise<MobilePrivacyPolicyRecord> {
    return apiRequest('/mobile/privacy', { token, organizationId });
  },

  updateMobilePrivacyPolicy(
    token: string,
    organizationId: string,
    body: UpdateMobilePrivacyInput,
  ): Promise<MobilePrivacyPolicyRecord> {
    return apiRequest('/mobile/privacy', {
      method: 'PATCH',
      token,
      organizationId,
      body,
    });
  },

  purgeExpiredLocationData(
    token: string,
    organizationId: string,
    body: MobileRetentionPurgeInput,
  ): Promise<{ coordinatesRedacted: number; photosRedacted: number }> {
    return apiRequest('/mobile/retention/purge', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  listMobileNotifications(
    token: string,
    organizationId: string,
  ): Promise<MobileNotificationRecord[]> {
    return apiRequest('/mobile/notifications', { token, organizationId });
  },

  markMobileNotificationRead(
    token: string,
    organizationId: string,
    notificationId: string,
  ): Promise<void> {
    return apiRequest(`/mobile/notifications/${notificationId}/read`, {
      method: 'POST',
      token,
      organizationId,
    });
  },

  // ─── Phase 7: Payroll, 13 Reports & Exports, Integrations, Notifications ─

  getPayrollPolicy(
    token: string,
    organizationId: string,
    branchId?: string,
  ): Promise<PayrollPolicyRecord> {
    return apiRequest(`/payroll/policy${branchId ? `?branchId=${branchId}` : ''}`, {
      token,
      organizationId,
    });
  },

  upsertPayrollPolicy(
    token: string,
    organizationId: string,
    body: UpsertPayrollPolicyInput,
  ): Promise<PayrollPolicyRecord> {
    return apiRequest('/payroll/policy', {
      method: 'PUT',
      token,
      organizationId,
      body,
    });
  },

  listPayrollPeriods(token: string, organizationId: string): Promise<PayrollPeriodRecord[]> {
    return apiRequest('/payroll/periods', { token, organizationId });
  },

  createPayrollPeriod(
    token: string,
    organizationId: string,
    body: CreatePayrollPeriodInput,
  ): Promise<PayrollPeriodRecord> {
    return apiRequest('/payroll/periods', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  getPayrollPeriodDetail(
    token: string,
    organizationId: string,
    periodId: string,
  ): Promise<{ period: PayrollPeriodRecord; summaries: PayrollSummaryRecord[] }> {
    return apiRequest(`/payroll/periods/${periodId}`, { token, organizationId });
  },

  calculatePayrollPeriod(
    token: string,
    organizationId: string,
    periodId: string,
    body: CalculatePayrollPeriodInput = {},
  ): Promise<{ period: PayrollPeriodRecord; summaries: PayrollSummaryRecord[] }> {
    return apiRequest(`/payroll/periods/${periodId}/calculate`, {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  lockPayrollPeriod(
    token: string,
    organizationId: string,
    periodId: string,
    body: LockPayrollPeriodInput = {},
  ): Promise<PayrollPeriodRecord> {
    return apiRequest(`/payroll/periods/${periodId}/lock`, {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  getReportCatalog(token: string, organizationId: string): Promise<ReportCatalogItem[]> {
    return apiRequest('/reports/catalog', { token, organizationId });
  },

  listReportExportJobs(token: string, organizationId: string): Promise<ReportExportJobRecord[]> {
    return apiRequest('/reports/jobs', { token, organizationId });
  },

  previewReport(
    token: string,
    organizationId: string,
    body: GenerateReportInput,
  ): Promise<ReportDataset> {
    return apiRequest('/reports/preview', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  async downloadReportExport(
    token: string,
    organizationId: string,
    body: GenerateReportInput,
  ): Promise<{ blob: Blob; fileName: string; sha256: string | null }> {
    const response = await fetch(`${API_BASE_URL}/api/v1/reports/export`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'x-organization-id': organizationId,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw new ApiClientError(
        response.status,
        'EXPORT_ERROR',
        `Report export failed (${response.status})`,
      );
    }

    const disp = response.headers.get('content-disposition') ?? '';
    const match = /filename="([^"]+)"/.exec(disp);
    const fileName = match?.[1] ?? `timeos-${body.reportType}.${body.format ?? 'xlsx'}`;
    const sha256 = response.headers.get('x-report-sha256');
    const blob = await response.blob();
    return { blob, fileName, sha256 };
  },

  listApiKeys(token: string, organizationId: string): Promise<IntegrationApiKeyRecord[]> {
    return apiRequest('/integrations/api-keys', { token, organizationId });
  },

  createApiKey(
    token: string,
    organizationId: string,
    body: CreateApiKeyInput,
  ): Promise<{ apiKey: IntegrationApiKeyRecord; plaintextKey: string }> {
    return apiRequest('/integrations/api-keys', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  revokeApiKey(token: string, organizationId: string, keyId: string): Promise<void> {
    return apiRequest(`/integrations/api-keys/${keyId}/revoke`, {
      method: 'POST',
      token,
      organizationId,
    });
  },

  listWebhooks(token: string, organizationId: string): Promise<WebhookSubscriptionRecord[]> {
    return apiRequest('/integrations/webhooks', { token, organizationId });
  },

  createWebhook(
    token: string,
    organizationId: string,
    body: CreateWebhookSubscriptionInput,
  ): Promise<{ webhook: WebhookSubscriptionRecord; signingSecret: string }> {
    return apiRequest('/integrations/webhooks', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  updateWebhook(
    token: string,
    organizationId: string,
    webhookId: string,
    body: UpdateWebhookSubscriptionInput,
  ): Promise<WebhookSubscriptionRecord> {
    return apiRequest(`/integrations/webhooks/${webhookId}`, {
      method: 'PATCH',
      token,
      organizationId,
      body,
    });
  },

  deleteWebhook(token: string, organizationId: string, webhookId: string): Promise<void> {
    return apiRequest(`/integrations/webhooks/${webhookId}`, {
      method: 'DELETE',
      token,
      organizationId,
    });
  },

  testWebhook(
    token: string,
    organizationId: string,
    webhookId: string,
  ): Promise<{
    delivered: boolean;
    status: string;
    httpStatus: number | null;
    errorMessage: string | null;
    logId: string;
  }> {
    return apiRequest(`/integrations/webhooks/${webhookId}/test`, {
      method: 'POST',
      token,
      organizationId,
    });
  },

  listIntegrationLogs(
    token: string,
    organizationId: string,
    limit = 30,
  ): Promise<IntegrationLogRecord[]> {
    return apiRequest(`/integrations/logs?limit=${limit}`, { token, organizationId });
  },

  retryIntegrationLog(
    token: string,
    organizationId: string,
    logId: string,
  ): Promise<IntegrationLogRecord> {
    return apiRequest(`/integrations/logs/${logId}/retry`, {
      method: 'POST',
      token,
      organizationId,
    });
  },

  listNotificationProviders(
    token: string,
    organizationId: string,
  ): Promise<NotificationProviderConfigRecord[]> {
    return apiRequest('/notifications/providers', { token, organizationId });
  },

  updateNotificationProvider(
    token: string,
    organizationId: string,
    channel: NotificationChannel,
    body: UpdateNotificationProviderInput,
  ): Promise<NotificationProviderConfigRecord> {
    return apiRequest(`/notifications/providers/${channel}`, {
      method: 'PATCH',
      token,
      organizationId,
      body,
    });
  },

  listNotificationTemplates(
    token: string,
    organizationId: string,
  ): Promise<NotificationTemplateRecord[]> {
    return apiRequest('/notifications/templates', { token, organizationId });
  },

  upsertNotificationTemplate(
    token: string,
    organizationId: string,
    body: UpsertNotificationTemplateInput,
  ): Promise<NotificationTemplateRecord> {
    return apiRequest('/notifications/templates', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  listNotificationPreferences(
    token: string,
    organizationId: string,
  ): Promise<NotificationPreferenceRecord[]> {
    return apiRequest('/notifications/preferences', { token, organizationId });
  },

  updateNotificationPreference(
    token: string,
    organizationId: string,
    body: UpdateNotificationPreferenceInput,
  ): Promise<NotificationPreferenceRecord> {
    return apiRequest('/notifications/preferences', {
      method: 'PATCH',
      token,
      organizationId,
      body,
    });
  },

  listNotificationDeliveries(
    token: string,
    organizationId: string,
  ): Promise<NotificationDeliveryRecord[]> {
    return apiRequest('/notifications/deliveries', { token, organizationId });
  },

  sendNotification(
    token: string,
    organizationId: string,
    body: SendNotificationInput,
  ): Promise<NotificationDeliveryRecord[]> {
    return apiRequest('/notifications/send', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  getIntelligenceOverview(
    token: string,
    organizationId: string,
    params?: { branchId?: string; startDate?: string; endDate?: string },
  ): Promise<WorkforceIntelligenceOverview> {
    const q = new URLSearchParams();
    if (params?.branchId) q.set('branchId', params.branchId);
    if (params?.startDate) q.set('startDate', params.startDate);
    if (params?.endDate) q.set('endDate', params.endDate);
    const qs = q.toString();
    return apiRequest(`/intelligence/overview${qs ? `?${qs}` : ''}`, { token, organizationId });
  },

  runIntelligenceScan(
    token: string,
    organizationId: string,
    body: RunIntelligenceScanInput,
  ): Promise<{ detectedCount: number; insights: WorkforceInsightRecord[] }> {
    return apiRequest('/intelligence/scan', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  updateInsightStatus(
    token: string,
    organizationId: string,
    insightId: string,
    body: UpdateInsightStatusInput,
  ): Promise<WorkforceInsightRecord> {
    return apiRequest(`/intelligence/insights/${insightId}`, {
      method: 'PATCH',
      token,
      organizationId,
      body,
    });
  },

  sendDocumentReminders(
    token: string,
    organizationId: string,
    body: SendDocumentRemindersInput,
  ): Promise<{ remindersEvaluated: number; notificationsDispatched: number }> {
    return apiRequest('/intelligence/documents/send-reminders', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  askAiAssistant(
    token: string,
    organizationId: string,
    body: AskAiAssistantInput,
  ): Promise<AiAssistantMessageRecord> {
    return apiRequest('/intelligence/assistant/ask', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  listAssistantHistory(
    token: string,
    organizationId: string,
  ): Promise<AiAssistantMessageRecord[]> {
    return apiRequest('/intelligence/assistant/history', { token, organizationId });
  },

  summarizeReport(
    token: string,
    organizationId: string,
    body: SummarizeReportInput,
  ): Promise<AiReportSummaryRecord> {
    return apiRequest('/intelligence/reports/summarize', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  getAiProviderConfig(token: string, organizationId: string): Promise<AiProviderConfigRecord> {
    return apiRequest('/intelligence/provider', { token, organizationId });
  },

  updateAiProviderConfig(
    token: string,
    organizationId: string,
    body: UpdateAiProviderConfigInput,
  ): Promise<AiProviderConfigRecord> {
    return apiRequest('/intelligence/provider', {
      method: 'PUT',
      token,
      organizationId,
      body,
    });
  },

  listPublicSubscriptionPlans(token: string): Promise<SubscriptionPlanRecord[]> {
    return apiRequest('/organizations/plans', { token });
  },

  registerOrganizationPending(
    token: string,
    body: RegisterOrganizationPendingInput,
  ): Promise<{
    organizationId: string;
    slug: string;
    status: string;
    defaultBranchId: string;
    membershipId: string;
  }> {
    return apiRequest('/organizations/register', { method: 'POST', token, body });
  },

  getCurrentSubscription(
    token: string,
    organizationId: string,
  ): Promise<TenantSubscriptionOverviewDto | null> {
    return apiRequest('/organizations/current/subscription', { token, organizationId });
  },

  listOrganizationSupportGrants(
    token: string,
    organizationId: string,
  ): Promise<SupportAccessGrantRecord[]> {
    return apiRequest('/organizations/current/support-access', { token, organizationId });
  },

  createOrganizationSupportGrant(
    token: string,
    organizationId: string,
    body: CreateSupportGrantInput,
  ): Promise<SupportAccessGrantRecord> {
    return apiRequest('/organizations/current/support-access', {
      method: 'POST',
      token,
      organizationId,
      body,
    });
  },

  revokeOrganizationSupportGrant(
    token: string,
    organizationId: string,
    grantId: string,
  ): Promise<SupportAccessGrantRecord> {
    return apiRequest(`/organizations/current/support-access/${grantId}`, {
      method: 'DELETE',
      token,
      organizationId,
    });
  },

  getPlatformHealth(token: string): Promise<PlatformSystemHealthDto> {
    return apiRequest('/platform/health', { token });
  },

  listPlatformPlans(token: string): Promise<SubscriptionPlanRecord[]> {
    return apiRequest('/platform/plans', { token });
  },

  createPlatformPlan(
    token: string,
    body: CreateSubscriptionPlanInput,
  ): Promise<SubscriptionPlanRecord> {
    return apiRequest('/platform/plans', { method: 'POST', token, body });
  },

  updatePlatformPlan(
    token: string,
    planId: string,
    body: UpdateSubscriptionPlanInput,
  ): Promise<SubscriptionPlanRecord> {
    return apiRequest(`/platform/plans/${planId}`, { method: 'PATCH', token, body });
  },

  listPlatformOrganizations(token: string): Promise<PlatformTenantSummaryDto[]> {
    return apiRequest('/platform/organizations', { token });
  },

  approvePlatformOrganization(
    token: string,
    organizationId: string,
    body: ApproveOrganizationInput,
  ): Promise<{ organizationId: string; status: string; planCode: string }> {
    return apiRequest(`/platform/organizations/${organizationId}/approve`, {
      method: 'POST',
      token,
      body,
    });
  },

  suspendPlatformOrganization(
    token: string,
    organizationId: string,
    body: SuspendOrganizationInput,
  ): Promise<{ organizationId: string; status: string; reason: string }> {
    return apiRequest(`/platform/organizations/${organizationId}/suspend`, {
      method: 'POST',
      token,
      body,
    });
  },

  reactivatePlatformOrganization(
    token: string,
    organizationId: string,
  ): Promise<{ organizationId: string; status: string }> {
    return apiRequest(`/platform/organizations/${organizationId}/reactivate`, {
      method: 'POST',
      token,
    });
  },

  updatePlatformTenantSubscription(
    token: string,
    organizationId: string,
    body: UpdateTenantSubscriptionInput,
  ): Promise<TenantSubscriptionOverviewDto> {
    return apiRequest(`/platform/organizations/${organizationId}/subscription`, {
      method: 'PATCH',
      token,
      body,
    });
  },

  recordPlatformUsageSnapshot(
    token: string,
    organizationId: string,
  ): Promise<OrganizationUsageSnapshotRecord> {
    return apiRequest(`/platform/organizations/${organizationId}/usage-snapshot`, {
      method: 'POST',
      token,
    });
  },

  listPlatformAuditLogs(
    token: string,
    params?: { targetOrganizationId?: string; page?: number; limit?: number },
  ): Promise<{ items: PlatformAuditLogRecord[]; total: number; page: number; limit: number }> {
    const q = new URLSearchParams();
    if (params?.targetOrganizationId) q.set('targetOrganizationId', params.targetOrganizationId);
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return apiRequest(`/platform/audit-logs${qs ? `?${qs}` : ''}`, { token });
  },

  listPlatformSupportGrants(token: string): Promise<SupportAccessGrantRecord[]> {
    return apiRequest('/platform/support-grants', { token });
  },

  getPlatformSupportView(
    token: string,
    organizationId: string,
  ): Promise<PlatformCustomerConfigViewDto> {
    return apiRequest(`/platform/organizations/${organizationId}/support-view`, { token });
  },

  updatePlatformCustomerConfig(
    token: string,
    organizationId: string,
    body: UpdateCustomerConfigInput,
  ): Promise<PlatformCustomerConfigViewDto> {
    return apiRequest(`/platform/organizations/${organizationId}/customer-config`, {
      method: 'PATCH',
      token,
      body,
    });
  },

  registerPlatformClient(
    token: string,
    body: PlatformRegisterClientInput,
  ): Promise<PlatformRegisterClientResultDto> {
    return apiRequest('/platform/organizations', {
      method: 'POST',
      token,
      body,
    });
  },

  uploadPlatformClientDocument(
    token: string,
    organizationId: string,
    body: UploadClientDocumentInput,
  ): Promise<PlatformClientDocumentRecord> {
    return apiRequest(`/platform/organizations/${organizationId}/documents`, {
      method: 'POST',
      token,
      body,
    });
  },

  fetchPlatformClientDocumentBlob(
    token: string,
    organizationId: string,
    documentId: string,
    download = false,
  ): Promise<{ blob: Blob; contentType: string }> {
    return fetchAuthorizedPdfBlob(`/platform/organizations/${organizationId}/documents/${documentId}/file`, {
      token,
      download,
    });
  },

  listPlatformUsers(token: string): Promise<PlatformUserDirectoryItemDto[]> {
    return apiRequest('/platform/users', { token });
  },

  triggerPlatformUserPasswordReset(
    token: string,
    userId: string,
  ): Promise<{ userId: string; email: string; sent: boolean }> {
    return apiRequest(`/platform/users/${userId}/password-reset`, {
      method: 'POST',
      token,
    });
  },

  uploadPlatformClientLogo(
    token: string,
    organizationId: string,
    body: UploadOrganizationLogoInput,
  ): Promise<OrganizationLogoUpdateResultDto> {
    return apiRequest(`/platform/organizations/${organizationId}/logo`, {
      method: 'POST',
      token,
      body,
    });
  },

  deletePlatformClientLogo(
    token: string,
    organizationId: string,
  ): Promise<OrganizationLogoUpdateResultDto> {
    return apiRequest(`/platform/organizations/${organizationId}/logo`, {
      method: 'DELETE',
      token,
    });
  },
};
