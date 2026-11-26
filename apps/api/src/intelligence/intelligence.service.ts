import { Injectable } from '@nestjs/common';
import type { Json, Tables, TypedSupabaseClient } from '@timeos/database';
import {
  AI_NON_ALTERATION_NOTICE,
  AI_PREDICTION_LABEL,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  computeWorkforceAnalytics,
  detectAttendanceAndPunchAnomalies,
  detectDuplicateIdentities,
  detectSuspiciousLocationPatterns,
  evaluateDocumentExpiryReminders,
  parseWorkforceQuestionIntent,
  type AiAssistantMessageRecord,
  type AiCitationItem,
  type AiProviderConfigRecord,
  type AiReportSummaryRecord,
  type AuthContext,
  type IntelligenceAlertStatus,
  type IntelligenceAnomalyCategory,
  type IntelligenceBranchRow,
  type IntelligenceDailySummaryRow,
  type IntelligenceDocumentRow,
  type IntelligenceEmployeeRow,
  type IntelligenceMobileEventRow,
  type IntelligenceRosterRow,
  type IntelligenceSeverity,
  type IntelligenceShiftTemplateRow,
  type WorkforceInsightRecord,
  type WorkforceIntelligenceOverview,
} from '@timeos/shared';
import type {
  AskAiAssistantInput,
  RunIntelligenceScanInput,
  SendDocumentRemindersInput,
  SummarizeReportInput,
  UpdateAiProviderConfigInput,
  UpdateInsightStatusInput,
} from '@timeos/validation';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ReportsService } from '../reports/reports.service';
import { SupabaseService } from '../supabase/supabase.service';
import {
  assertBranchAccess,
  hasFullHrVisibility,
  hasHrAdminPermission,
} from '../workforce/workforce-scope.helper';
import { AiProviderService } from './ai-provider.service';

interface ResolvedIntelligenceScope {
  organizationId: string;
  hasHrScope: boolean;
  canSeeDuplicateIdentity: boolean;
  allowedBranchIds: string[] | null;
  scopedEmployeeId: string | null;
  dataScopeLabel: string;
}

interface ScopedDataset {
  scope: ResolvedIntelligenceScope;
  periodStart: string;
  periodEnd: string;
  branches: IntelligenceBranchRow[];
  employees: IntelligenceEmployeeRow[];
  summaries: IntelligenceDailySummaryRow[];
  mobileEvents: IntelligenceMobileEventRow[];
  approvedOvertimeByEmployee: Map<string, number>;
  approvedOvertimeTotalHours: number;
  documents: IntelligenceDocumentRow[];
  rosterEntries: IntelligenceRosterRow[];
  shiftTemplates: IntelligenceShiftTemplateRow[];
  openExceptionsCount: number;
}

