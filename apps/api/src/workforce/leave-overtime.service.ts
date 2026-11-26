import { Injectable } from '@nestjs/common';
import type { Json, TablesUpdate, TypedSupabaseClient } from '@timeos/database';
import {
  AppError,
  DuplicateError,
  ForbiddenError,
  NotFoundError,
  OrganizationIsolationError,
  ValidationError,
  type AnnouncementRecord,
  type ApprovalHistoryStep,
  type AuthContext,
  type HolidayRecord,
  type HolidayScope,
  type LeaveBalanceRecord,
  type LeaveCategory,
  type LeaveRequestRecord,
  type LeaveRequestStatus,
  type LeaveTypeRecord,
  type OvertimeComparisonRecord,
  type OvertimeRequestRecord,
  type OvertimeRequestStatus,
  type OvertimeRuleRecord,
} from '@timeos/shared';
import type {
  AccrueLeaveInput,
  CreateAnnouncementInput,
  CreateHolidayInput,
  CreateLeaveRequestInput,
  CreateLeaveTypeInput,
  CreateOvertimeRequestInput,
  CreateOvertimeRuleInput,
  ReviewLeaveRequestInput,
  ReviewOvertimeRequestInput,
  WorkforceListQueryInput,
} from '@timeos/validation';
import { AuditService } from '../audit/audit.service';
import { SupabaseService } from '../supabase/supabase.service';
import {
  assertBranchAccess,
  diffIsoDays,
  hasFullHrVisibility,
  hasHrAdminPermission,
  resolveApprovalWorkflow,
} from './workforce-scope.helper';

export function computeAvailableLeaveDays(row: {
  entitled_days: number | string;
  accrued_days: number | string;
  carried_over_days: number | string;
  adjusted_days: number | string;
  used_days: number | string;
  pending_days: number | string;
}): number {
  const total =
    Number(row.entitled_days) +
    Number(row.accrued_days) +
    Number(row.carried_over_days) +
    Number(row.adjusted_days) -
    Number(row.used_days) -
    Number(row.pending_days);
  return Math.round(total * 100) / 100;
}

export function buildOvertimeComparison(
  summaries: Array<{ employeeId: string; employeeCode: string | null; employeeName: string | null; workDate: string; overtimeMinutes: number }>,
  approvedRequests: Array<{ employeeId: string; workDate: string; approvedMinutes: number }>,
): OvertimeComparisonRecord[] {
  const map = new Map<string, OvertimeComparisonRecord>();

  for (const s of summaries) {
    if (s.overtimeMinutes <= 0) continue;
    const key = `${s.employeeId}:${s.workDate}`;
    map.set(key, {
      employeeId: s.employeeId,
      employeeCode: s.employeeCode,
      employeeName: s.employeeName,
      workDate: s.workDate,
      calculatedOvertimeMinutes: s.overtimeMinutes,
      approvedOvertimeMinutes: 0,
      varianceMinutes: -s.overtimeMinutes,
    });
  }

  for (const r of approvedRequests) {
    const key = `${r.employeeId}:${r.workDate}`;
    const existing = map.get(key) ?? {
      employeeId: r.employeeId,
      employeeCode: null,
      employeeName: null,
      workDate: r.workDate,
      calculatedOvertimeMinutes: 0,
      approvedOvertimeMinutes: 0,
      varianceMinutes: 0,
    };
    existing.approvedOvertimeMinutes += r.approvedMinutes;
    existing.varianceMinutes =
      existing.approvedOvertimeMinutes - existing.calculatedOvertimeMinutes;
    map.set(key, existing);
  }

  return Array.from(map.values()).sort(
    (a, b) => b.workDate.localeCompare(a.workDate) || a.employeeId.localeCompare(b.employeeId),
  );
}

@Injectable()
export class LeaveOvertimeService {
  constructor(
    private readonly auditService: AuditService,
    private readonly supabaseService: SupabaseService,
  ) {}

  private getBalanceWriter(fallback: TypedSupabaseClient): TypedSupabaseClient {
    return this.supabaseService.hasAdminClient()
      ? this.supabaseService.getAdminClient()
      : fallback;
  }

