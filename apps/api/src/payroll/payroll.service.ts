import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Json, TypedSupabaseClient } from '@timeos/database';
import {
  DuplicateError,
  ForbiddenError,
  NotFoundError,
  PAYROLL_COMPLIANCE_DISCLAIMER,
  ValidationError,
  computePayrollSummaryForEmployee,
  type AuthContext,
  type PayrollPeriodRecord,
  type PayrollPeriodStatus,
  type PayrollPolicyRecord,
  type PayrollSummaryRecord,
} from '@timeos/shared';
import type {
  CalculatePayrollPeriodInput,
  CreatePayrollPeriodInput,
  LockPayrollPeriodInput,
  UpsertPayrollPolicyInput,
} from '@timeos/validation';
import { AuditService } from '../audit/audit.service';
import { WebhookDispatcherService } from '../integrations/webhook-dispatcher.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SupabaseService } from '../supabase/supabase.service';
import {
  assertBranchAccess,
  hasFullHrVisibility,
  hasHrAdminPermission,
} from '../workforce/workforce-scope.helper';

@Injectable()
export class PayrollService {
  constructor(
    private readonly auditService: AuditService,
    private readonly supabaseService: SupabaseService,
    private readonly webhookDispatcher: WebhookDispatcherService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private getWriter(fallback: TypedSupabaseClient): TypedSupabaseClient {
    return this.supabaseService.hasAdminClient() ? this.supabaseService.getAdminClient() : fallback;
  }

  private mapPolicy(orgId: string, row: {
    id?: string;
    organization_id?: string;
    branch_id?: string | null;
    name?: string;
    standard_working_days_per_month?: number;
    standard_daily_hours?: number | string;
    late_grace_minutes?: number;
    late_deduction_multiplier?: number | string;
    early_leave_grace_minutes?: number;
    early_leave_deduction_multiplier?: number | string;
    overtime_multiplier?: number | string;
    weekend_overtime_multiplier?: number | string;
    deduct_unpaid_leave?: boolean;
    deduct_absences?: boolean;
    count_approved_adjustments?: boolean;
    compliance_disclaimer?: string;
    is_default?: boolean;
    updated_at?: string;
  } | null): PayrollPolicyRecord {
    if (!row) {
      return {
        organizationId: orgId,
        branchId: null,
        name: 'Default Payroll Prep Policy',
        standardWorkingDaysPerMonth: 22,
        standardDailyHours: 8,
        lateGraceMinutes: 0,
        lateDeductionMultiplier: 1,
        earlyLeaveGraceMinutes: 0,
        earlyLeaveDeductionMultiplier: 1,
        overtimeMultiplier: 1.5,
        weekendOvertimeMultiplier: 2,
        deductUnpaidLeave: true,
        deductAbsences: true,
        countApprovedAdjustments: true,
        complianceDisclaimer: PAYROLL_COMPLIANCE_DISCLAIMER,
        isDefault: true,
      };
    }

    return {
      id: row.id,
      organizationId: row.organization_id ?? orgId,
      branchId: row.branch_id ?? null,
      name: row.name ?? 'Default Payroll Prep Policy',
      standardWorkingDaysPerMonth: row.standard_working_days_per_month ?? 22,
      standardDailyHours: Number(row.standard_daily_hours ?? 8),
      lateGraceMinutes: row.late_grace_minutes ?? 0,
      lateDeductionMultiplier: Number(row.late_deduction_multiplier ?? 1),
      earlyLeaveGraceMinutes: row.early_leave_grace_minutes ?? 0,
      earlyLeaveDeductionMultiplier: Number(row.early_leave_deduction_multiplier ?? 1),
      overtimeMultiplier: Number(row.overtime_multiplier ?? 1.5),
      weekendOvertimeMultiplier: Number(row.weekend_overtime_multiplier ?? 2),
      deductUnpaidLeave: row.deduct_unpaid_leave ?? true,
      deductAbsences: row.deduct_absences ?? true,
      countApprovedAdjustments: row.count_approved_adjustments ?? true,
      complianceDisclaimer: row.compliance_disclaimer || PAYROLL_COMPLIANCE_DISCLAIMER,
      isDefault: row.is_default ?? true,
      updatedAt: row.updated_at ? new Date(row.updated_at) : undefined,
    };
  }

  private mapPeriod(row: {
    id: string;
    organization_id: string;
    branch_id: string | null;
    policy_id: string | null;
    period_code: string;
    label: string;
    start_date: string;
    end_date: string;
    status: string;
    employee_count: number;
    total_payable_days: number | string;
    total_overtime_hours: number | string;
    digest_sha256: string | null;
    calculated_at: string | null;
    calculated_by: string | null;
    locked_at: string | null;
    locked_by: string | null;
    lock_note: string | null;
    compliance_disclaimer: string;
    created_at: string;
    updated_at: string;
  }): PayrollPeriodRecord {
    return {
      id: row.id,
      organizationId: row.organization_id,
      branchId: row.branch_id,
      policyId: row.policy_id,
      periodCode: row.period_code,
      label: row.label,
      startDate: row.start_date,
      endDate: row.end_date,
      status: row.status as PayrollPeriodStatus,
      employeeCount: row.employee_count,
      totalPayableDays: Number(row.total_payable_days),
      totalOvertimeHours: Number(row.total_overtime_hours),
      digestSha256: row.digest_sha256,
      calculatedAt: row.calculated_at ? new Date(row.calculated_at) : null,
      calculatedBy: row.calculated_by,
      lockedAt: row.locked_at ? new Date(row.locked_at) : null,
      lockedBy: row.locked_by,
      lockNote: row.lock_note,
      complianceDisclaimer: row.compliance_disclaimer || PAYROLL_COMPLIANCE_DISCLAIMER,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  async getPolicy(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    branchId?: string,
  ): Promise<PayrollPolicyRecord> {
    const orgId = authContext.activeOrganizationId as string;
    if (branchId) assertBranchAccess(authContext, branchId);

    const { data } = await supabase
      .from('payroll_policies')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false });

    const rows = data ?? [];
    const matched =
      (branchId ? rows.find((r) => r.branch_id === branchId) : undefined) ??
      rows.find((r) => r.branch_id === null) ??
      rows[0] ??
      null;

    return this.mapPolicy(orgId, matched);
  }

  async upsertPolicy(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: UpsertPayrollPolicyInput,
  ): Promise<PayrollPolicyRecord> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to configure payroll preparation rules');
    }
    const orgId = authContext.activeOrganizationId as string;
    if (input.branchId) assertBranchAccess(authContext, input.branchId);

