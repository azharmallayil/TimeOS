import type { ReportType } from './phase7';

export const AI_NON_ALTERATION_NOTICE =
  'Deterministic business rules remain the sole authority for attendance and payroll calculations. AI insights, predictions, and recommendations are advisory only and never silently alter attendance or payroll records.';

export const AI_PREDICTION_LABEL = 'Advisory Prediction / Recommendation';

export type AiProviderKind = 'deterministic_fallback' | 'ollama_local' | 'openai_compatible';

export interface AiProviderConfigRecord {
  organizationId: string;
  providerKind: AiProviderKind;
  displayName: string;
  modelName: string;
  endpointUrl: string | null;
  isEnabled: boolean;
  useDeterministicFallback: boolean;
  timeoutMs: number;
  temperature: number;
  hasSecretConfigured: boolean;
  updatedAt?: Date;
}

export type IntelligenceAnomalyCategory =
  | 'attendance_anomaly'
  | 'unusual_overtime'
  | 'repeated_missed_punch'
  | 'duplicate_identity'
  | 'suspicious_location'
  | 'document_expiry';

export type IntelligenceSeverity = 'info' | 'low' | 'medium' | 'high' | 'critical';

export type IntelligenceAlertStatus = 'open' | 'acknowledged' | 'dismissed' | 'resolved';

export interface WorkforceInsightRecord {
  id: string;
  organizationId: string;
  branchId: string | null;
  employeeId: string | null;
  category: IntelligenceAnomalyCategory;
  severity: IntelligenceSeverity;
  status: IntelligenceAlertStatus;
  fingerprint: string;
  title: string;
  summary: string;
  recommendation: string;
  isPrediction: boolean;
  confidenceScore: number;
  periodStart: string;
  periodEnd: string;
  dataScopeLabel: string;
  evidenceJson: Record<string, unknown>;
  providerUsed: string;
  acknowledgedBy: string | null;
  acknowledgedAt: Date | null;
  resolutionNote: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface BranchComparisonItem {
  branchId: string;
  branchName: string;
  branchCode: string;
  activeEmployees: number;
  scheduledDays: number;
  presentDays: number;
  absentDays: number;
  lateCount: number;
  missedPunchCount: number;
  overtimeHours: number;
  attendanceRatePct: number;
  absenteeismRatePct: number;
}

export interface AttendanceTrendPoint {
  date: string;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  missedPunchCount: number;
  overtimeHours: number;
  attendanceRatePct: number;
}

export interface StaffingAnalyticsSummary {
  totalActiveEmployees: number;
  scheduledEmployeeDays: number;
  coveredEmployeeDays: number;
  staffingCoveragePct: number;
  totalOvertimeHours: number;
  totalApprovedOvertimeHours: number;
  openExceptionsCount: number;
  expiringDocumentsCount: number;
  shiftDistribution: Record<string, number>;
}

export interface ShiftRecommendationItem {
  branchId: string | null;
  branchName: string;
  recommendedAction: string;
  targetShiftName: string;
  rationale: string;
  estimatedGapCount: number;
  isPrediction: true;
  label: string;
  periodStart: string;
  periodEnd: string;
  dataScopeLabel: string;
}

export interface DocumentExpiryReminderItem {
  documentId: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  branchId: string | null;
  branchName: string;
  documentType: string;
  title: string;
  expiresOn: string;
  daysRemaining: number;
  urgency: 'expired' | 'critical_7d' | 'warning_30d' | 'upcoming_60d';
}

export interface WorkforceIntelligenceOverview {
  periodStart: string;
  periodEnd: string;
  dataScopeLabel: string;
  notice: string;
  providerUsed: string;
  staffing: StaffingAnalyticsSummary;
  branchComparisons: BranchComparisonItem[];
  trends: AttendanceTrendPoint[];
  shiftRecommendations: ShiftRecommendationItem[];
  documentReminders: DocumentExpiryReminderItem[];
  insights: WorkforceInsightRecord[];
}

export type AiQueryIntent =
  | 'highest_absenteeism_branch'
  | 'approved_overtime_threshold'
  | 'repeated_missed_punches'
  | 'compare_branches'
  | 'expiring_documents'
  | 'attendance_anomalies'
  | 'staffing_overview'
  | 'shift_recommendations'
  | 'general_summary';

export interface AiCitationItem {
  label: string;
  value: string;
  entityType?: string;
  entityId?: string;
}

export interface AiAssistantMessageRecord {
  id: string;
  sessionId: string;
  organizationId: string;
  userId: string;
  role: 'user' | 'assistant';
  question: string;
  answer: string;
  detectedIntent: AiQueryIntent;
  periodStart: string;
  periodEnd: string;
  dataScopeLabel: string;
  isPrediction: boolean;
  providerUsed: string;
  usedFallback: boolean;
  citations: AiCitationItem[];
  createdAt: Date;
}

export interface AiReportSummaryRecord {
  reportType: ReportType;
  title: string;
  periodStart: string;
  periodEnd: string;
  dataScopeLabel: string;
  isPrediction: boolean;
  predictionLabel: string;
  summaryText: string;
  highlights: string[];
  recommendations: string[];
  providerUsed: string;
  usedFallback: boolean;
  generatedAtUtc: string;
}