function defaultPeriodBounds(startDate?: string, endDate?: string): {
  periodStart: string;
  periodEnd: string;
} {
  const now = new Date();
  const monthStart = `${now.toISOString().slice(0, 7)}-01`;
  const today = now.toISOString().slice(0, 10);
  return {
    periodStart: startDate ?? monthStart,
    periodEnd: endDate ?? today,
  };
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

@Injectable()
export class IntelligenceService {
  constructor(
    private readonly auditService: AuditService,
    private readonly supabaseService: SupabaseService,
    private readonly aiProviderService: AiProviderService,
    private readonly reportsService: ReportsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private getWriter(fallback: TypedSupabaseClient): TypedSupabaseClient {
    return this.supabaseService.hasAdminClient() ? this.supabaseService.getAdminClient() : fallback;
  }

  private resolveScope(
    authContext: AuthContext,
    requestedBranchId?: string,
  ): ResolvedIntelligenceScope {
    const organizationId = authContext.activeOrganizationId as string;
    if (requestedBranchId) {
      assertBranchAccess(authContext, requestedBranchId);
    }

    const membership = authContext.activeMembership;
    const hasHrScope =
      hasFullHrVisibility(authContext) || authContext.permissions.includes('reports.read');

    let allowedBranchIds: string[] | null = null;
    if (requestedBranchId) {
      allowedBranchIds = [requestedBranchId];
    } else if (membership?.branchScopeMode === 'assigned') {
      allowedBranchIds = membership.branchIds;
    }

    if (!hasHrScope) {
      const selfEmpId = membership?.employeeId ?? null;
      if (!selfEmpId) {
        throw new ForbiddenError(
          'Your account requires an active employee link or HR/report permissions for Workforce Intelligence.',
        );
      }
      return {
        organizationId,
        hasHrScope: false,
        canSeeDuplicateIdentity: false,
        allowedBranchIds,
        scopedEmployeeId: selfEmpId,
        dataScopeLabel: 'Self-Service Scope (Own Employee Record Only)',
      };
    }

    const branchLabel = requestedBranchId
      ? 'Single Selected Branch'
      : allowedBranchIds !== null
        ? `Branch-Scoped (${allowedBranchIds.length} assigned branch${allowedBranchIds.length === 1 ? '' : 'es'})`
        : 'Organization-Wide (All Authorized Branches)';

    return {
      organizationId,
      hasHrScope: true,
      canSeeDuplicateIdentity:
        authContext.permissions.includes('employees.read') ||
        authContext.permissions.includes('employees.manage'),
      allowedBranchIds,
      scopedEmployeeId: null,
      dataScopeLabel: branchLabel,
    };
  }

  private async loadScopedDataset(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    requestedBranchId?: string,
    startDate?: string,
    endDate?: string,
  ): Promise<ScopedDataset> {
    const scope = this.resolveScope(authContext, requestedBranchId);
    const { periodStart, periodEnd } = defaultPeriodBounds(startDate, endDate);

    if (scope.allowedBranchIds !== null && scope.allowedBranchIds.length === 0) {
      return {
        scope,
        periodStart,
        periodEnd,
        branches: [],
        employees: [],
        summaries: [],
        mobileEvents: [],
        approvedOvertimeByEmployee: new Map(),
        approvedOvertimeTotalHours: 0,
        documents: [],
        rosterEntries: [],
        shiftTemplates: [],
        openExceptionsCount: 0,
      };
    }

    let branchQuery = supabase
      .from('branches')
      .select('id, name, code')
      .eq('organization_id', scope.organizationId)
      .order('name', { ascending: true });
    if (scope.allowedBranchIds) {
      branchQuery = branchQuery.in('id', scope.allowedBranchIds);
    }

    let empQuery = supabase
      .from('employees')
      .select('id, employee_code, first_name, last_name, email, phone, branch_id, is_active')
      .eq('organization_id', scope.organizationId)
      .limit(1000);
    if (scope.scopedEmployeeId) {
      empQuery = empQuery.eq('id', scope.scopedEmployeeId);
    } else if (scope.allowedBranchIds) {
      empQuery = empQuery.in('branch_id', scope.allowedBranchIds);
    }

    let sumQuery = supabase
      .from('attendance_daily_summaries')
      .select(
        'employee_id, branch_id, work_date, status, overtime_minutes, late_minutes, net_work_minutes, punch_count, shift_label, has_open_exception',
      )
      .eq('organization_id', scope.organizationId)
      .gte('work_date', periodStart)
      .lte('work_date', periodEnd)
      .limit(3000);
    if (scope.scopedEmployeeId) {
      sumQuery = sumQuery.eq('employee_id', scope.scopedEmployeeId);
    } else if (scope.allowedBranchIds) {
      sumQuery = sumQuery.in('branch_id', scope.allowedBranchIds);
    }

    let mobQuery = supabase
      .from('mobile_attendance_events')
      .select(
        'id, employee_id, branch_id, mobile_device_id, occurred_at_utc, latitude, longitude, location_verification_status',
      )
      .eq('organization_id', scope.organizationId)
      .gte('occurred_at_utc', `${periodStart}T00:00:00.000Z`)
      .lte('occurred_at_utc', `${periodEnd}T23:59:59.999Z`)
      .limit(2000);
    if (scope.scopedEmployeeId) {
      mobQuery = mobQuery.eq('employee_id', scope.scopedEmployeeId);
    } else if (scope.allowedBranchIds) {
      mobQuery = mobQuery.in('branch_id', scope.allowedBranchIds);
    }

    let otQuery = supabase
      .from('overtime_requests')
      .select('employee_id, branch_id, work_date, approved_minutes, requested_minutes')
      .eq('organization_id', scope.organizationId)
      .eq('status', 'approved')
      .gte('work_date', periodStart)
      .lte('work_date', periodEnd)
      .limit(2000);
    if (scope.scopedEmployeeId) {
      otQuery = otQuery.eq('employee_id', scope.scopedEmployeeId);
    } else if (scope.allowedBranchIds) {
      otQuery = otQuery.in('branch_id', scope.allowedBranchIds);
    }

    let docQuery = supabase
      .from('employee_documents')
      .select('id, employee_id, document_type, title, expires_on, status')
      .eq('organization_id', scope.organizationId)
      .not('expires_on', 'is', null)
      .limit(1000);
    if (scope.scopedEmployeeId) {
      docQuery = docQuery.eq('employee_id', scope.scopedEmployeeId);
    }

    let rosterQuery = supabase
      .from('roster_entries')
      .select('branch_id, roster_date, shift_name, is_off_day')
      .eq('organization_id', scope.organizationId)
      .gte('roster_date', periodStart)
      .lte('roster_date', periodEnd)
      .limit(3000);
    if (scope.scopedEmployeeId) {
      rosterQuery = rosterQuery.eq('employee_id', scope.scopedEmployeeId);
    } else if (scope.allowedBranchIds) {
      rosterQuery = rosterQuery.in('branch_id', scope.allowedBranchIds);
    }

    const templateQuery = supabase
      .from('shift_templates')
      .select('branch_id, name, min_staff_count, is_active')
      .eq('organization_id', scope.organizationId)
      .eq('is_active', true);

    const [branchRes, empRes, sumRes, mobRes, otRes, docRes, rosterRes, templateRes] =
      await Promise.all([
        branchQuery,
        empQuery,
        sumQuery,
        mobQuery,
        otQuery,
        docQuery,
        rosterQuery,
        templateQuery,
      ]);

    const firstErr =
      branchRes.error ??
      empRes.error ??
      sumRes.error ??
      mobRes.error ??
      otRes.error ??
      docRes.error ??
      rosterRes.error ??
      templateRes.error;
    if (firstErr) {
      throw new ValidationError(firstErr.message);
    }

    const branches: IntelligenceBranchRow[] = (branchRes.data ?? []).map((b) => ({
      id: b.id,
      name: b.name,
      code: b.code,
    }));
    const branchNameMap = new Map(branches.map((b) => [b.id, b.name]));

    const employees: IntelligenceEmployeeRow[] = (empRes.data ?? []).map((e) => ({
      id: e.id,
      employeeCode: e.employee_code,
      firstName: e.first_name,
      lastName: e.last_name,
      email: e.email,
      phone: e.phone,
      branchId: e.branch_id,
      branchName: (e.branch_id && branchNameMap.get(e.branch_id)) || 'Unassigned Branch',
      isActive: e.is_active,
    }));
    const allowedEmployeeIds = new Set(employees.map((e) => e.id));

    const summaries: IntelligenceDailySummaryRow[] = (sumRes.data ?? [])
      .filter((s) => allowedEmployeeIds.has(s.employee_id))
      .map((s) => ({
        employeeId: s.employee_id,
        branchId: s.branch_id,
        workDate: s.work_date,
        status: s.status,
        overtimeMinutes: s.overtime_minutes,
        lateMinutes: s.late_minutes,
        netWorkMinutes: s.net_work_minutes,
        punchCount: s.punch_count,
        shiftLabel: s.shift_label,
        hasOpenException: s.has_open_exception,
      }));

    const mobileEvents: IntelligenceMobileEventRow[] = (mobRes.data ?? [])
      .filter((m) => allowedEmployeeIds.has(m.employee_id))
      .map((m) => ({
        id: m.id,
        employeeId: m.employee_id,
        branchId: m.branch_id,
        mobileDeviceId: m.mobile_device_id,
        occurredAtUtc: m.occurred_at_utc,
        latitude: m.latitude !== null ? Number(m.latitude) : null,
        longitude: m.longitude !== null ? Number(m.longitude) : null,
        verificationStatus: m.location_verification_status,
        locationName: null,
      }));

    const approvedOvertimeByEmployee = new Map<string, number>();
    let totalApprovedMinutes = 0;
    for (const row of otRes.data ?? []) {
      if (!allowedEmployeeIds.has(row.employee_id)) continue;
      const mins = row.approved_minutes > 0 ? row.approved_minutes : row.requested_minutes;
      totalApprovedMinutes += mins;
      approvedOvertimeByEmployee.set(
        row.employee_id,
        (approvedOvertimeByEmployee.get(row.employee_id) ?? 0) + mins,
      );
    }

    const documents: IntelligenceDocumentRow[] = (docRes.data ?? [])
      .filter((d) => allowedEmployeeIds.has(d.employee_id))
      .map((d) => ({
        id: d.id,
        employeeId: d.employee_id,
        documentType: d.document_type,
        title: d.title,
        expiresOn: d.expires_on,
        status: d.status,
      }));

    const rosterEntries: IntelligenceRosterRow[] = (rosterRes.data ?? []).map((r) => ({
      branchId: r.branch_id,
      rosterDate: r.roster_date,
      shiftName: r.shift_name,
      isOffDay: r.is_off_day,
    }));

    const shiftTemplates: IntelligenceShiftTemplateRow[] = (templateRes.data ?? []).map((st) => ({
      branchId: st.branch_id,
      name: st.name,
      minStaffCount: st.min_staff_count,
      isActive: st.is_active,
    }));

    const openExceptionsCount = summaries.filter((s) => s.hasOpenException).length;

    return {
      scope,
      periodStart,
      periodEnd,
      branches,
      employees,
      summaries,
      mobileEvents,
      approvedOvertimeByEmployee,
      approvedOvertimeTotalHours: roundTwo(totalApprovedMinutes / 60),
      documents,
      rosterEntries,
      shiftTemplates,
      openExceptionsCount,
    };
  }

  private mapInsightRow(row: Tables<'workforce_insights'>): WorkforceInsightRecord {
    return {
      id: row.id,
      organizationId: row.organization_id,
      branchId: row.branch_id,
      employeeId: row.employee_id,
      category: row.category as IntelligenceAnomalyCategory,
      severity: row.severity as IntelligenceSeverity,
      status: row.status as IntelligenceAlertStatus,
      fingerprint: row.fingerprint,
      title: row.title,
      summary: row.summary,
      recommendation: row.recommendation,
      isPrediction: row.is_prediction,
      confidenceScore: Number(row.confidence_score),
      periodStart: row.period_start,
      periodEnd: row.period_end,
      dataScopeLabel: row.data_scope_label,
      evidenceJson: (row.evidence_json as Record<string, unknown>) ?? {},
      providerUsed: row.provider_used,
      acknowledgedBy: row.acknowledged_by,
      acknowledgedAt: row.acknowledged_at ? new Date(row.acknowledged_at) : null,
      resolutionNote: row.resolution_note,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  private async listScopedPersistedInsights(
    supabase: TypedSupabaseClient,
    scope: ResolvedIntelligenceScope,
  ): Promise<WorkforceInsightRecord[]> {
    let q = supabase
      .from('workforce_insights')
      .select('*')
      .eq('organization_id', scope.organizationId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (scope.scopedEmployeeId) {
      q = q.eq('employee_id', scope.scopedEmployeeId);
    } else if (scope.allowedBranchIds) {
      q = q.in('branch_id', scope.allowedBranchIds);
    }

    const { data, error } = await q;
    if (error) throw new ValidationError(error.message);

    return (data ?? [])
      .filter((row) => scope.canSeeDuplicateIdentity || row.category !== 'duplicate_identity')
      .map((row) => this.mapInsightRow(row));
  }

  async getOverview(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    params: { branchId?: string; startDate?: string; endDate?: string },
  ): Promise<WorkforceIntelligenceOverview> {
    const [dataset, providerConfig] = await Promise.all([
      this.loadScopedDataset(
        supabase,
        authContext,
        params.branchId,
        params.startDate,
        params.endDate,
      ),
      this.aiProviderService.getProviderConfig(supabase, authContext),
    ]);

    const { reminders } = evaluateDocumentExpiryReminders({
      employees: dataset.employees,
      documents: dataset.documents,
      referenceDateIso: new Date().toISOString().slice(0, 10),
      horizonDays: 60,
    });

    const analytics = computeWorkforceAnalytics({
      branches: dataset.branches,
      employees: dataset.employees,
      summaries: dataset.summaries,
      rosterEntries: dataset.rosterEntries,
      shiftTemplates: dataset.shiftTemplates,
      approvedOvertimeHoursTotal: dataset.approvedOvertimeTotalHours,
      openExceptionsCount: dataset.openExceptionsCount,
      expiringDocumentsCount: reminders.length,
      periodStart: dataset.periodStart,
      periodEnd: dataset.periodEnd,
      dataScopeLabel: dataset.scope.dataScopeLabel,
    });

    const insights = await this.listScopedPersistedInsights(supabase, dataset.scope);

    return {
      periodStart: dataset.periodStart,
      periodEnd: dataset.periodEnd,
      dataScopeLabel: dataset.scope.dataScopeLabel,
      notice: AI_NON_ALTERATION_NOTICE,
      providerUsed:
        providerConfig.isEnabled && providerConfig.providerKind !== 'deterministic_fallback'
          ? `${providerConfig.providerKind}:${providerConfig.modelName}`
          : 'deterministic_fallback',
      staffing: analytics.staffing,
      branchComparisons: analytics.branchComparisons,
      trends: analytics.trends,
      shiftRecommendations: analytics.shiftRecommendations,
      documentReminders: reminders,
      insights,
    };
  }

  async runDetectionScan(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: RunIntelligenceScanInput,
  ): Promise<{ detectedCount: number; insights: WorkforceInsightRecord[] }> {
    if (!hasHrAdminPermission(authContext) && !authContext.permissions.includes('attendance.approve')) {
      throw new ForbiddenError('Only HR or attendance managers may initiate anomaly detection scans');
    }

    const dataset = await this.loadScopedDataset(
      supabase,
      authContext,
      input.branchId,
      input.startDate,
      input.endDate,
    );

    const attendanceAnomalies = detectAttendanceAndPunchAnomalies({
      employees: dataset.employees,
      summaries: dataset.summaries,
      periodStart: dataset.periodStart,
      periodEnd: dataset.periodEnd,
      overtimeSpikeMinutesThreshold: input.overtimeSpikeMinutesThreshold,
      missedPunchThreshold: input.missedPunchThreshold,
    });

    const duplicateDrafts = dataset.scope.canSeeDuplicateIdentity
      ? detectDuplicateIdentities({
          employees: dataset.employees,
          periodStart: dataset.periodStart,
          periodEnd: dataset.periodEnd,
        })
      : [];

    const locationDrafts = detectSuspiciousLocationPatterns({
      employees: dataset.employees,
      mobileEvents: dataset.mobileEvents,
      periodStart: dataset.periodStart,
      periodEnd: dataset.periodEnd,
    });

    const { insights: docDrafts } = evaluateDocumentExpiryReminders({
      employees: dataset.employees,
      documents: dataset.documents,
      referenceDateIso: new Date().toISOString().slice(0, 10),
      horizonDays: input.documentHorizonDays,
    });

    const allDrafts = [...attendanceAnomalies, ...duplicateDrafts, ...locationDrafts, ...docDrafts];
    const writer = this.getWriter(supabase);

    const { data: existingRows } = await writer
      .from('workforce_insights')
      .select('id, fingerprint, status')
      .eq('organization_id', dataset.scope.organizationId);
    const existingByFingerprint = new Map((existingRows ?? []).map((r) => [r.fingerprint, r]));

    for (const draft of allDrafts) {
      const existing = existingByFingerprint.get(draft.fingerprint);
      if (existing && existing.status !== 'open') {
        continue;
      }

      if (existing) {
        await writer
          .from('workforce_insights')
          .update({
            severity: draft.severity,
            title: draft.title,
            summary: draft.summary,
            recommendation: draft.recommendation,
            confidence_score: draft.confidenceScore,
            evidence_json: draft.evidenceJson as Json,
            period_start: dataset.periodStart,
            period_end: dataset.periodEnd,
            data_scope_label: dataset.scope.dataScopeLabel,
          })
          .eq('id', existing.id);
      } else {
        await writer.from('workforce_insights').insert({
          organization_id: dataset.scope.organizationId,
          branch_id: draft.branchId,
          employee_id: draft.employeeId,
          category: draft.category,
          severity: draft.severity,
          status: 'open',
          fingerprint: draft.fingerprint,
          title: draft.title,
          summary: draft.summary,
          recommendation: draft.recommendation,
          is_prediction: true,
          confidence_score: draft.confidenceScore,
          period_start: dataset.periodStart,
          period_end: dataset.periodEnd,
          data_scope_label: dataset.scope.dataScopeLabel,
          evidence_json: draft.evidenceJson as Json,
          provider_used: 'deterministic_rules_engine',
        });
      }
    }

    await this.auditService.logAction(writer, {
      organizationId: dataset.scope.organizationId,
      actorUserId: authContext.user.id,
      action: 'intelligence.scan_completed',
      entityType: 'workforce_insight',
      entityId: dataset.scope.organizationId,
      metadata: {
        periodStart: dataset.periodStart,
        periodEnd: dataset.periodEnd,
        dataScopeLabel: dataset.scope.dataScopeLabel,
        detectedCount: allDrafts.length,
      },
    });

    const refreshed = await this.listScopedPersistedInsights(supabase, dataset.scope);
    return {
      detectedCount: allDrafts.length,
      insights: refreshed,
    };
  }

  async updateInsightStatus(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    insightId: string,
    input: UpdateInsightStatusInput,
  ): Promise<WorkforceInsightRecord> {
    if (!hasHrAdminPermission(authContext) && !authContext.permissions.includes('attendance.approve')) {
      throw new ForbiddenError('Insufficient permissions to update workforce insight status');
    }

    const orgId = authContext.activeOrganizationId as string;
    const { data: existing, error: fetchError } = await supabase
      .from('workforce_insights')
      .select('*')
      .eq('organization_id', orgId)
      .eq('id', insightId)
      .maybeSingle();

    if (fetchError) throw new ValidationError(fetchError.message);
    if (!existing) throw new NotFoundError('Workforce insight not found');
    if (existing.branch_id) {
      assertBranchAccess(authContext, existing.branch_id);
    }

    const writer = this.getWriter(supabase);
    const { data: updated, error } = await writer
      .from('workforce_insights')
      .update({
        status: input.status,
        resolution_note: input.resolutionNote ?? existing.resolution_note,
        acknowledged_by: authContext.user.id,
        acknowledged_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(writer, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: `intelligence.insight_${input.status}`,
      entityType: 'workforce_insight',
      entityId: updated.id,
      metadata: {
        category: updated.category,
        status: input.status,
        resolutionNote: input.resolutionNote ?? null,
      },
    });

    return this.mapInsightRow(updated);
  }

  async sendDocumentExpiryReminders(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: SendDocumentRemindersInput,
  ): Promise<{ remindersEvaluated: number; notificationsDispatched: number }> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Only HR administrators can broadcast document expiry reminders');
    }

    const dataset = await this.loadScopedDataset(supabase, authContext);
    const { reminders } = evaluateDocumentExpiryReminders({
      employees: dataset.employees,
      documents: dataset.documents,
      referenceDateIso: new Date().toISOString().slice(0, 10),
      horizonDays: input.horizonDays,
    });

    let notificationsDispatched = 0;
    for (const item of reminders.slice(0, 25)) {
      const deliveries = await this.notificationsService.sendNotification(supabase, authContext, {
        category: 'system',
        channels: input.channels,
        subject: `Document Expiry Alert: ${item.title} (${item.employeeCode})`,
        body: `${item.documentType} "${item.title}" for ${item.employeeName} (${item.employeeCode}) ${
          item.daysRemaining < 0
            ? `expired ${Math.abs(item.daysRemaining)} day(s) ago (${item.expiresOn})`
            : `expires in ${item.daysRemaining} day(s) on ${item.expiresOn}`
        }. Scope: ${dataset.scope.dataScopeLabel}.`,
        variables: {},
      });
      notificationsDispatched += deliveries.filter((d) => d.status !== 'skipped').length;
    }

    await this.auditService.logAction(this.getWriter(supabase), {
      organizationId: dataset.scope.organizationId,
      actorUserId: authContext.user.id,
      action: 'intelligence.document_reminders_sent',
      entityType: 'employee_document',
      entityId: dataset.scope.organizationId,
      metadata: {
        horizonDays: input.horizonDays,
        remindersEvaluated: reminders.length,
        notificationsDispatched,
      },
    });

    return {
      remindersEvaluated: reminders.length,
      notificationsDispatched,
    };
  }

  async askAssistant(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: AskAiAssistantInput,
  ): Promise<AiAssistantMessageRecord> {
    const dataset = await this.loadScopedDataset(
      supabase,
      authContext,
      input.branchId,
      input.startDate,
      input.endDate,
    );

    const { intent, overtimeHoursThreshold } = parseWorkforceQuestionIntent(input.question);
    const { reminders } = evaluateDocumentExpiryReminders({
      employees: dataset.employees,
      documents: dataset.documents,
      referenceDateIso: new Date().toISOString().slice(0, 10),
      horizonDays: 60,
    });

    const analytics = computeWorkforceAnalytics({
      branches: dataset.branches,
      employees: dataset.employees,
      summaries: dataset.summaries,
      rosterEntries: dataset.rosterEntries,
      shiftTemplates: dataset.shiftTemplates,
      approvedOvertimeHoursTotal: dataset.approvedOvertimeTotalHours,
      openExceptionsCount: dataset.openExceptionsCount,
      expiringDocumentsCount: reminders.length,
      periodStart: dataset.periodStart,
      periodEnd: dataset.periodEnd,
      dataScopeLabel: dataset.scope.dataScopeLabel,
    });

    const anomalies = detectAttendanceAndPunchAnomalies({
      employees: dataset.employees,
      summaries: dataset.summaries,
      periodStart: dataset.periodStart,
      periodEnd: dataset.periodEnd,
    });

    const { deterministicAnswer, citations, isPrediction } = this.buildScopedAssistantFacts({
      intent,
      overtimeHoursThreshold,
      dataset,
      analytics,
      reminders,
      anomalies,
    });

    const completion = await this.aiProviderService.completeWithFallback(supabase, authContext, {
      systemInstruction:
        'You are TimeOS Workforce Intelligence Assistant. Summarize ONLY the verified permission-filtered JSON facts provided below. Never invent employee names, numbers, or SQL queries. Explicitly cite the period and data scope.',
      userPrompt: JSON.stringify({
        question: input.question,
        periodStart: dataset.periodStart,
        periodEnd: dataset.periodEnd,
        dataScopeLabel: dataset.scope.dataScopeLabel,
        isPrediction,
        citations,
        deterministicSummary: deterministicAnswer,
      }),
      fallbackText: deterministicAnswer,
    });

    const writer = this.getWriter(supabase);
    let sessionId = input.sessionId ?? null;
    if (sessionId) {
      const { data: existingSession } = await writer
        .from('ai_assistant_sessions')
        .select('id')
        .eq('id', sessionId)
        .eq('organization_id', dataset.scope.organizationId)
        .eq('user_id', authContext.user.id)
        .maybeSingle();
      if (!existingSession) sessionId = null;
    }

    if (!sessionId) {
      const { data: createdSession, error: sessError } = await writer
        .from('ai_assistant_sessions')
        .insert({
          organization_id: dataset.scope.organizationId,
          user_id: authContext.user.id,
          branch_id: input.branchId ?? null,
          title: input.question.slice(0, 140),
        })
        .select('id')
        .single();
      if (sessError) throw new ValidationError(sessError.message);
      sessionId = createdSession.id;
    }

    const { data: savedMsg, error: msgError } = await writer
      .from('ai_assistant_messages')
      .insert({
        session_id: sessionId,
        organization_id: dataset.scope.organizationId,
        user_id: authContext.user.id,
        role: 'assistant',
        question: input.question,
        answer: completion.text,
        detected_intent: intent,
        period_start: dataset.periodStart,
        period_end: dataset.periodEnd,
        data_scope_label: dataset.scope.dataScopeLabel,
        is_prediction: isPrediction,
        provider_used: completion.providerUsed,
        used_fallback: completion.usedFallback,
        citations: citations as unknown as Json,
      })
      .select('*')
      .single();

    if (msgError) throw new ValidationError(msgError.message);

    await this.auditService.logAction(writer, {
      organizationId: dataset.scope.organizationId,
      actorUserId: authContext.user.id,
      action: 'intelligence.assistant_queried',
      entityType: 'ai_assistant_message',
      entityId: savedMsg.id,
      metadata: {
        detectedIntent: intent,
        periodStart: dataset.periodStart,
        periodEnd: dataset.periodEnd,
        dataScopeLabel: dataset.scope.dataScopeLabel,
        providerUsed: completion.providerUsed,
        usedFallback: completion.usedFallback,
      },
    });

    return {
      id: savedMsg.id,
      sessionId: savedMsg.session_id,
      organizationId: savedMsg.organization_id,
      userId: savedMsg.user_id,
      role: 'assistant',
      question: savedMsg.question,
      answer: savedMsg.answer,
      detectedIntent: savedMsg.detected_intent as AiAssistantMessageRecord['detectedIntent'],
      periodStart: savedMsg.period_start,
      periodEnd: savedMsg.period_end,
      dataScopeLabel: savedMsg.data_scope_label,
      isPrediction: savedMsg.is_prediction,
      providerUsed: savedMsg.provider_used,
      usedFallback: savedMsg.used_fallback,
      citations: (savedMsg.citations as unknown as AiCitationItem[]) ?? [],
      createdAt: new Date(savedMsg.created_at),
    };
  }

  private buildScopedAssistantFacts(params: {
    intent: AiAssistantMessageRecord['detectedIntent'];
    overtimeHoursThreshold: number;
    dataset: ScopedDataset;
    analytics: ReturnType<typeof computeWorkforceAnalytics>;
    reminders: ReturnType<typeof evaluateDocumentExpiryReminders>['reminders'];
    anomalies: ReturnType<typeof detectAttendanceAndPunchAnomalies>;
  }): {
    deterministicAnswer: string;
    citations: AiCitationItem[];
    isPrediction: boolean;
  } {
    const { intent, overtimeHoursThreshold, dataset, analytics, reminders, anomalies } = params;
    const empMap = new Map(dataset.employees.map((e) => [e.id, e]));
    const scopeHeader = `Period: ${dataset.periodStart} to ${dataset.periodEnd} | Scope: ${dataset.scope.dataScopeLabel}.`;

    if (intent === 'highest_absenteeism_branch') {
      if (!dataset.scope.hasHrScope) {
        return {
          isPrediction: false,
          citations: [
            {
              label: 'Scope Restriction',
              value: dataset.scope.dataScopeLabel,
            },
          ],
          deterministicAnswer: `${scopeHeader} Cross-branch absenteeism ranking requires branch or organization report permissions. Under your self-service scope, ${analytics.staffing.coveredEmployeeDays} present workday(s) were recorded.`,
        };
      }
      const ranked = [...analytics.branchComparisons].sort(
        (a, b) => b.absenteeismRatePct - a.absenteeismRatePct || b.absentDays - a.absentDays,
      );
      const top = ranked[0];
      if (!top) {
        return {
          isPrediction: false,
          citations: [],
          deterministicAnswer: `${scopeHeader} No branch attendance summaries were found for this period.`,
        };
      }
      return {
        isPrediction: false,
        citations: ranked.slice(0, 5).map((b) => ({
          label: `${b.branchName} (${b.branchCode})`,
          value: `${b.absenteeismRatePct}% absenteeism (${b.absentDays} absent / ${b.scheduledDays} scheduled days)`,
          entityType: 'branch',
          entityId: b.branchId,
        })),
        deterministicAnswer: `${scopeHeader} Highest absenteeism branch: ${top.branchName} (${top.branchCode}) at ${top.absenteeismRatePct}% (${top.absentDays} absent days across ${top.scheduledDays} scheduled days).`,
      };
    }

    if (intent === 'approved_overtime_threshold') {
      const matches = [...dataset.approvedOvertimeByEmployee.entries()]
        .map(([empId, mins]) => ({
          emp: empMap.get(empId),
          hours: roundTwo(mins / 60),
        }))
        .filter((x) => x.emp && x.hours > overtimeHoursThreshold)
        .sort((a, b) => b.hours - a.hours);

      if (matches.length === 0) {
        return {
          isPrediction: false,
          citations: [
            {
              label: 'Total Approved Overtime',
              value: `${dataset.approvedOvertimeTotalHours}h`,
            },
          ],
          deterministicAnswer: `${scopeHeader} No authorized employees exceeded ${overtimeHoursThreshold} hours of approved overtime (total scoped approved overtime: ${dataset.approvedOvertimeTotalHours}h).`,
        };
      }

      return {
        isPrediction: false,
        citations: matches.slice(0, 10).map((m) => ({
          label: `${m.emp!.employeeCode} · ${m.emp!.firstName} ${m.emp!.lastName}`,
          value: `${m.hours}h approved OT`,
          entityType: 'employee',
          entityId: m.emp!.id,
        })),
        deterministicAnswer: `${scopeHeader} ${matches.length} employee(s) exceeded ${overtimeHoursThreshold}h approved overtime: ${matches
          .slice(0, 5)
          .map((m) => `${m.emp!.employeeCode} (${m.hours}h)`)
          .join(', ')}.`,
      };
    }

    if (intent === 'repeated_missed_punches') {
      const missedAlerts = anomalies.filter((a) => a.category === 'repeated_missed_punch');
      if (missedAlerts.length === 0) {
        return {
          isPrediction: false,
          citations: [],
          deterministicAnswer: `${scopeHeader} No employees met the repeated missed punch threshold (>= 2 incomplete punch days) in the active scope.`,
        };
      }
      return {
        isPrediction: false,
        citations: missedAlerts.slice(0, 10).map((a) => ({
          label: a.title,
          value: `${String(a.evidenceJson.missedCount ?? '')} missed punch days`,
          entityType: 'employee',
          entityId: a.employeeId ?? undefined,
        })),
        deterministicAnswer: `${scopeHeader} Detected ${missedAlerts.length} employee(s) with repeated missed punches: ${missedAlerts
          .slice(0, 5)
          .map((a) => a.summary)
          .join(' ')}`,
      };
    }

    if (intent === 'compare_branches') {
      if (!dataset.scope.hasHrScope) {
        return {
          isPrediction: false,
          citations: [{ label: 'Scope', value: dataset.scope.dataScopeLabel }],
          deterministicAnswer: `${scopeHeader} Multi-branch comparisons are restricted to branch/HR administrators.`,
        };
      }
      return {
        isPrediction: false,
        citations: analytics.branchComparisons.slice(0, 10).map((b) => ({
          label: `${b.branchName} (${b.branchCode})`,
          value: `${b.attendanceRatePct}% present · ${b.absenteeismRatePct}% absent · ${b.overtimeHours}h OT`,
          entityType: 'branch',
          entityId: b.branchId,
        })),
        deterministicAnswer:
          analytics.branchComparisons.length === 0
            ? `${scopeHeader} No branch comparison rows available.`
            : `${scopeHeader} Branch comparison (${analytics.branchComparisons.length} branch(es)): ${analytics.branchComparisons
                .slice(0, 5)
                .map(
                  (b) =>
                    `${b.branchName}: ${b.attendanceRatePct}% attendance, ${b.absentDays} absent, ${b.overtimeHours}h OT`,
                )
                .join(' | ')}.`,
      };
    }

    if (intent === 'expiring_documents') {
      if (reminders.length === 0) {
        return {
          isPrediction: false,
          citations: [],
          deterministicAnswer: `${scopeHeader} No employee documents are expiring within the next 60 days inside the authorized scope.`,
        };
      }
      return {
        isPrediction: false,
        citations: reminders.slice(0, 10).map((r) => ({
          label: `${r.employeeCode} · ${r.employeeName}`,
          value: `${r.documentType} "${r.title}" (${r.daysRemaining < 0 ? `expired ${Math.abs(r.daysRemaining)}d ago` : `in ${r.daysRemaining}d`})`,
          entityType: 'employee_document',
          entityId: r.documentId,
        })),
        deterministicAnswer: `${scopeHeader} ${reminders.length} expiring/expired document(s) found: ${reminders
          .slice(0, 5)
          .map(
            (r) =>
              `${r.employeeCode} (${r.title} — ${r.daysRemaining < 0 ? `expired ${r.expiresOn}` : `expires ${r.expiresOn}`})`,
          )
          .join('; ')}.`,
      };
    }

    if (intent === 'shift_recommendations') {
      return {
        isPrediction: true,
        citations: analytics.shiftRecommendations.slice(0, 6).map((rec) => ({
          label: `${rec.label}: ${rec.branchName}`,
          value: `${rec.recommendedAction} (~${rec.estimatedGapCount} staff)`,
          entityType: 'branch',
          entityId: rec.branchId ?? undefined,
        })),
        deterministicAnswer:
          analytics.shiftRecommendations.length === 0
            ? `${scopeHeader} [${AI_PREDICTION_LABEL}] Current shift coverage appears balanced; no staffing gaps crossed advisory thresholds.`
            : `${scopeHeader} [${AI_PREDICTION_LABEL}] ${analytics.shiftRecommendations
                .slice(0, 3)
                .map((r) => `${r.branchName}: ${r.recommendedAction} — ${r.rationale}`)
                .join(' | ')}`,
      };
    }

    return {
      isPrediction: anomalies.length > 0,
      citations: [
        {
          label: 'Active Scoped Employees',
          value: String(analytics.staffing.totalActiveEmployees),
        },
        {
          label: 'Staffing Coverage',
          value: `${analytics.staffing.staffingCoveragePct}%`,
        },
        {
          label: 'Approved Overtime',
          value: `${analytics.staffing.totalApprovedOvertimeHours}h`,
        },
        {
          label: 'Expiring Documents',
          value: String(reminders.length),
        },
      ],
      deterministicAnswer: `${scopeHeader} Active scoped employees: ${analytics.staffing.totalActiveEmployees}, staffing coverage: ${analytics.staffing.staffingCoveragePct}%, approved OT: ${analytics.staffing.totalApprovedOvertimeHours}h, expiring documents: ${reminders.length}, detected rule-based anomalies: ${anomalies.length}.`,
    };
  }

  async listAssistantHistory(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<AiAssistantMessageRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('ai_assistant_messages')
      .select('*')
      .eq('organization_id', orgId)
      .eq('user_id', authContext.user.id)
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) throw new ValidationError(error.message);

    return (data ?? []).map((row) => ({
      id: row.id,
      sessionId: row.session_id,
      organizationId: row.organization_id,
      userId: row.user_id,
      role: row.role as 'user' | 'assistant',
      question: row.question,
      answer: row.answer,
      detectedIntent: row.detected_intent as AiAssistantMessageRecord['detectedIntent'],
      periodStart: row.period_start,
      periodEnd: row.period_end,
      dataScopeLabel: row.data_scope_label,
      isPrediction: row.is_prediction,
      providerUsed: row.provider_used,
      usedFallback: row.used_fallback,
      citations: (row.citations as unknown as AiCitationItem[]) ?? [],
      createdAt: new Date(row.created_at),
    }));
  }

  async summarizeReport(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: SummarizeReportInput,
  ): Promise<AiReportSummaryRecord> {
    const scope = this.resolveScope(authContext, input.branchId);
    const dataset = await this.reportsService.buildDataset(supabase, authContext, {
      ...input,
      format: 'json',
    });

    const { periodStart, periodEnd } = defaultPeriodBounds(input.startDate, input.endDate);
    const rowCount = dataset.rows.length;
    const highlights: string[] = [
      `Report evaluated: ${dataset.title} (${rowCount} scoped record${rowCount === 1 ? '' : 's'}).`,
      `Data scope enforced: ${scope.dataScopeLabel} covering ${periodStart} to ${periodEnd}.`,
    ];
    if (dataset.disclaimer) {
      highlights.push(dataset.disclaimer);
    }

    const recommendations: string[] =
      rowCount === 0
        ? ['Verify date range and branch filter selection before running downstream payroll or staffing reviews.']
        : [
            `Review top outliers in ${dataset.title} and keep human verification prior to payroll locking (${AI_PREDICTION_LABEL}).`,
          ];

    const fallbackText = `${dataset.title} (${dataset.subtitle}) covers ${rowCount} scoped row(s) under "${scope.dataScopeLabel}". ${AI_NON_ALTERATION_NOTICE}`;

    const completion = await this.aiProviderService.completeWithFallback(supabase, authContext, {
      systemInstruction:
        'Summarize the verified report metrics concisely in 2-3 sentences. Clearly mention period, scope, and state that insights are advisory only.',
      userPrompt: JSON.stringify({
        title: dataset.title,
        subtitle: dataset.subtitle,
        periodStart,
        periodEnd,
        dataScopeLabel: scope.dataScopeLabel,
        rowCount,
        sampleRows: dataset.rows.slice(0, 8),
      }),
      fallbackText,
    });

    await this.auditService.logAction(this.getWriter(supabase), {
      organizationId: scope.organizationId,
      actorUserId: authContext.user.id,
      action: 'intelligence.report_summarized',
      entityType: 'report_export',
      entityId: scope.organizationId,
      metadata: {
        reportType: input.reportType,
        rowCount,
        periodStart,
        periodEnd,
        dataScopeLabel: scope.dataScopeLabel,
        providerUsed: completion.providerUsed,
      },
    });

    return {
      reportType: dataset.reportType,
      title: dataset.title,
      periodStart,
      periodEnd,
      dataScopeLabel: scope.dataScopeLabel,
      isPrediction: true,
      predictionLabel: AI_PREDICTION_LABEL,
      summaryText: completion.text,
      highlights,
      recommendations,
      providerUsed: completion.providerUsed,
      usedFallback: completion.usedFallback,
      generatedAtUtc: new Date().toISOString(),
    };
  }

  async getProviderConfig(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<AiProviderConfigRecord> {
    return this.aiProviderService.getProviderConfig(supabase, authContext);
  }

  async updateProviderConfig(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: UpdateAiProviderConfigInput,
  ): Promise<AiProviderConfigRecord> {
    return this.aiProviderService.updateProviderConfig(supabase, authContext, input);
  }
}
