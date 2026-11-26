export const PAYROLL_COMPLIANCE_DISCLAIMER =
  'TimeOS Payroll Preparation outputs attendance-derived preparation metrics only and is not a certified Saudi labor, GOSI, tax, or Wage Protection System (WPS) compliance payroll engine.';

export const WHATSAPP_PROVIDER_COST_NOTICE =
  'WhatsApp Business requires a separate paid third-party Business Solution Provider (BSP) or Meta Cloud API billing account; messaging charges are not free or included by default.';

export type PayrollPeriodStatus = 'draft' | 'calculated' | 'locked';

export interface PayrollPolicyRecord {
  id?: string;
  organizationId: string;
  branchId: string | null;
  name: string;
  standardWorkingDaysPerMonth: number;
  standardDailyHours: number;
  lateGraceMinutes: number;
  lateDeductionMultiplier: number;
  earlyLeaveGraceMinutes: number;
  earlyLeaveDeductionMultiplier: number;
  overtimeMultiplier: number;
  weekendOvertimeMultiplier: number;
  deductUnpaidLeave: boolean;
  deductAbsences: boolean;
  countApprovedAdjustments: boolean;
  complianceDisclaimer: string;
  isDefault: boolean;
  updatedAt?: Date;
}

export interface PayrollPeriodRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  policyId: string | null;
  periodCode: string;
  label: string;
  startDate: string;
  endDate: string;
  status: PayrollPeriodStatus;
  employeeCount: number;
  totalPayableDays: number;
  totalOvertimeHours: number;
  digestSha256: string | null;
  calculatedAt: Date | null;
  calculatedBy: string | null;
  lockedAt: Date | null;
  lockedBy: string | null;
  lockNote: string | null;
  complianceDisclaimer: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PayrollSummaryRecord {
  id: string;
  organizationId: string;
  payrollPeriodId: string;
  employeeId: string;
  employeeCode?: string;
  employeeName?: string;
  branchId: string | null;
  departmentId: string | null;
  workingDays: number;
  presentDays: number;
  absentDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  payableDays: number;
  regularMinutes: number;
  overtimeMinutes: number;
  overtimeHours: number;
  lateMinutes: number;
  lateDeductionMinutes: number;
  earlyLeaveMinutes: number;
  earlyDeductionMinutes: number;
  approvedAdjustmentCount: number;
  adjustmentMinutes: number;
  notes: string[];
  calculatedAt: Date;
}

export type ReportType =
  | 'daily_attendance'
  | 'monthly_attendance'
  | 'employee_timesheet'
  | 'branch_attendance'
  | 'department_attendance'
  | 'absence'
  | 'late_arrival'
  | 'early_departure'
  | 'overtime'
  | 'shift_allocation'
  | 'leave_balance'
  | 'device_health'
  | 'payroll_summary';

export type ReportFormat = 'xlsx' | 'pdf' | 'csv' | 'json';

export interface ReportCatalogItem {
  reportType: ReportType;
  title: string;
  description: string;
  supportedFormats: ReportFormat[];
  requiresPayrollPeriod?: boolean;
}

export interface ReportDataset {
  reportType: ReportType;
  title: string;
  subtitle: string;
  generatedAtUtc: string;
  disclaimer: string | null;
  columns: Array<{ key: string; label: string; align?: 'left' | 'right' }>;
  rows: Array<Record<string, string | number | boolean | null>>;
}

export interface ReportExportJobRecord {
  id: string;
  organizationId: string;
  reportType: ReportType;
  format: ReportFormat;
  filters: Record<string, unknown>;
  rowCount: number;
  fileName: string;
  fileSha256: string;
  status: 'pending' | 'completed' | 'failed';
  errorMessage: string | null;
  createdBy: string | null;
  completedAt: Date;
  createdAt: Date;
}

export type IntegrationApiKeyScope =
  | 'employees:read'
  | 'employees:write'
  | 'attendance:read'
  | 'payroll:export'
  | 'webhooks:manage';

export interface IntegrationApiKeyRecord {
  id: string;
  organizationId: string;
  name: string;
  keyPrefix: string;
  scopes: IntegrationApiKeyScope[];
  isActive: boolean;
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export type WebhookEventType =
  | 'attendance.calculated'
  | 'payroll.locked'
  | 'employee.imported'
  | 'leave.approved'
  | 'device.offline'
  | 'webhook.test';

export interface WebhookSubscriptionRecord {
  id: string;
  organizationId: string;
  name: string;
  targetUrl: string;
  events: WebhookEventType[];
  secretPrefix: string;
  maxRetries: number;
  isActive: boolean;
  lastDeliveryAt: Date | null;
  lastDeliveryStatus: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IntegrationLogRecord {
  id: string;
  organizationId: string;
  direction: 'inbound' | 'outbound';
  channel: 'rest_api' | 'webhook' | 'employee_import' | 'payroll_export';
  eventType: string;
  webhookSubscriptionId: string | null;
  apiKeyId: string | null;
  status: 'pending' | 'delivered' | 'retrying' | 'dead_letter' | 'completed' | 'failed';
  httpStatus: number | null;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAt: Date | null;
  requestSummary: Record<string, unknown>;
  responseSummary: Record<string, unknown>;
  errorMessage: string | null;
  lastAttemptAt: Date;
  createdAt: Date;
}

export type NotificationChannel = 'in_app' | 'email' | 'push' | 'whatsapp';

export type NotificationPreferenceCategory =
  | 'attendance_exception'
  | 'leave_status'
  | 'overtime_status'
  | 'shift_swap'
  | 'payroll_locked'
  | 'announcement'
  | 'device_offline'
  | 'system';

export interface NotificationProviderConfigRecord {
  id?: string;
  organizationId: string;
  channel: NotificationChannel;
  providerName: string;
  isEnabled: boolean;
  isPaidExternalProvider: boolean;
  costNotice: string | null;
  endpointUrl: string | null;
  senderIdentity: string | null;
  configMetadata: Record<string, unknown>;
  hasSecretConfigured: boolean;
  updatedAt?: Date;
}

export interface NotificationTemplateRecord {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  channel: NotificationChannel;
  category: NotificationPreferenceCategory;
  subjectTemplate: string | null;
  bodyTemplate: string;
  variables: string[];
  isActive: boolean;
  updatedAt: Date;
}

export interface NotificationPreferenceRecord {
  id?: string;
  organizationId: string;
  userId: string | null;
  category: NotificationPreferenceCategory;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
  whatsappEnabled: boolean;
  updatedAt?: Date;
}

export interface NotificationDeliveryRecord {
  id: string;
  organizationId: string;
  channel: NotificationChannel;
  providerName: string;
  templateId: string | null;
  recipientUserId: string | null;
  recipientAddress: string | null;
  category: string;
  subject: string | null;
  renderedBody: string;
  status: 'queued' | 'sent' | 'skipped' | 'failed';
  providerMessageId: string | null;
  errorMessage: string | null;
  createdAt: Date;
}