    let existingQ = supabase
      .from('payroll_policies')
      .select('id')
      .eq('organization_id', orgId);
    existingQ = input.branchId
      ? existingQ.eq('branch_id', input.branchId)
      : existingQ.is('branch_id', null);

    const { data: existing } = await existingQ.maybeSingle();

    const payload = {
      organization_id: orgId,
      branch_id: input.branchId ?? null,
      name: input.name,
      standard_working_days_per_month: input.standardWorkingDaysPerMonth,
      standard_daily_hours: input.standardDailyHours,
      late_grace_minutes: input.lateGraceMinutes,
      late_deduction_multiplier: input.lateDeductionMultiplier,
      early_leave_grace_minutes: input.earlyLeaveGraceMinutes,
      early_leave_deduction_multiplier: input.earlyLeaveDeductionMultiplier,
      overtime_multiplier: input.overtimeMultiplier,
      weekend_overtime_multiplier: input.weekendOvertimeMultiplier,
      deduct_unpaid_leave: input.deductUnpaidLeave,
      deduct_absences: input.deductAbsences,
      count_approved_adjustments: input.countApprovedAdjustments,
      compliance_disclaimer: PAYROLL_COMPLIANCE_DISCLAIMER,
      created_by: authContext.user.id,
    };

    const { data, error } = existing
      ? await supabase
          .from('payroll_policies')
          .update(payload)
          .eq('id', existing.id)
          .select('*')
          .single()
      : await supabase.from('payroll_policies').insert(payload).select('*').single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'payroll.policy_updated',
      entityType: 'payroll_policy',
      entityId: data.id,
      metadata: { branchId: data.branch_id, name: data.name },
    });

    return this.mapPolicy(orgId, data);
  }

  async listPeriods(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<PayrollPeriodRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const membership = authContext.activeMembership!;

    let q = supabase
      .from('payroll_periods')
      .select('*')
      .eq('organization_id', orgId)
      .order('start_date', { ascending: false });

    if (membership.branchScopeMode === 'assigned' && membership.branchIds.length > 0) {
      q = q.or(`branch_id.is.null,branch_id.in.(${membership.branchIds.join(',')})`);
    }

    const { data, error } = await q;
    if (error) throw new ValidationError(error.message);
    return (data ?? []).map((row) => this.mapPeriod(row));
  }

  async createPeriod(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreatePayrollPeriodInput,
  ): Promise<PayrollPeriodRecord> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to create payroll periods');
    }
    const orgId = authContext.activeOrganizationId as string;
    if (input.branchId) assertBranchAccess(authContext, input.branchId);

    const policy = await this.getPolicy(supabase, authContext, input.branchId ?? undefined);

    const { data, error } = await supabase
      .from('payroll_periods')
      .insert({
        organization_id: orgId,
        branch_id: input.branchId ?? null,
        policy_id: policy.id ?? null,
        period_code: input.periodCode.toUpperCase(),
        label: input.label,
        start_date: input.startDate,
        end_date: input.endDate,
        status: 'draft',
        compliance_disclaimer: PAYROLL_COMPLIANCE_DISCLAIMER,
        created_by: authContext.user.id,
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') throw new DuplicateError('PayrollPeriod', 'periodCode');
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'payroll.period_created',
      entityType: 'payroll_period',
      entityId: data.id,
      metadata: { periodCode: data.period_code, startDate: data.start_date, endDate: data.end_date },
    });

    return this.mapPeriod(data);
  }

  async getPeriodDetail(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    periodId: string,
  ): Promise<{ period: PayrollPeriodRecord; summaries: PayrollSummaryRecord[] }> {
    const orgId = authContext.activeOrganizationId as string;
    const fullVis = hasFullHrVisibility(authContext) || authContext.permissions.includes('reports.read');
    const selfEmpId = authContext.activeMembership?.employeeId ?? null;

    const { data: periodRow } = await supabase
      .from('payroll_periods')
      .select('*')
      .eq('id', periodId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!periodRow) throw new NotFoundError('PayrollPeriod', periodId);
    if (periodRow.branch_id) assertBranchAccess(authContext, periodRow.branch_id);

    let sumQ = supabase
      .from('payroll_summaries')
      .select('*, employees(employee_code, first_name, last_name)')
      .eq('organization_id', orgId)
      .eq('payroll_period_id', periodId);

    if (!fullVis) {
      if (!selfEmpId) {
        return { period: this.mapPeriod(periodRow), summaries: [] };
      }
      sumQ = sumQ.eq('employee_id', selfEmpId);
    } else if (
      authContext.activeMembership?.branchScopeMode === 'assigned' &&
      authContext.activeMembership.branchIds.length > 0
    ) {
      sumQ = sumQ.in('branch_id', authContext.activeMembership.branchIds);
    }

    const { data: rows, error } = await sumQ;
    if (error) throw new ValidationError(error.message);

    const summaries: PayrollSummaryRecord[] = (rows ?? []).map((r) => {
      const emp = r.employees as unknown as {
        employee_code?: string;
        first_name?: string;
        last_name?: string;
      } | null;
      return {
        id: r.id,
        organizationId: r.organization_id,
        payrollPeriodId: r.payroll_period_id,
        employeeId: r.employee_id,
        employeeCode: emp?.employee_code,
        employeeName: emp ? `${emp.first_name ?? ''} ${emp.last_name ?? ''}`.trim() : undefined,
        branchId: r.branch_id,
        departmentId: r.department_id,
        workingDays: Number(r.working_days),
        presentDays: Number(r.present_days),
        absentDays: Number(r.absent_days),
        paidLeaveDays: Number(r.paid_leave_days),
        unpaidLeaveDays: Number(r.unpaid_leave_days),
        payableDays: Number(r.payable_days),
        regularMinutes: r.regular_minutes,
        overtimeMinutes: r.overtime_minutes,
        overtimeHours: Number(r.overtime_hours),
        lateMinutes: r.late_minutes,
        lateDeductionMinutes: r.late_deduction_minutes,
        earlyLeaveMinutes: r.early_leave_minutes,
        earlyDeductionMinutes: r.early_deduction_minutes,
        approvedAdjustmentCount: r.approved_adjustment_count,
        adjustmentMinutes: r.adjustment_minutes,
        notes: Array.isArray(r.notes) ? r.notes.map(String) : [],
        calculatedAt: new Date(r.calculated_at),
      };
    });

    return {
      period: this.mapPeriod(periodRow),
      summaries,
    };
  }

  async calculatePeriod(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    periodId: string,
    input: CalculatePayrollPeriodInput = {},
  ): Promise<{ period: PayrollPeriodRecord; summaries: PayrollSummaryRecord[] }> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to calculate payroll preparation periods');
    }
    const orgId = authContext.activeOrganizationId as string;

    const { data: periodRow } = await supabase
      .from('payroll_periods')
      .select('*')
      .eq('id', periodId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!periodRow) throw new NotFoundError('PayrollPeriod', periodId);
    if (periodRow.branch_id) assertBranchAccess(authContext, periodRow.branch_id);
    if (periodRow.status === 'locked') {
      throw new ForbiddenError('Locked payroll periods cannot be recalculated');
    }

    const policy = await this.getPolicy(supabase, authContext, periodRow.branch_id ?? undefined);
    const writer = this.getWriter(supabase);

    let empQuery = writer
      .from('employees')
      .select('id, employee_code, first_name, last_name, branch_id, department_id')
      .eq('organization_id', orgId)
      .eq('is_active', true);

    if (periodRow.branch_id) empQuery = empQuery.eq('branch_id', periodRow.branch_id);
    else if (
      authContext.activeMembership?.branchScopeMode === 'assigned' &&
      authContext.activeMembership.branchIds.length > 0
    ) {
      empQuery = empQuery.in('branch_id', authContext.activeMembership.branchIds);
    }

    if (input.employeeIds && input.employeeIds.length > 0) {
      empQuery = empQuery.in('id', input.employeeIds);
    }

    const [empRes, dailyRes, leaveRes, adjRes, holRes, ruleRes] = await Promise.all([
      empQuery,
      writer
        .from('attendance_daily_summaries')
        .select('*')
        .eq('organization_id', orgId)
        .gte('work_date', periodRow.start_date)
        .lte('work_date', periodRow.end_date),
      writer
        .from('leave_requests')
        .select('employee_id, start_date, end_date, is_half_day, status, leave_types(is_paid)')
        .eq('organization_id', orgId)
        .eq('status', 'approved')
        .lte('start_date', periodRow.end_date)
        .gte('end_date', periodRow.start_date),
      writer
        .from('attendance_adjustments')
        .select('*')
        .eq('organization_id', orgId)
        .eq('status', 'approved')
        .gte('work_date', periodRow.start_date)
        .lte('work_date', periodRow.end_date),
      writer
        .from('holidays')
        .select('holiday_date')
        .eq('organization_id', orgId)
        .gte('holiday_date', periodRow.start_date)
        .lte('holiday_date', periodRow.end_date),
      writer
        .from('attendance_rule_sets')
        .select('weekly_off_days, is_default')
        .eq('organization_id', orgId)
        .eq('is_active', true),
    ]);

    const employees = empRes.data ?? [];
    const holidayDates = new Set((holRes.data ?? []).map((h) => h.holiday_date));
    const defaultRule = (ruleRes.data ?? []).find((r) => r.is_default) ?? (ruleRes.data ?? [])[0];
    const weeklyOffDays = defaultRule?.weekly_off_days ?? [5, 6];

    const summaryRows: Array<Record<string, unknown>> = [];
    let totalPayableDays = 0;
    let totalOvertimeHours = 0;
    const nowIso = new Date().toISOString();

    for (const emp of employees) {
      const empDaily = (dailyRes.data ?? [])
        .filter((d) => d.employee_id === emp.id)
        .map((d) => ({
          workDate: d.work_date,
          status: d.status,
          netWorkMinutes: d.net_work_minutes,
          overtimeMinutes: d.overtime_minutes,
          lateMinutes: d.late_minutes,
          earlyLeaveMinutes: d.early_leave_minutes,
          isHoliday: d.is_holiday,
          isWeeklyOff: d.is_weekly_off,
          appliedAdjustmentIds: d.applied_adjustment_ids ?? [],
        }));

      const empLeaves = (leaveRes.data ?? [])
        .filter((l) => l.employee_id === emp.id)
        .map((l) => ({
          startDate: l.start_date,
          endDate: l.end_date,
          isPaid: (l.leave_types as unknown as { is_paid?: boolean } | null)?.is_paid ?? true,
          isHalfDay: l.is_half_day,
          status: l.status,
        }));

      const empAdj = (adjRes.data ?? [])
        .filter((a) => a.employee_id === emp.id)
        .map((a) => ({
          id: a.id,
          status: a.status,
          adjustmentType: a.adjustment_type,
          adjustmentPayload:
            a.adjustment_payload &&
            typeof a.adjustment_payload === 'object' &&
            !Array.isArray(a.adjustment_payload)
              ? (a.adjustment_payload as Record<string, unknown>)
              : {},
        }));

      const computed = computePayrollSummaryForEmployee({
        startDate: periodRow.start_date,
        endDate: periodRow.end_date,
        weeklyOffDays,
        holidayDates,
        dailySummaries: empDaily,
        approvedLeaves: empLeaves,
        approvedAdjustments: empAdj,
        policy,
      });

      totalPayableDays += computed.payableDays;
      totalOvertimeHours += computed.overtimeHours;

      summaryRows.push({
        organization_id: orgId,
        payroll_period_id: periodId,
        employee_id: emp.id,
        branch_id: emp.branch_id,
        department_id: emp.department_id,
        working_days: computed.workingDays,
        present_days: computed.presentDays,
        absent_days: computed.absentDays,
        paid_leave_days: computed.paidLeaveDays,
        unpaid_leave_days: computed.unpaidLeaveDays,
        payable_days: computed.payableDays,
        regular_minutes: computed.regularMinutes,
        overtime_minutes: computed.overtimeMinutes,
        overtime_hours: computed.overtimeHours,
        late_minutes: computed.lateMinutes,
        late_deduction_minutes: computed.lateDeductionMinutes,
        early_leave_minutes: computed.earlyLeaveMinutes,
        early_deduction_minutes: computed.earlyDeductionMinutes,
        approved_adjustment_count: computed.approvedAdjustmentCount,
        adjustment_minutes: computed.adjustmentMinutes,
        notes: computed.notes as Json,
        calculated_at: nowIso,
      });
    }

    if (summaryRows.length > 0) {
      const { error: upErr } = await writer
        .from('payroll_summaries')
        .upsert(summaryRows as never, { onConflict: 'payroll_period_id,employee_id' });
      if (upErr) throw new ValidationError(upErr.message);
    }

    const digest = createHash('sha256')
      .update(JSON.stringify({ periodId, startDate: periodRow.start_date, summaryRows }))
      .digest('hex');

    await writer
      .from('payroll_periods')
      .update({
        status: 'calculated',
        employee_count: summaryRows.length,
        total_payable_days: Math.round(totalPayableDays * 100) / 100,
        total_overtime_hours: Math.round(totalOvertimeHours * 100) / 100,
        digest_sha256: digest,
        calculated_at: nowIso,
        calculated_by: authContext.user.id,
      })
      .eq('id', periodId)
      .eq('organization_id', orgId);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'payroll.period_calculated',
      entityType: 'payroll_period',
      entityId: periodId,
      metadata: {
        employeeCount: summaryRows.length,
        digest,
      },
    });

    return this.getPeriodDetail(supabase, authContext, periodId);
  }

  async lockPeriod(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    periodId: string,
    input: LockPayrollPeriodInput = {},
  ): Promise<PayrollPeriodRecord> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to lock payroll periods');
    }
    const orgId = authContext.activeOrganizationId as string;

    const { data: periodRow } = await supabase
      .from('payroll_periods')
      .select('*')
      .eq('id', periodId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!periodRow) throw new NotFoundError('PayrollPeriod', periodId);
    if (periodRow.branch_id) assertBranchAccess(authContext, periodRow.branch_id);
    if (periodRow.status === 'locked') {
      throw new ForbiddenError('Payroll period is already locked');
    }
    if (periodRow.status === 'draft') {
      throw new ValidationError('Calculate the payroll period before locking it');
    }

    const nowIso = new Date().toISOString();
    const { data: lockedRow, error } = await supabase
      .from('payroll_periods')
      .update({
        status: 'locked',
        locked_at: nowIso,
        locked_by: authContext.user.id,
        lock_note: input.lockNote ?? null,
      })
      .eq('id', periodId)
      .eq('organization_id', orgId)
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'payroll.period_locked',
      entityType: 'payroll_period',
      entityId: periodId,
      metadata: { periodCode: lockedRow.period_code, lockNote: input.lockNote ?? null },
    });

    try {
      await this.webhookDispatcher.dispatchEvent(supabase, orgId, 'payroll.locked', {
        payrollPeriodId: periodId,
        periodCode: lockedRow.period_code,
        startDate: lockedRow.start_date,
        endDate: lockedRow.end_date,
        employeeCount: lockedRow.employee_count,
        digestSha256: lockedRow.digest_sha256,
      });
    } catch {
      // Best-effort webhook dispatch; logged safely
    }

    try {
      await this.notificationsService.sendNotification(supabase, authContext, {
        category: 'payroll_locked',
        channels: ['in_app'],
        subject: `Payroll Period Locked (${lockedRow.period_code})`,
        body: `Payroll preparation period ${lockedRow.label} (${lockedRow.start_date} to ${lockedRow.end_date}) has been finalized and locked.`,
        variables: {
          periodCode: lockedRow.period_code,
          label: lockedRow.label,
        },
      });
    } catch {
      // Best-effort notification
    }

    return this.mapPeriod(lockedRow);
  }
}