  // ─── LEAVE TYPES ──────────────────────────────────────────────────────────
  async listLeaveTypes(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<LeaveTypeRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('leave_types')
      .select('*')
      .eq('organization_id', orgId)
      .order('category', { ascending: true })
      .order('name', { ascending: true });
    if (error) throw new AppError(error.message, 'LEAVE_TYPE_QUERY_ERROR', 500);

    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      name: row.name,
      code: row.code,
      category: row.category as LeaveCategory,
      isPaid: row.is_paid,
      defaultAnnualDays: Number(row.default_annual_days),
      monthlyAccrualDays: Number(row.monthly_accrual_days),
      maxCarryoverDays: Number(row.max_carryover_days),
      requiresApproval: row.requires_approval,
      requiresDocument: row.requires_document,
      allowNegativeBalance: row.allow_negative_balance,
      minNoticeDays: row.min_notice_days,
      colorHex: row.color_hex,
      isActive: row.is_active,
      createdAt: new Date(row.created_at),
    }));
  }

  async createLeaveType(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateLeaveTypeInput,
  ): Promise<LeaveTypeRecord> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to configure leave types');
    }
    const orgId = authContext.activeOrganizationId as string;

    const { data, error } = await supabase
      .from('leave_types')
      .insert({
        organization_id: orgId,
        name: input.name,
        code: input.code,
        category: input.category,
        is_paid: input.isPaid,
        default_annual_days: input.defaultAnnualDays,
        monthly_accrual_days: input.monthlyAccrualDays,
        max_carryover_days: input.maxCarryoverDays,
        requires_approval: input.requiresApproval,
        requires_document: input.requiresDocument,
        allow_negative_balance: input.allowNegativeBalance,
        min_notice_days: input.minNoticeDays,
        color_hex: input.colorHex,
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') throw new DuplicateError('LeaveType', 'code');
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'leave_type.created',
      entityType: 'leave_type',
      entityId: data.id,
      metadata: { code: data.code, category: data.category },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      name: data.name,
      code: data.code,
      category: data.category as LeaveCategory,
      isPaid: data.is_paid,
      defaultAnnualDays: Number(data.default_annual_days),
      monthlyAccrualDays: Number(data.monthly_accrual_days),
      maxCarryoverDays: Number(data.max_carryover_days),
      requiresApproval: data.requires_approval,
      requiresDocument: data.requires_document,
      allowNegativeBalance: data.allow_negative_balance,
      minNoticeDays: data.min_notice_days,
      colorHex: data.color_hex,
      isActive: data.is_active,
      createdAt: new Date(data.created_at),
    };
  }

  async seedStandardLeaveTypes(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<LeaveTypeRecord[]> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to seed leave types');
    }
    const orgId = authContext.activeOrganizationId as string;
    const defaults = [
      { name: 'Annual Leave', code: 'ANNUAL', category: 'annual', is_paid: true, default_annual_days: 21, monthly_accrual_days: 1.75, color_hex: '#10b981' },
      { name: 'Sick Leave', code: 'SICK', category: 'sick', is_paid: true, default_annual_days: 10, monthly_accrual_days: 0, requires_document: true, color_hex: '#f59e0b' },
      { name: 'Emergency Leave', code: 'EMERGENCY', category: 'emergency', is_paid: true, default_annual_days: 5, monthly_accrual_days: 0, color_hex: '#ef4444' },
      { name: 'Unpaid Leave', code: 'UNPAID', category: 'unpaid', is_paid: false, default_annual_days: 0, allow_negative_balance: true, color_hex: '#64748b' },
    ];

    await supabase
      .from('leave_types')
      .upsert(
        defaults.map((d) => ({ organization_id: orgId, ...d })),
        { onConflict: 'organization_id,code', ignoreDuplicates: true },
      );

    return this.listLeaveTypes(supabase, authContext);
  }

  // ─── LEAVE BALANCES & ACCRUALS ────────────────────────────────────────────
  async listLeaveBalances(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    query: WorkforceListQueryInput,
  ): Promise<LeaveBalanceRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const year = query.year ?? new Date().getUTCFullYear();
    const fullVis = hasFullHrVisibility(authContext);
    const targetEmpId = query.employeeId;

    if (!fullVis) {
      const selfId = authContext.activeMembership?.employeeId;
      if (!selfId) return [];
      if (targetEmpId && targetEmpId !== selfId) {
        throw new ForbiddenError('You can only inspect your own leave balances');
      }
    }

    let dbQuery = supabase
      .from('leave_balances')
      .select('*, leave_types(name, code), employees(employee_code, first_name, last_name, branch_id)')
      .eq('organization_id', orgId)
      .eq('balance_year', year);

    if (!fullVis) {
      dbQuery = dbQuery.eq('employee_id', authContext.activeMembership!.employeeId!);
    } else if (targetEmpId) {
      dbQuery = dbQuery.eq('employee_id', targetEmpId);
    }

    const { data, error } = await dbQuery.order('created_at', { ascending: true });
    if (error) throw new AppError(error.message, 'LEAVE_BALANCE_QUERY_ERROR', 500);

    return (data ?? []).map((row) => {
      const lt = row.leave_types as unknown as { name: string; code: string } | null;
      const emp = row.employees as unknown as {
        employee_code: string;
        first_name: string;
        last_name: string;
      } | null;
      return {
        id: row.id,
        organizationId: row.organization_id,
        employeeId: row.employee_id,
        employeeCode: emp?.employee_code ?? null,
        employeeName: emp ? `${emp.first_name} ${emp.last_name}`.trim() : null,
        leaveTypeId: row.leave_type_id,
        leaveTypeName: lt?.name,
        leaveTypeCode: lt?.code,
        balanceYear: row.balance_year,
        entitledDays: Number(row.entitled_days),
        accruedDays: Number(row.accrued_days),
        carriedOverDays: Number(row.carried_over_days),
        usedDays: Number(row.used_days),
        pendingDays: Number(row.pending_days),
        adjustedDays: Number(row.adjusted_days),
        availableDays: computeAvailableLeaveDays(row),
        lastAccruedAt: row.last_accrued_at ? new Date(row.last_accrued_at) : null,
      };
    });
  }

  async accrueLeaveBalances(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: AccrueLeaveInput,
  ): Promise<{ updatedCount: number }> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to execute leave accruals');
    }
    const orgId = authContext.activeOrganizationId as string;
    const writer = this.getBalanceWriter(supabase);

    let empQuery = supabase
      .from('employees')
      .select('id, branch_id')
      .eq('organization_id', orgId)
      .eq('is_active', true);

    if (input.employeeIds && input.employeeIds.length > 0) {
      empQuery = empQuery.in('id', input.employeeIds);
    }

    let typeQuery = supabase
      .from('leave_types')
      .select('*')
      .eq('organization_id', orgId)
      .eq('is_active', true);
    if (input.leaveTypeId) typeQuery = typeQuery.eq('id', input.leaveTypeId);

    const [{ data: employees }, { data: types }] = await Promise.all([empQuery, typeQuery]);
    if (!employees || !types) return { updatedCount: 0 };

    let updatedCount = 0;
    const nowIso = new Date().toISOString();

    for (const emp of employees) {
      if (emp.branch_id && authContext.activeMembership?.branchScopeMode === 'assigned') {
        if (!authContext.activeMembership.branchIds.includes(emp.branch_id)) continue;
      }

      for (const lt of types) {
        const delta =
          input.overrideDays ??
          (input.accrualType === 'monthly_accrual'
            ? Number(lt.monthly_accrual_days)
            : input.accrualType === 'annual_grant'
              ? Number(lt.default_annual_days)
              : 0);

        if (delta === 0) continue;

        const { data: existing } = await writer
          .from('leave_balances')
          .select('*')
          .eq('organization_id', orgId)
          .eq('employee_id', emp.id)
          .eq('leave_type_id', lt.id)
          .eq('balance_year', input.year)
          .maybeSingle();

        let balanceId: string;
        if (!existing) {
          const { data: inserted, error: insErr } = await writer
            .from('leave_balances')
            .insert({
              organization_id: orgId,
              employee_id: emp.id,
              leave_type_id: lt.id,
              balance_year: input.year,
              entitled_days: input.accrualType === 'annual_grant' ? delta : 0,
              accrued_days: input.accrualType === 'monthly_accrual' ? delta : 0,
              carried_over_days: input.accrualType === 'carryover' ? delta : 0,
              adjusted_days: input.accrualType === 'manual_adjustment' ? delta : 0,
              last_accrued_at: nowIso,
            })
            .select('id')
            .single();
          if (insErr) throw new ValidationError(insErr.message);
          balanceId = inserted.id;
        } else {
          const updateFields: TablesUpdate<'leave_balances'> = { last_accrued_at: nowIso };
          if (input.accrualType === 'annual_grant') {
            updateFields.entitled_days = Number(existing.entitled_days) + delta;
          } else if (input.accrualType === 'monthly_accrual') {
            updateFields.accrued_days = Number(existing.accrued_days) + delta;
          } else if (input.accrualType === 'carryover') {
            updateFields.carried_over_days = Math.min(
              Number(lt.max_carryover_days),
              Number(existing.carried_over_days) + delta,
            );
          } else {
            updateFields.adjusted_days = Number(existing.adjusted_days) + delta;
          }

          await writer
            .from('leave_balances')
            .update(updateFields)
            .eq('id', existing.id);
          balanceId = existing.id;
        }

        await writer.from('leave_accrual_logs').insert({
          organization_id: orgId,
          employee_id: emp.id,
          leave_type_id: lt.id,
          leave_balance_id: balanceId,
          accrual_year: input.year,
          accrual_month: input.month ?? null,
          days_delta: delta,
          accrual_type: input.accrualType,
          notes: input.notes ?? null,
          created_by: authContext.user.id,
        });

        updatedCount += 1;
      }
    }

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'leave.accrued',
      entityType: 'leave_balance',
      entityId: null,
      metadata: {
        year: input.year,
        month: input.month,
        accrualType: input.accrualType,
        updatedCount,
      },
    });

    return { updatedCount };
  }

  // ─── LEAVE REQUESTS & MULTI-LEVEL APPROVAL ────────────────────────────────
  async listLeaveRequests(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    query: WorkforceListQueryInput,
  ): Promise<LeaveRequestRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const fullVis = hasFullHrVisibility(authContext);
    const membership = authContext.activeMembership!;

    if (query.branchId) assertBranchAccess(authContext, query.branchId);
    if (!fullVis && query.employeeId && query.employeeId !== membership.employeeId) {
      throw new ForbiddenError('Cannot inspect leave requests of another employee');
    }

    let dbQuery = supabase
      .from('leave_requests')
      .select('*, leave_types(name), employees(employee_code, first_name, last_name)')
      .eq('organization_id', orgId);

    if (!fullVis) {
      if (!membership.employeeId) return [];
      dbQuery = dbQuery.eq('employee_id', membership.employeeId);
    } else {
      if (query.employeeId) dbQuery = dbQuery.eq('employee_id', query.employeeId);
      if (query.branchId) dbQuery = dbQuery.eq('branch_id', query.branchId);
      else if (membership.branchScopeMode === 'assigned' && membership.branchIds.length > 0) {
        dbQuery = dbQuery.in('branch_id', membership.branchIds);
      }
    }

    if (query.status) dbQuery = dbQuery.eq('status', query.status);
    if (query.startDate) dbQuery = dbQuery.lte('start_date', query.endDate ?? '2100-12-31');
    if (query.endDate) dbQuery = dbQuery.gte('end_date', query.startDate ?? '2020-01-01');

    const { data, error } = await dbQuery
      .order('start_date', { ascending: false })
      .limit(query.limit);
    if (error) throw new AppError(error.message, 'LEAVE_REQUEST_QUERY_ERROR', 500);

    return (data ?? []).map((row) => {
      const lt = row.leave_types as unknown as { name: string } | null;
      const emp = row.employees as unknown as {
        employee_code: string;
        first_name: string;
        last_name: string;
      } | null;
      return {
        id: row.id,
        organizationId: row.organization_id,
        branchId: row.branch_id,
        employeeId: row.employee_id,
        employeeCode: emp?.employee_code ?? null,
        employeeName: emp ? `${emp.first_name} ${emp.last_name}`.trim() : null,
        leaveTypeId: row.leave_type_id,
        leaveTypeName: lt?.name,
        startDate: row.start_date,
        endDate: row.end_date,
        isHalfDay: row.is_half_day,
        halfDayPeriod: row.half_day_period as 'morning' | 'afternoon' | null,
        totalDays: Number(row.total_days),
        reason: row.reason,
        attachmentUrl: row.attachment_url,
        status: row.status as LeaveRequestStatus,
        workflowId: row.workflow_id,
        currentStep: row.current_step,
        totalSteps: row.total_steps,
        approvalHistory: Array.isArray(row.approval_history)
          ? (row.approval_history as unknown as ApprovalHistoryStep[])
          : [],
        finalDecisionBy: row.final_decision_by,
        finalDecisionAt: row.final_decision_at ? new Date(row.final_decision_at) : null,
        rejectionReason: row.rejection_reason,
        createdAt: new Date(row.created_at),
      };
    });
  }

  async createLeaveRequest(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateLeaveRequestInput,
  ): Promise<LeaveRequestRecord> {
    const orgId = authContext.activeOrganizationId as string;
    const canManage = authContext.permissions.includes('employees.manage');
    const employeeId = input.employeeId ?? authContext.activeMembership?.employeeId;

    if (!employeeId) throw new ValidationError('employeeId is required');
    if (!canManage && authContext.activeMembership?.employeeId !== employeeId) {
      throw new ForbiddenError('Employees can only submit leave requests for themselves');
    }

    const [{ data: emp }, { data: leaveType }] = await Promise.all([
      supabase
        .from('employees')
        .select('id, branch_id, department_id')
        .eq('id', employeeId)
        .eq('organization_id', orgId)
        .maybeSingle(),
      supabase
        .from('leave_types')
        .select('*')
        .eq('id', input.leaveTypeId)
        .eq('organization_id', orgId)
        .maybeSingle(),
    ]);

    if (!emp) throw new OrganizationIsolationError();
    if (!leaveType) throw new NotFoundError('LeaveType', input.leaveTypeId);

    const totalDays = input.isHalfDay
      ? 0.5
      : diffIsoDays(input.startDate, input.endDate) + 1;

    const year = Number(input.startDate.slice(0, 4));
    const writer = this.getBalanceWriter(supabase);
    const { data: balanceRow } = await writer
      .from('leave_balances')
      .select('*')
      .eq('organization_id', orgId)
      .eq('employee_id', employeeId)
      .eq('leave_type_id', leaveType.id)
      .eq('balance_year', year)
      .maybeSingle();

    const available = balanceRow
      ? computeAvailableLeaveDays(balanceRow)
      : Number(leaveType.default_annual_days);

    if (!leaveType.allow_negative_balance && totalDays > available) {
      throw new ValidationError(
        `Insufficient leave balance: requested ${totalDays} day(s), available ${available} day(s)`,
      );
    }

    const wfMeta = await resolveApprovalWorkflow(
      supabase,
      orgId,
      'leave',
      emp.branch_id,
      emp.department_id,
    );

    const { data, error } = await supabase
      .from('leave_requests')
      .insert({
        organization_id: orgId,
        branch_id: emp.branch_id,
        employee_id: employeeId,
        leave_type_id: leaveType.id,
        start_date: input.startDate,
        end_date: input.endDate,
        is_half_day: input.isHalfDay,
        half_day_period: input.halfDayPeriod ?? null,
        total_days: totalDays,
        reason: input.reason,
        attachment_url: input.attachmentUrl ?? null,
        status: 'pending',
        workflow_id: wfMeta.workflowId,
        current_step: 1,
        total_steps: wfMeta.totalSteps,
        created_by: authContext.user.id,
      })
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    // Reserve pending_days atomically on balance row
    if (!balanceRow) {
      await writer.from('leave_balances').insert({
        organization_id: orgId,
        employee_id: employeeId,
        leave_type_id: leaveType.id,
        balance_year: year,
        entitled_days: Number(leaveType.default_annual_days),
        pending_days: totalDays,
      });
    } else {
      await writer
        .from('leave_balances')
        .update({ pending_days: Number(balanceRow.pending_days) + totalDays })
        .eq('id', balanceRow.id);
    }

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'leave_request.created',
      entityType: 'leave_request',
      entityId: data.id,
      metadata: { employeeId, leaveType: leaveType.code, totalDays, totalSteps: wfMeta.totalSteps },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      branchId: data.branch_id,
      employeeId: data.employee_id,
      leaveTypeId: data.leave_type_id,
      leaveTypeName: leaveType.name,
      startDate: data.start_date,
      endDate: data.end_date,
      isHalfDay: data.is_half_day,
      halfDayPeriod: data.half_day_period as 'morning' | 'afternoon' | null,
      totalDays: Number(data.total_days),
      reason: data.reason,
      attachmentUrl: data.attachment_url,
      status: data.status as LeaveRequestStatus,
      workflowId: data.workflow_id,
      currentStep: data.current_step,
      totalSteps: data.total_steps,
      approvalHistory: [],
      finalDecisionBy: null,
      finalDecisionAt: null,
      rejectionReason: null,
      createdAt: new Date(data.created_at),
    };
  }

  async reviewLeaveRequest(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    requestId: string,
    input: ReviewLeaveRequestInput,
  ): Promise<LeaveRequestRecord> {
    const orgId = authContext.activeOrganizationId as string;
    const canApprove = authContext.permissions.includes('attendance.approve');
    const selfEmpId = authContext.activeMembership?.employeeId;

    const { data: existing } = await supabase
      .from('leave_requests')
      .select('*')
      .eq('id', requestId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!existing) throw new NotFoundError('LeaveRequest', requestId);
    if (existing.status !== 'pending') {
      throw new ValidationError('Leave request is already finalized');
    }

    if (input.action === 'cancel') {
      if (selfEmpId !== existing.employee_id && !canApprove) {
        throw new ForbiddenError('Only requester or approver can cancel this leave request');
      }
    } else if (!canApprove) {
      throw new ForbiddenError('Requires attendance.approve permission');
    } else if (existing.branch_id) {
      assertBranchAccess(authContext, existing.branch_id);
    }

    const history = Array.isArray(existing.approval_history)
      ? ([...existing.approval_history] as unknown as ApprovalHistoryStep[])
      : [];
    const nowIso = new Date().toISOString();

    let nextStatus: LeaveRequestStatus = 'pending';
    let nextStep = existing.current_step;

    if (input.action === 'approve') {
      history.push({
        step: existing.current_step,
        actorUserId: authContext.user.id,
        action: 'approved',
        note: input.note ?? null,
        timestamp: nowIso,
      });

      if (existing.current_step >= existing.total_steps) {
        nextStatus = 'approved';
      } else {
        nextStep = existing.current_step + 1;
      }
    } else if (input.action === 'reject') {
      history.push({
        step: existing.current_step,
        actorUserId: authContext.user.id,
        action: 'rejected',
        note: input.note ?? null,
        timestamp: nowIso,
      });
      nextStatus = 'rejected';
    } else {
      nextStatus = 'cancelled';
    }

    const writer = this.getBalanceWriter(supabase);
    const year = Number(existing.start_date.slice(0, 4));
    const days = Number(existing.total_days);

    if (nextStatus === 'approved' || nextStatus === 'rejected' || nextStatus === 'cancelled') {
      const { data: bal } = await writer
        .from('leave_balances')
        .select('*')
        .eq('organization_id', orgId)
        .eq('employee_id', existing.employee_id)
        .eq('leave_type_id', existing.leave_type_id)
        .eq('balance_year', year)
        .maybeSingle();

      if (bal) {
        const nextPending = Math.max(0, Number(bal.pending_days) - days);
        const nextUsed =
          nextStatus === 'approved' ? Number(bal.used_days) + days : Number(bal.used_days);
        await writer
          .from('leave_balances')
          .update({ pending_days: nextPending, used_days: nextUsed })
          .eq('id', bal.id);

        if (nextStatus === 'approved') {
          await writer.from('leave_accrual_logs').insert({
            organization_id: orgId,
            employee_id: existing.employee_id,
            leave_type_id: existing.leave_type_id,
            leave_balance_id: bal.id,
            accrual_year: year,
            days_delta: -days,
            accrual_type: 'leave_deduction',
            notes: `Leave request ${requestId} approved`,
            created_by: authContext.user.id,
          });
        }
      }
    }

    const { data: updated, error } = await supabase
      .from('leave_requests')
      .update({
        status: nextStatus,
        current_step: nextStep,
        approval_history: history as unknown as Json,
        ...(nextStatus !== 'pending'
          ? {
              final_decision_by: authContext.user.id,
              final_decision_at: nowIso,
              rejection_reason: input.action === 'reject' ? (input.note ?? null) : null,
            }
          : {}),
      })
      .eq('id', requestId)
      .eq('organization_id', orgId)
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: `leave_request.${input.action}`,
      entityType: 'leave_request',
      entityId: requestId,
      metadata: { nextStatus, currentStep: nextStep, totalSteps: updated.total_steps },
    });

    return {
      id: updated.id,
      organizationId: updated.organization_id,
      branchId: updated.branch_id,
      employeeId: updated.employee_id,
      leaveTypeId: updated.leave_type_id,
      startDate: updated.start_date,
      endDate: updated.end_date,
      isHalfDay: updated.is_half_day,
      halfDayPeriod: updated.half_day_period as 'morning' | 'afternoon' | null,
      totalDays: Number(updated.total_days),
      reason: updated.reason,
      attachmentUrl: updated.attachment_url,
      status: updated.status as LeaveRequestStatus,
      workflowId: updated.workflow_id,
      currentStep: updated.current_step,
      totalSteps: updated.total_steps,
      approvalHistory: history,
      finalDecisionBy: updated.final_decision_by,
      finalDecisionAt: updated.final_decision_at ? new Date(updated.final_decision_at) : null,
      rejectionReason: updated.rejection_reason,
      createdAt: new Date(updated.created_at),
    };
  }

  // ─── OVERTIME RULES, REQUESTS & COMPARISON ────────────────────────────────
  async listOvertimeRules(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<OvertimeRuleRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('overtime_rules')
      .select('*')
      .eq('organization_id', orgId)
      .order('name', { ascending: true });
    if (error) throw new AppError(error.message, 'OVERTIME_RULE_QUERY_ERROR', 500);

    return (data ?? []).map((r) => ({
      id: r.id,
      organizationId: r.organization_id,
      branchId: r.branch_id,
      name: r.name,
      code: r.code,
      weekdayMultiplier: Number(r.weekday_multiplier),
      weekendMultiplier: Number(r.weekend_multiplier),
      holidayMultiplier: Number(r.holiday_multiplier),
      minBlockMinutes: r.min_block_minutes,
      maxDailyMinutes: r.max_daily_minutes,
      maxMonthlyMinutes: r.max_monthly_minutes,
      requiresPreApproval: r.requires_pre_approval,
      isDefault: r.is_default,
      isActive: r.is_active,
      createdAt: new Date(r.created_at),
    }));
  }

  async createOvertimeRule(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateOvertimeRuleInput,
  ): Promise<OvertimeRuleRecord> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to configure overtime rules');
    }
    const orgId = authContext.activeOrganizationId as string;
    if (input.branchId) assertBranchAccess(authContext, input.branchId);

    const { data, error } = await supabase
      .from('overtime_rules')
      .insert({
        organization_id: orgId,
        branch_id: input.branchId ?? null,
        name: input.name,
        code: input.code,
        weekday_multiplier: input.weekdayMultiplier,
        weekend_multiplier: input.weekendMultiplier,
        holiday_multiplier: input.holidayMultiplier,
        min_block_minutes: input.minBlockMinutes,
        max_daily_minutes: input.maxDailyMinutes,
        max_monthly_minutes: input.maxMonthlyMinutes,
        requires_pre_approval: input.requiresPreApproval,
        is_default: input.isDefault,
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') throw new DuplicateError('OvertimeRule', 'code');
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'overtime_rule.created',
      entityType: 'overtime_rule',
      entityId: data.id,
      metadata: { code: data.code },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      branchId: data.branch_id,
      name: data.name,
      code: data.code,
      weekdayMultiplier: Number(data.weekday_multiplier),
      weekendMultiplier: Number(data.weekend_multiplier),
      holidayMultiplier: Number(data.holiday_multiplier),
      minBlockMinutes: data.min_block_minutes,
      maxDailyMinutes: data.max_daily_minutes,
      maxMonthlyMinutes: data.max_monthly_minutes,
      requiresPreApproval: data.requires_pre_approval,
      isDefault: data.is_default,
      isActive: data.is_active,
      createdAt: new Date(data.created_at),
    };
  }

  async listOvertimeRequests(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    query: WorkforceListQueryInput,
  ): Promise<OvertimeRequestRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const fullVis = hasFullHrVisibility(authContext);
    const membership = authContext.activeMembership!;

    if (query.branchId) assertBranchAccess(authContext, query.branchId);
    if (!fullVis && query.employeeId && query.employeeId !== membership.employeeId) {
      throw new ForbiddenError('Cannot inspect overtime requests of another employee');
    }

    let dbQuery = supabase
      .from('overtime_requests')
      .select('*, employees(employee_code, first_name, last_name)')
      .eq('organization_id', orgId);

    if (!fullVis) {
      if (!membership.employeeId) return [];
      dbQuery = dbQuery.eq('employee_id', membership.employeeId);
    } else {
      if (query.employeeId) dbQuery = dbQuery.eq('employee_id', query.employeeId);
      if (query.branchId) dbQuery = dbQuery.eq('branch_id', query.branchId);
      else if (membership.branchScopeMode === 'assigned' && membership.branchIds.length > 0) {
        dbQuery = dbQuery.in('branch_id', membership.branchIds);
      }
    }

    if (query.status) dbQuery = dbQuery.eq('status', query.status);

    const { data, error } = await dbQuery
      .order('work_date', { ascending: false })
      .limit(query.limit);
    if (error) throw new AppError(error.message, 'OVERTIME_REQUEST_QUERY_ERROR', 500);

    return (data ?? []).map((r) => {
      const emp = r.employees as unknown as {
        employee_code: string;
        first_name: string;
        last_name: string;
      } | null;
      return {
        id: r.id,
        organizationId: r.organization_id,
        branchId: r.branch_id,
        employeeId: r.employee_id,
        employeeCode: emp?.employee_code ?? null,
        employeeName: emp ? `${emp.first_name} ${emp.last_name}`.trim() : null,
        overtimeRuleId: r.overtime_rule_id,
        workDate: r.work_date,
        startTime: r.start_time,
        endTime: r.end_time,
        requestedMinutes: r.requested_minutes,
        approvedMinutes: r.approved_minutes,
        calculatedMinutes: r.calculated_minutes,
        reason: r.reason,
        status: r.status as OvertimeRequestStatus,
        workflowId: r.workflow_id,
        currentStep: r.current_step,
        totalSteps: r.total_steps,
        approvalHistory: Array.isArray(r.approval_history)
          ? (r.approval_history as unknown as ApprovalHistoryStep[])
          : [],
        reviewedBy: r.reviewed_by,
        reviewedAt: r.reviewed_at ? new Date(r.reviewed_at) : null,
        reviewNote: r.review_note,
        createdAt: new Date(r.created_at),
      };
    });
  }

  async createOvertimeRequest(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateOvertimeRequestInput,
  ): Promise<OvertimeRequestRecord> {
    const orgId = authContext.activeOrganizationId as string;
    const canManage = authContext.permissions.includes('employees.manage');
    const employeeId = input.employeeId ?? authContext.activeMembership?.employeeId;

    if (!employeeId) throw new ValidationError('employeeId is required');
    if (!canManage && authContext.activeMembership?.employeeId !== employeeId) {
      throw new ForbiddenError('Employees can only request overtime for themselves');
    }

    const [{ data: emp }, { data: summary }] = await Promise.all([
      supabase
        .from('employees')
        .select('id, branch_id, department_id')
        .eq('id', employeeId)
        .eq('organization_id', orgId)
        .maybeSingle(),
      supabase
        .from('attendance_daily_summaries')
        .select('overtime_minutes')
        .eq('organization_id', orgId)
        .eq('employee_id', employeeId)
        .eq('work_date', input.workDate)
        .maybeSingle(),
    ]);

    if (!emp) throw new OrganizationIsolationError();

    const wfMeta = await resolveApprovalWorkflow(
      supabase,
      orgId,
      'overtime',
      emp.branch_id,
      emp.department_id,
    );

    const { data, error } = await supabase
      .from('overtime_requests')
      .insert({
        organization_id: orgId,
        branch_id: emp.branch_id,
        employee_id: employeeId,
        overtime_rule_id: input.overtimeRuleId ?? null,
        work_date: input.workDate,
        start_time: input.startTime ?? null,
        end_time: input.endTime ?? null,
        requested_minutes: input.requestedMinutes,
        calculated_minutes: summary?.overtime_minutes ?? 0,
        reason: input.reason,
        status: 'pending',
        workflow_id: wfMeta.workflowId,
        current_step: 1,
        total_steps: wfMeta.totalSteps,
        created_by: authContext.user.id,
      })
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'overtime_request.created',
      entityType: 'overtime_request',
      entityId: data.id,
      metadata: { employeeId, workDate: input.workDate, requestedMinutes: input.requestedMinutes },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      branchId: data.branch_id,
      employeeId: data.employee_id,
      overtimeRuleId: data.overtime_rule_id,
      workDate: data.work_date,
      startTime: data.start_time,
      endTime: data.end_time,
      requestedMinutes: data.requested_minutes,
      approvedMinutes: data.approved_minutes,
      calculatedMinutes: data.calculated_minutes,
      reason: data.reason,
      status: data.status as OvertimeRequestStatus,
      workflowId: data.workflow_id,
      currentStep: data.current_step,
      totalSteps: data.total_steps,
      approvalHistory: [],
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: null,
      createdAt: new Date(data.created_at),
    };
  }

  async reviewOvertimeRequest(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    requestId: string,
    input: ReviewOvertimeRequestInput,
  ): Promise<OvertimeRequestRecord> {
    const orgId = authContext.activeOrganizationId as string;
    const canApprove = authContext.permissions.includes('attendance.approve');
    const selfEmpId = authContext.activeMembership?.employeeId;

    const { data: existing } = await supabase
      .from('overtime_requests')
      .select('*')
      .eq('id', requestId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!existing) throw new NotFoundError('OvertimeRequest', requestId);
    if (existing.status !== 'pending') throw new ValidationError('Overtime request already finalized');

    if (input.action === 'cancel') {
      if (selfEmpId !== existing.employee_id && !canApprove) {
        throw new ForbiddenError('Cannot cancel another employee overtime request');
      }
    } else if (!canApprove) {
      throw new ForbiddenError('Requires attendance.approve permission');
    } else if (existing.branch_id) {
      assertBranchAccess(authContext, existing.branch_id);
    }

    const history = Array.isArray(existing.approval_history)
      ? ([...existing.approval_history] as unknown as ApprovalHistoryStep[])
      : [];
    const nowIso = new Date().toISOString();

    let nextStatus: OvertimeRequestStatus = 'pending';
    let nextStep = existing.current_step;
    let approvedMinutes = existing.approved_minutes;

    if (input.action === 'approve') {
      history.push({
        step: existing.current_step,
        actorUserId: authContext.user.id,
        action: 'approved',
        note: input.note ?? null,
        timestamp: nowIso,
      });
      if (existing.current_step >= existing.total_steps) {
        nextStatus = 'approved';
        approvedMinutes = input.approvedMinutes ?? existing.requested_minutes;
      } else {
        nextStep = existing.current_step + 1;
      }
    } else if (input.action === 'reject') {
      nextStatus = 'rejected';
    } else {
      nextStatus = 'cancelled';
    }

    const { data: updated, error } = await supabase
      .from('overtime_requests')
      .update({
        status: nextStatus,
        current_step: nextStep,
        approved_minutes: approvedMinutes,
        approval_history: history as unknown as Json,
        ...(nextStatus !== 'pending'
          ? {
              reviewed_by: authContext.user.id,
              reviewed_at: nowIso,
              review_note: input.note ?? null,
            }
          : {}),
      })
      .eq('id', requestId)
      .eq('organization_id', orgId)
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: `overtime_request.${input.action}`,
      entityType: 'overtime_request',
      entityId: requestId,
      metadata: { nextStatus, approvedMinutes },
    });

    return {
      id: updated.id,
      organizationId: updated.organization_id,
      branchId: updated.branch_id,
      employeeId: updated.employee_id,
      overtimeRuleId: updated.overtime_rule_id,
      workDate: updated.work_date,
      startTime: updated.start_time,
      endTime: updated.end_time,
      requestedMinutes: updated.requested_minutes,
      approvedMinutes: updated.approved_minutes,
      calculatedMinutes: updated.calculated_minutes,
      reason: updated.reason,
      status: updated.status as OvertimeRequestStatus,
      workflowId: updated.workflow_id,
      currentStep: updated.current_step,
      totalSteps: updated.total_steps,
      approvalHistory: history,
      reviewedBy: updated.reviewed_by,
      reviewedAt: updated.reviewed_at ? new Date(updated.reviewed_at) : null,
      reviewNote: updated.review_note,
      createdAt: new Date(updated.created_at),
    };
  }

  async getOvertimeComparison(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    startDate: string,
    endDate: string,
    branchId?: string,
  ): Promise<OvertimeComparisonRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    if (!hasFullHrVisibility(authContext)) {
      throw new ForbiddenError('Overtime variance comparison requires manager/HR access');
    }
    if (branchId) assertBranchAccess(authContext, branchId);

    const [sumRes, otRes] = await Promise.all([
      supabase
        .from('attendance_daily_summaries')
        .select('employee_id, work_date, overtime_minutes, employees(employee_code, first_name, last_name)')
        .eq('organization_id', orgId)
        .gte('work_date', startDate)
        .lte('work_date', endDate)
        .gt('overtime_minutes', 0),
      supabase
        .from('overtime_requests')
        .select('employee_id, work_date, approved_minutes')
        .eq('organization_id', orgId)
        .eq('status', 'approved')
        .gte('work_date', startDate)
        .lte('work_date', endDate),
    ]);

    const summaries = (sumRes.data ?? []).map((row) => {
      const emp = row.employees as unknown as {
        employee_code: string;
        first_name: string;
        last_name: string;
      } | null;
      return {
        employeeId: row.employee_id,
        employeeCode: emp?.employee_code ?? null,
        employeeName: emp ? `${emp.first_name} ${emp.last_name}`.trim() : null,
        workDate: row.work_date,
        overtimeMinutes: row.overtime_minutes,
      };
    });

    const approved = (otRes.data ?? []).map((r) => ({
      employeeId: r.employee_id,
      workDate: r.work_date,
      approvedMinutes: r.approved_minutes,
    }));

    return buildOvertimeComparison(summaries, approved);
  }

  // ─── HOLIDAYS & ANNOUNCEMENTS ─────────────────────────────────────────────
  async listHolidays(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    year?: number,
  ): Promise<HolidayRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    let dbQuery = supabase
      .from('holidays')
      .select('*')
      .eq('organization_id', orgId);

    if (year) dbQuery = dbQuery.eq('holiday_year', year);

    const { data, error } = await dbQuery.order('holiday_date', { ascending: true });
    if (error) throw new AppError(error.message, 'HOLIDAY_QUERY_ERROR', 500);

    return (data ?? []).map((h) => ({
      id: h.id,
      organizationId: h.organization_id,
      scope: h.scope as HolidayScope,
      branchId: h.branch_id,
      employeeId: h.employee_id,
      countryCode: h.country_code,
      holidayDate: h.holiday_date,
      holidayYear: h.holiday_year,
      name: h.name,
      isPaid: h.is_paid,
      overtimeMultiplier: Number(h.overtime_multiplier),
      isRecurring: h.is_recurring,
      description: h.description,
      createdAt: new Date(h.created_at),
    }));
  }

  async createHoliday(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateHolidayInput,
  ): Promise<HolidayRecord> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to configure holidays');
    }
    const orgId = authContext.activeOrganizationId as string;
    if (input.branchId) assertBranchAccess(authContext, input.branchId);

    const { data, error } = await supabase
      .from('holidays')
      .insert({
        organization_id: orgId,
        scope: input.scope,
        branch_id: input.scope === 'branch' ? (input.branchId ?? null) : null,
        employee_id: input.scope === 'employee' ? (input.employeeId ?? null) : null,
        country_code: input.countryCode ?? null,
        holiday_date: input.holidayDate,
        holiday_year: Number(input.holidayDate.slice(0, 4)),
        name: input.name,
        is_paid: input.isPaid,
        overtime_multiplier: input.overtimeMultiplier,
        is_recurring: input.isRecurring,
        description: input.description ?? null,
        created_by: authContext.user.id,
      })
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'holiday.created',
      entityType: 'holiday',
      entityId: data.id,
      metadata: { scope: data.scope, holidayDate: data.holiday_date, name: data.name },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      scope: data.scope as HolidayScope,
      branchId: data.branch_id,
      employeeId: data.employee_id,
      countryCode: data.country_code,
      holidayDate: data.holiday_date,
      holidayYear: data.holiday_year,
      name: data.name,
      isPaid: data.is_paid,
      overtimeMultiplier: Number(data.overtime_multiplier),
      isRecurring: data.is_recurring,
      description: data.description,
      createdAt: new Date(data.created_at),
    };
  }

  async deleteHoliday(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    holidayId: string,
  ): Promise<void> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to delete holidays');
    }
    const orgId = authContext.activeOrganizationId as string;
    const { error } = await supabase
      .from('holidays')
      .delete()
      .eq('id', holidayId)
      .eq('organization_id', orgId);
    if (error) throw new AppError(error.message, 'HOLIDAY_DELETE_ERROR', 400);
  }

  async listAnnouncements(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<AnnouncementRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('announcements')
      .select('*')
      .eq('organization_id', orgId)
      .eq('is_active', true)
      .order('published_at', { ascending: false })
      .limit(30);
    if (error) throw new AppError(error.message, 'ANNOUNCEMENT_QUERY_ERROR', 500);

    return (data ?? []).map((a) => ({
      id: a.id,
      organizationId: a.organization_id,
      branchId: a.branch_id,
      title: a.title,
      body: a.body,
      priority: a.priority as AnnouncementRecord['priority'],
      publishedAt: new Date(a.published_at),
      expiresAt: a.expires_at ? new Date(a.expires_at) : null,
      isActive: a.is_active,
      createdBy: a.created_by,
      createdAt: new Date(a.created_at),
    }));
  }

  async createAnnouncement(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateAnnouncementInput,
  ): Promise<AnnouncementRecord> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to publish announcements');
    }
    const orgId = authContext.activeOrganizationId as string;
    if (input.branchId) assertBranchAccess(authContext, input.branchId);

    const { data, error } = await supabase
      .from('announcements')
      .insert({
        organization_id: orgId,
        branch_id: input.branchId ?? null,
        title: input.title,
        body: input.body,
        priority: input.priority,
        expires_at: input.expiresAt ? input.expiresAt.toISOString() : null,
        created_by: authContext.user.id,
      })
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    return {
      id: data.id,
      organizationId: data.organization_id,
      branchId: data.branch_id,
      title: data.title,
      body: data.body,
      priority: data.priority as AnnouncementRecord['priority'],
      publishedAt: new Date(data.published_at),
      expiresAt: data.expires_at ? new Date(data.expires_at) : null,
      isActive: data.is_active,
      createdBy: data.created_by,
      createdAt: new Date(data.created_at),
    };
  }

  // ─── EMPLOYEE SELF-SERVICE (ESS) AGGREGATED PORTAL ────────────────────────
  async getSelfServiceOverview(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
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
    const orgId = authContext.activeOrganizationId as string;
    const employeeId = authContext.activeMembership?.employeeId ?? null;
    const targetMonth =
      month && /^\d{4}-\d{2}$/.test(month) ? month : new Date().toISOString().slice(0, 7);
    const startDate = `${targetMonth}-01`;
    const endDate = `${targetMonth}-31`;

    const [announcements, holidays] = await Promise.all([
      this.listAnnouncements(supabase, authContext),
      this.listHolidays(supabase, authContext, Number(targetMonth.slice(0, 4))),
    ]);

    if (!employeeId) {
      return {
        linkedEmployeeId: null,
        month: targetMonth,
        timesheetSummary: {
          totalDays: 0,
          presentDays: 0,
          lateDays: 0,
          absentDays: 0,
          totalNetMinutes: 0,
          totalOvertimeMinutes: 0,
        },
        announcements,
        holidays,
      };
    }

    const { data: summaries } = await supabase
      .from('attendance_daily_summaries')
      .select('status, net_work_minutes, overtime_minutes')
      .eq('organization_id', orgId)
      .eq('employee_id', employeeId)
      .gte('work_date', startDate)
      .lte('work_date', endDate);

    let presentDays = 0;
    let lateDays = 0;
    let absentDays = 0;
    let totalNetMinutes = 0;
    let totalOvertimeMinutes = 0;

    for (const s of summaries ?? []) {
      totalNetMinutes += s.net_work_minutes;
      totalOvertimeMinutes += s.overtime_minutes;
      if (s.status === 'present') presentDays += 1;
      else if (s.status === 'late') {
        presentDays += 1;
        lateDays += 1;
      } else if (s.status === 'absent') absentDays += 1;
    }

    return {
      linkedEmployeeId: employeeId,
      month: targetMonth,
      timesheetSummary: {
        totalDays: (summaries ?? []).length,
        presentDays,
        lateDays,
        absentDays,
        totalNetMinutes,
        totalOvertimeMinutes,
      },
      announcements,
      holidays,
    };
  }
}
