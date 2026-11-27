import type { ScheduleBlockDefinition, ShiftType } from './attendance';

export type EmployeeDocumentStatus = 'valid' | 'expiring_soon' | 'expired' | 'archived';

export interface EmployeeDocumentRecord {
  id: string;
  organizationId: string;
  employeeId: string;
  documentType: string;
  title: string;
  documentNumber: string | null;
  storagePath: string | null;
  storageBucket?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  fileSizeBytes?: number | null;
  issuedOn: string | null;
  expiresOn: string | null;
  status: EmployeeDocumentStatus;
  uploadedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface BulkEmployeeImportRowResult {
  rowNumber: number;
  employeeCode: string;
  status: 'created' | 'updated' | 'error' | 'preview';
  message: string;
}

export interface BulkEmployeeImportResult {
  dryRun: boolean;
  totalRows: number;
  createdCount: number;
  errorCount: number;
  results: BulkEmployeeImportRowResult[];
}

export interface ShiftTemplateRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  ruleSetId: string | null;
  name: string;
  code: string;
  shiftType: ShiftType;
  colorHex: string;
  startTime: string;
  endTime: string;
  isOvernight: boolean;
  breakMinutes: number;
  paidBreak: boolean;
  graceLateMinutes: number;
  graceEarlyMinutes: number;
  scheduleBlocks: ScheduleBlockDefinition[];
  minStaffCount: number;
  minRestHoursBefore: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ShiftPatternEntry {
  dayIndex: number;
  isOffDay: boolean;
  shiftTemplateId: string | null;
  label: string;
}

export interface ShiftPatternRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  name: string;
  code: string;
  description: string | null;
  anchorDate: string;
  cycleDays: number;
  patternEntries: ShiftPatternEntry[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type RosterEntryStatus = 'scheduled' | 'swapped' | 'cancelled' | 'completed';

export interface RosterEntryRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  employeeId: string;
  employeeCode?: string | null;
  employeeName?: string | null;
  rosterDate: string;
  shiftTemplateId: string | null;
  shiftPatternId: string | null;
  ruleSetId: string | null;
  shiftName: string;
  startTime: string | null;
  endTime: string | null;
  isOvernight: boolean;
  isOffDay: boolean;
  status: RosterEntryStatus;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RosterConflictRecord {
  type: 'insufficient_rest' | 'leave_conflict' | 'understaffed';
  severity: 'warning' | 'critical';
  rosterDate: string;
  employeeId: string | null;
  branchId: string | null;
  description: string;
}

export interface RosterHistoryRecord {
  id: string;
  organizationId: string;
  rosterEntryId: string | null;
  employeeId: string;
  rosterDate: string;
  action: 'assigned' | 'updated' | 'bulk_assigned' | 'swapped' | 'cancelled';
  previousSnapshot: Record<string, unknown>;
  newSnapshot: Record<string, unknown>;
  actorUserId: string | null;
  notes: string | null;
  createdAt: Date;
}

export type ShiftSwapStatus =
  | 'pending_peer'
  | 'pending_manager'
  | 'approved'
  | 'rejected'
  | 'cancelled';

export interface ShiftSwapRequestRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  requesterEmployeeId: string;
  requesterEmployeeName?: string | null;
  requesterRosterId: string;
  requesterDate: string;
  targetEmployeeId: string;
  targetEmployeeName?: string | null;
  targetRosterId: string;
  targetDate: string;
  reason: string;
  status: ShiftSwapStatus;
  peerRespondedAt: Date | null;
  managerReviewedBy: string | null;
  managerReviewedAt: Date | null;
  reviewNote: string | null;
  createdAt: Date;
}

export type LeaveCategory = 'annual' | 'sick' | 'emergency' | 'unpaid' | 'custom';

export interface LeaveTypeRecord {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  category: LeaveCategory;
  isPaid: boolean;
  defaultAnnualDays: number;
  monthlyAccrualDays: number;
  maxCarryoverDays: number;
  requiresApproval: boolean;
  requiresDocument: boolean;
  allowNegativeBalance: boolean;
  minNoticeDays: number;
  colorHex: string;
  isActive: boolean;
  createdAt: Date;
}

export interface LeaveBalanceRecord {
  id: string;
  organizationId: string;
  employeeId: string;
  employeeCode?: string | null;
  employeeName?: string | null;
  leaveTypeId: string;
  leaveTypeName?: string;
  leaveTypeCode?: string;
  balanceYear: number;
  entitledDays: number;
  accruedDays: number;
  carriedOverDays: number;
  usedDays: number;
  pendingDays: number;
  adjustedDays: number;
  availableDays: number;
  lastAccruedAt: Date | null;
}

export type LeaveRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface ApprovalHistoryStep {
  step: number;
  actorUserId: string;
  action: 'approved' | 'rejected';
  note: string | null;
  timestamp: string;
}

export interface LeaveRequestRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  employeeId: string;
  employeeCode?: string | null;
  employeeName?: string | null;
  leaveTypeId: string;
  leaveTypeName?: string;
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  halfDayPeriod: 'morning' | 'afternoon' | null;
  totalDays: number;
  reason: string;
  attachmentUrl: string | null;
  status: LeaveRequestStatus;
  workflowId: string | null;
  currentStep: number;
  totalSteps: number;
  approvalHistory: ApprovalHistoryStep[];
  finalDecisionBy: string | null;
  finalDecisionAt: Date | null;
  rejectionReason: string | null;
  createdAt: Date;
}

export interface OvertimeRuleRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  name: string;
  code: string;
  weekdayMultiplier: number;
  weekendMultiplier: number;
  holidayMultiplier: number;
  minBlockMinutes: number;
  maxDailyMinutes: number;
  maxMonthlyMinutes: number;
  requiresPreApproval: boolean;
  isDefault: boolean;
  isActive: boolean;
  createdAt: Date;
}

export type OvertimeRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface OvertimeRequestRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  employeeId: string;
  employeeCode?: string | null;
  employeeName?: string | null;
  overtimeRuleId: string | null;
  workDate: string;
  startTime: string | null;
  endTime: string | null;
  requestedMinutes: number;
  approvedMinutes: number;
  calculatedMinutes: number;
  reason: string;
  status: OvertimeRequestStatus;
  workflowId: string | null;
  currentStep: number;
  totalSteps: number;
  approvalHistory: ApprovalHistoryStep[];
  reviewedBy: string | null;
  reviewedAt: Date | null;
  reviewNote: string | null;
  createdAt: Date;
}

export interface OvertimeComparisonRecord {
  employeeId: string;
  employeeCode: string | null;
  employeeName: string | null;
  workDate: string;
  calculatedOvertimeMinutes: number;
  approvedOvertimeMinutes: number;
  varianceMinutes: number;
}

export type HolidayScope = 'national' | 'company' | 'branch' | 'employee';

export interface HolidayRecord {
  id: string;
  organizationId: string;
  scope: HolidayScope;
  branchId: string | null;
  employeeId: string | null;
  countryCode: string | null;
  holidayDate: string;
  holidayYear: number;
  name: string;
  isPaid: boolean;
  overtimeMultiplier: number;
  isRecurring: boolean;
  description: string | null;
  createdAt: Date;
}

export interface AnnouncementRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  title: string;
  body: string;
  priority: 'normal' | 'important' | 'urgent';
  publishedAt: Date;
  expiresAt: Date | null;
  isActive: boolean;
  createdBy: string | null;
  createdAt: Date;
}
