import { Injectable } from '@nestjs/common';
import {
  SupabaseAttendanceStore,
  mapDbRuleSetRow,
  type DbRuleSetRow,
  type ExecutedRecalculationResult,
} from '@timeos/attendance-engine';
import type { Json, TablesUpdate, TypedSupabaseClient } from '@timeos/database';
import {
  AppError,
  DailyAttendanceStatus,
  DuplicateError,
  ForbiddenError,
  NotFoundError,
  OrganizationIsolationError,
  ValidationError,
  type AttendanceAdjustmentRecord,
  type AttendanceAdjustmentStatus,
  type AttendanceAdjustmentType,
  type AttendanceCalculationRunRecord,
  type AttendanceDailySummaryRecord,
  type AttendanceExceptionRecord,
  type AttendanceExceptionSeverity,
  type AttendanceExceptionStatus,
  type AttendanceExceptionType,
  type AttendanceRuleSet,
  type AttendanceSegmentRecord,
  type AttendanceSegmentType,
  type AuthContext,
  type ClassifiedPunchDirection,
  type NormalizedAttendanceEvent,
  type ShiftType,
} from '@timeos/shared';
import type {
  AttendanceExceptionsQueryInput,
  CreateAttendanceAdjustmentInput,
  CreateAttendanceRuleSetInput,
  DailyAttendanceListQueryInput,
  PaginationInput,
  RecalculateAttendanceInput,
  ReviewAttendanceAdjustmentInput,
  UpdateAttendanceRuleSetInput,
} from '@timeos/validation';
import { AuditService } from '../audit/audit.service';
import { SupabaseService } from '../supabase/supabase.service';

export interface AttendanceEventsQuery extends PaginationInput {
  employeeId?: string;
  branchId?: string;
  startDate?: string;
  endDate?: string;
}

export interface AttendanceAdjustmentsQuery extends PaginationInput {
  employeeId?: string;
  branchId?: string;
  status?: AttendanceAdjustmentStatus;
  workDate?: string;
}

interface AttendanceScopePredicates {
  emptyResult: boolean;
  branchIdEq?: string;
  branchIdsIn?: string[];
  employeeIdEq?: string;
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly auditService: AuditService,
    private readonly supabaseService: SupabaseService,
  ) {}

  private hasFullAttendanceVisibility(authContext: AuthContext): boolean {
    const perms = new Set(authContext.permissions);
    return (
      perms.has('attendance.approve') ||
      (perms.has('attendance.read') && perms.has('employees.read'))
    );
  }

  private assertBranchAccess(authContext: AuthContext, branchId: string | null | undefined): void {
    const membership = authContext.activeMembership;
    if (!membership || membership.branchScopeMode !== 'assigned') return;
    if (!branchId || !membership.branchIds.includes(branchId)) {
      throw new ForbiddenError('Access denied for the specified branch scope');
    }
  }

  private resolveScopePredicates(
    authContext: AuthContext,
    requestedBranchId?: string,
    requestedEmployeeId?: string,
  ): AttendanceScopePredicates {
    const membership = authContext.activeMembership!;

    if (!this.hasFullAttendanceVisibility(authContext)) {
      if (!membership.employeeId) {
        return { emptyResult: true };
      }
      if (requestedEmployeeId && requestedEmployeeId !== membership.employeeId) {
        throw new ForbiddenError('You can only inspect your own attendance records');
      }
      return {
        emptyResult: false,
        employeeIdEq: membership.employeeId,
      };
    }

    if (requestedBranchId) {
      this.assertBranchAccess(authContext, requestedBranchId);
      return {
        emptyResult: false,
        branchIdEq: requestedBranchId,
        employeeIdEq: requestedEmployeeId,
      };
    }

    if (membership.branchScopeMode === 'assigned') {
      if (membership.branchIds.length === 0) {
        return { emptyResult: true };
      }
      return {
        emptyResult: false,
        branchIdsIn: membership.branchIds,
        employeeIdEq: requestedEmployeeId,
      };
    }

    return {
      emptyResult: false,
      employeeIdEq: requestedEmployeeId,
    };
  }

  private async verifyRuleScopeRefs(
    supabase: TypedSupabaseClient,
    organizationId: string,
    branchId?: string | null,
    departmentId?: string | null,
    employeeId?: string | null,
  ): Promise<void> {
    if (branchId) {
      const { data } = await supabase
        .from('branches')
        .select('id')
        .eq('id', branchId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (!data) throw new OrganizationIsolationError();
    }
    if (departmentId) {
      const { data } = await supabase
        .from('departments')
        .select('id')
        .eq('id', departmentId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (!data) throw new OrganizationIsolationError();
    }
    if (employeeId) {
      const { data } = await supabase
        .from('employees')
        .select('id')
        .eq('id', employeeId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (!data) throw new OrganizationIsolationError();
    }
  }

  async listRuleSets(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<AttendanceRuleSet[]> {
    const orgId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('attendance_rule_sets')
      .select('*')
      .eq('organization_id', orgId)
      .order('priority', { ascending: false })
      .order('name', { ascending: true });

    if (error) {
      throw new AppError(error.message, 'ATTENDANCE_RULE_SET_QUERY_ERROR', 500);
    }

    const membership = authContext.activeMembership!;
    const rows = (data ?? []).filter((row) => {
      if (membership.branchScopeMode !== 'assigned') return true;
      return !row.branch_id || membership.branchIds.includes(row.branch_id);
    });

    return rows.map((row) => mapDbRuleSetRow(row as DbRuleSetRow));
  }

  async createRuleSet(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateAttendanceRuleSetInput,
  ): Promise<AttendanceRuleSet> {
    const orgId = authContext.activeOrganizationId as string;
    if (input.branchId) {
      this.assertBranchAccess(authContext, input.branchId);
    }
    await this.verifyRuleScopeRefs(
      supabase,
      orgId,
      input.branchId,
      input.departmentId,
      input.employeeId,
    );

    const { data, error } = await supabase
      .from('attendance_rule_sets')
      .insert({
        organization_id: orgId,
        name: input.name,
        code: input.code,
        description: input.description ?? null,
        scope_type: input.scopeType,
        branch_id: input.branchId ?? null,
        department_id: input.departmentId ?? null,
        employee_id: input.employeeId ?? null,
        shift_type: input.shiftType,
        priority: input.priority,
        is_default: input.isDefault,
        is_active: input.isActive,
        effective_from: input.effectiveFrom ?? null,
        effective_to: input.effectiveTo ?? null,
        timezone: input.timezone ?? null,
        punch_classification_mode: input.punchClassificationMode,
        dedup_window_seconds: input.dedupWindowSeconds,
        delayed_sync_threshold_seconds: input.delayedSyncThresholdSeconds,
        late_grace_minutes: input.lateGraceMinutes,
        early_leave_grace_minutes: input.earlyLeaveGraceMinutes,
        grace_deduction_mode: input.graceDeductionMode,
        rounding_mode: input.roundingMode,
        rounding_interval_minutes: input.roundingIntervalMinutes,
        round_punches: input.roundPunches,
        round_work_minutes: input.roundWorkMinutes,
        round_overtime_minutes: input.roundOvertimeMinutes,
        break_mode: input.breakMode,
        auto_deduct_break_minutes: input.autoDeductBreakMinutes,
        auto_deduct_after_minutes: input.autoDeductAfterMinutes,
        half_day_threshold_minutes: input.halfDayThresholdMinutes,
        min_present_minutes: input.minPresentMinutes,
        overtime_enabled: input.overtimeEnabled,
        overtime_threshold_minutes: input.overtimeThresholdMinutes,
        overtime_grace_minutes: input.overtimeGraceMinutes,
        holiday_work_as_overtime: input.holidayWorkAsOvertime,
        weekly_off_work_as_overtime: input.weeklyOffWorkAsOvertime,
        weekly_off_days: input.weeklyOffDays,
        schedule_blocks: input.scheduleBlocks as unknown as Json,
        rotation_anchor_date: input.rotationAnchorDate ?? null,
        rotation_cycle: input.rotationCycle as unknown as Json,
        holidays: input.holidays as unknown as Json,
        created_by: authContext.user.id,
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new DuplicateError('Attendance rule set', 'code');
      }
      throw new AppError(error.message, 'ATTENDANCE_RULE_SET_CREATE_ERROR', 400);
    }

    const mapped = mapDbRuleSetRow(data as DbRuleSetRow);
    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'attendance_rule_set.created',
      entityType: 'attendance_rule_set',
      entityId: mapped.id,
      metadata: { code: mapped.code, shiftType: mapped.shiftType, scopeType: mapped.scopeType },
    });

    return mapped;
  }

  async updateRuleSet(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    ruleSetId: string,
    input: UpdateAttendanceRuleSetInput,
  ): Promise<AttendanceRuleSet> {
    const orgId = authContext.activeOrganizationId as string;
    const { data: existing, error: fetchErr } = await supabase
      .from('attendance_rule_sets')
      .select('id, organization_id, branch_id')
      .eq('id', ruleSetId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (fetchErr) throw new AppError(fetchErr.message, 'ATTENDANCE_RULE_SET_QUERY_ERROR', 500);
    if (!existing) throw new NotFoundError('Attendance rule set not found');
    if (existing.branch_id) {
      this.assertBranchAccess(authContext, existing.branch_id);
    }

    const updates: TablesUpdate<'attendance_rule_sets'> = {};
    if (input.name !== undefined) updates.name = input.name;
    if (input.description !== undefined) updates.description = input.description;
    if (input.shiftType !== undefined) updates.shift_type = input.shiftType;
    if (input.priority !== undefined) updates.priority = input.priority;
    if (input.isDefault !== undefined) updates.is_default = input.isDefault;
    if (input.isActive !== undefined) updates.is_active = input.isActive;
    if (input.effectiveFrom !== undefined) updates.effective_from = input.effectiveFrom;
    if (input.effectiveTo !== undefined) updates.effective_to = input.effectiveTo;
    if (input.timezone !== undefined) updates.timezone = input.timezone;
    if (input.punchClassificationMode !== undefined) {
      updates.punch_classification_mode = input.punchClassificationMode;
    }
    if (input.dedupWindowSeconds !== undefined) updates.dedup_window_seconds = input.dedupWindowSeconds;
    if (input.delayedSyncThresholdSeconds !== undefined) {
      updates.delayed_sync_threshold_seconds = input.delayedSyncThresholdSeconds;
    }
    if (input.lateGraceMinutes !== undefined) updates.late_grace_minutes = input.lateGraceMinutes;
    if (input.earlyLeaveGraceMinutes !== undefined) {
      updates.early_leave_grace_minutes = input.earlyLeaveGraceMinutes;
    }
    if (input.graceDeductionMode !== undefined) updates.grace_deduction_mode = input.graceDeductionMode;
    if (input.roundingMode !== undefined) updates.rounding_mode = input.roundingMode;
    if (input.roundingIntervalMinutes !== undefined) {
      updates.rounding_interval_minutes = input.roundingIntervalMinutes;
    }
    if (input.roundPunches !== undefined) updates.round_punches = input.roundPunches;
    if (input.roundWorkMinutes !== undefined) updates.round_work_minutes = input.roundWorkMinutes;
    if (input.roundOvertimeMinutes !== undefined) {
      updates.round_overtime_minutes = input.roundOvertimeMinutes;
    }
    if (input.breakMode !== undefined) updates.break_mode = input.breakMode;
    if (input.autoDeductBreakMinutes !== undefined) {
      updates.auto_deduct_break_minutes = input.autoDeductBreakMinutes;
    }
    if (input.autoDeductAfterMinutes !== undefined) {
      updates.auto_deduct_after_minutes = input.autoDeductAfterMinutes;
    }
    if (input.halfDayThresholdMinutes !== undefined) {
      updates.half_day_threshold_minutes = input.halfDayThresholdMinutes;
    }
    if (input.minPresentMinutes !== undefined) updates.min_present_minutes = input.minPresentMinutes;
    if (input.overtimeEnabled !== undefined) updates.overtime_enabled = input.overtimeEnabled;
    if (input.overtimeThresholdMinutes !== undefined) {
      updates.overtime_threshold_minutes = input.overtimeThresholdMinutes;
    }
    if (input.overtimeGraceMinutes !== undefined) {
      updates.overtime_grace_minutes = input.overtimeGraceMinutes;
    }
    if (input.holidayWorkAsOvertime !== undefined) {
      updates.holiday_work_as_overtime = input.holidayWorkAsOvertime;
    }
    if (input.weeklyOffWorkAsOvertime !== undefined) {
      updates.weekly_off_work_as_overtime = input.weeklyOffWorkAsOvertime;
    }
    if (input.weeklyOffDays !== undefined) updates.weekly_off_days = input.weeklyOffDays;
    if (input.scheduleBlocks !== undefined) updates.schedule_blocks = input.scheduleBlocks as unknown as Json;
    if (input.rotationAnchorDate !== undefined) updates.rotation_anchor_date = input.rotationAnchorDate;
    if (input.rotationCycle !== undefined) updates.rotation_cycle = input.rotationCycle as unknown as Json;
    if (input.holidays !== undefined) updates.holidays = input.holidays as unknown as Json;

    const { data, error } = await supabase
      .from('attendance_rule_sets')
      .update(updates)
      .eq('id', ruleSetId)
      .eq('organization_id', orgId)
      .select('*')
      .single();

    if (error) {
      throw new AppError(error.message, 'ATTENDANCE_RULE_SET_UPDATE_ERROR', 400);
    }

    const mapped = mapDbRuleSetRow(data as DbRuleSetRow);
    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'attendance_rule_set.updated',
      entityType: 'attendance_rule_set',
      entityId: mapped.id,
      metadata: { updatedFields: Object.keys(updates) },
    });

    return mapped;
  }

  async deleteRuleSet(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    ruleSetId: string,
  ): Promise<void> {
    const orgId = authContext.activeOrganizationId as string;
    const { data: existing } = await supabase
      .from('attendance_rule_sets')
      .select('id, code, branch_id')
      .eq('id', ruleSetId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!existing) throw new NotFoundError('Attendance rule set not found');
    if (existing.branch_id) this.assertBranchAccess(authContext, existing.branch_id);

    const { error } = await supabase
      .from('attendance_rule_sets')
      .delete()
      .eq('id', ruleSetId)
      .eq('organization_id', orgId);

    if (error) {
      throw new AppError(error.message, 'ATTENDANCE_RULE_SET_DELETE_ERROR', 400);
    }

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'attendance_rule_set.deleted',
      entityType: 'attendance_rule_set',
      entityId: ruleSetId,
      metadata: { code: existing.code },
    });
  }

  async listDailySummaries(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    query: DailyAttendanceListQueryInput,
  ): Promise<{ items: AttendanceDailySummaryRecord[]; total: number; page: number; limit: number }> {
    const orgId = authContext.activeOrganizationId as string;
    const scope = this.resolveScopePredicates(authContext, query.branchId, query.employeeId);
    if (scope.emptyResult) {
      return { items: [], total: 0, page: query.page, limit: query.limit };
    }

    let matchingEmployeeIds: string[] | undefined;
    if (query.q && query.q.trim().length > 0 && this.hasFullAttendanceVisibility(authContext)) {
      const clean = query.q.replace(/[,()*%]/g, '').trim();
      if (clean) {
        const pattern = `%${clean}%`;
        const { data: matchedEmps } = await supabase
          .from('employees')
          .select('id')
          .eq('organization_id', orgId)
          .or(`employee_code.ilike.${pattern},first_name.ilike.${pattern},last_name.ilike.${pattern}`)
          .limit(200);
        matchingEmployeeIds = (matchedEmps ?? []).map((e) => e.id);
        if (matchingEmployeeIds.length === 0) {
          return { items: [], total: 0, page: query.page, limit: query.limit };
        }
      }
    }

    let dbQuery = supabase
      .from('attendance_daily_summaries')
      .select('*', { count: 'exact' })
      .eq('organization_id', orgId);

    if (scope.branchIdEq) dbQuery = dbQuery.eq('branch_id', scope.branchIdEq);
    if (scope.branchIdsIn) dbQuery = dbQuery.in('branch_id', scope.branchIdsIn);
    if (scope.employeeIdEq) dbQuery = dbQuery.eq('employee_id', scope.employeeIdEq);
    if (matchingEmployeeIds) dbQuery = dbQuery.in('employee_id', matchingEmployeeIds);
    if (query.startDate) dbQuery = dbQuery.gte('work_date', query.startDate);
    if (query.endDate) dbQuery = dbQuery.lte('work_date', query.endDate);
    if (query.status) dbQuery = dbQuery.eq('status', query.status);
    if (query.onlyWithExceptions) dbQuery = dbQuery.eq('has_open_exception', true);

    const from = (query.page - 1) * query.limit;
    const to = from + query.limit - 1;
    const { data, error, count } = await dbQuery
      .order('work_date', { ascending: false })
      .order('employee_id', { ascending: true })
      .range(from, to);

    if (error) {
      throw new AppError(error.message, 'ATTENDANCE_SUMMARY_QUERY_ERROR', 500);
    }

    const empIds = Array.from(new Set((data ?? []).map((r) => r.employee_id)));
    const empMap = new Map<string, { code: string; name: string }>();
    if (empIds.length > 0) {
      const { data: emps } = await supabase
        .from('employees')
        .select('id, employee_code, first_name, last_name')
        .in('id', empIds);
      for (const emp of emps ?? []) {
        empMap.set(emp.id, {
          code: emp.employee_code,
          name: `${emp.first_name} ${emp.last_name}`.trim(),
        });
      }
    }

    const items: AttendanceDailySummaryRecord[] = (data ?? []).map((row) => {
      const emp = empMap.get(row.employee_id);
      return {
        id: row.id,
        organizationId: row.organization_id,
        branchId: row.branch_id,
        employeeId: row.employee_id,
        employeeCode: emp?.code ?? null,
        employeeName: emp?.name ?? null,
        workDate: row.work_date,
        employeeTimezone: row.employee_timezone,
        ruleSetId: row.rule_set_id,
        calculationRunId: row.calculation_run_id,
        shiftType: row.shift_type as ShiftType | null,
        shiftLabel: row.shift_label,
        scheduledStartUtc: row.scheduled_start_utc ? new Date(row.scheduled_start_utc) : null,
        scheduledEndUtc: row.scheduled_end_utc ? new Date(row.scheduled_end_utc) : null,
        scheduledMinutes: row.scheduled_minutes,
        firstInUtc: row.first_in_utc ? new Date(row.first_in_utc) : null,
        firstInLocal: row.first_in_local,
        firstInOffset: row.first_in_offset,
        lastOutUtc: row.last_out_utc ? new Date(row.last_out_utc) : null,
        lastOutLocal: row.last_out_local,
        lastOutOffset: row.last_out_offset,
        grossWorkMinutes: row.gross_work_minutes,
        breakMinutes: row.break_minutes,
        netWorkMinutes: row.net_work_minutes,
        overtimeMinutes: row.overtime_minutes,
        lateMinutes: row.late_minutes,
        earlyLeaveMinutes: row.early_leave_minutes,
        punchCount: row.punch_count,
        duplicatePunchCount: row.duplicate_punch_count,
        status: row.status as DailyAttendanceStatus,
        isHoliday: row.is_holiday,
        holidayName: row.holiday_name,
        isWeeklyOff: row.is_weekly_off,
        hasOpenException: row.has_open_exception,
        hasAdjustments: row.has_adjustments,
        appliedAdjustmentIds: row.applied_adjustment_ids ?? [],
        calculationNotes: Array.isArray(row.calculation_notes)
          ? (row.calculation_notes as string[])
          : [],
        calculatedAt: new Date(row.calculated_at),
      };
    });

    return { items, total: count ?? items.length, page: query.page, limit: query.limit };
  }

  async getDailySummaryDetail(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    summaryId: string,
  ): Promise<{
    summary: AttendanceDailySummaryRecord;
    segments: AttendanceSegmentRecord[];
    exceptions: AttendanceExceptionRecord[];
    events: NormalizedAttendanceEvent[];
    adjustments: AttendanceAdjustmentRecord[];
  }> {
    const orgId = authContext.activeOrganizationId as string;
    const { data: row, error } = await supabase
      .from('attendance_daily_summaries')
      .select('*')
      .eq('id', summaryId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (error) throw new AppError(error.message, 'ATTENDANCE_SUMMARY_QUERY_ERROR', 500);
    if (!row) throw new NotFoundError('Attendance daily summary not found');

    if (!this.hasFullAttendanceVisibility(authContext)) {
      if (authContext.activeMembership?.employeeId !== row.employee_id) {
        throw new ForbiddenError('Access denied for this employee summary');
      }
    } else if (row.branch_id) {
      this.assertBranchAccess(authContext, row.branch_id);
    }

    const [empRes, segRes, excRes, adjRes, evRes] = await Promise.all([
      supabase
        .from('employees')
        .select('employee_code, first_name, last_name')
        .eq('id', row.employee_id)
        .maybeSingle(),
      supabase
        .from('attendance_segments')
        .select('*')
        .eq('daily_summary_id', row.id)
        .order('segment_index', { ascending: true }),
      supabase
        .from('attendance_exceptions')
        .select('*')
        .eq('daily_summary_id', row.id)
        .order('created_at', { ascending: true }),
      supabase
        .from('attendance_adjustments')
        .select('*')
        .eq('organization_id', orgId)
        .eq('employee_id', row.employee_id)
        .eq('work_date', row.work_date)
        .order('created_at', { ascending: false }),
      supabase
        .from('attendance_events')
        .select('*')
        .eq('organization_id', orgId)
        .eq('employee_id', row.employee_id)
        .gte('employee_local_date', row.work_date)
        .order('occurred_at_utc', { ascending: true })
        .limit(50),
    ]);

    const emp = empRes.data;
    const summary: AttendanceDailySummaryRecord = {
      id: row.id,
      organizationId: row.organization_id,
      branchId: row.branch_id,
      employeeId: row.employee_id,
      employeeCode: emp?.employee_code ?? null,
      employeeName: emp ? `${emp.first_name} ${emp.last_name}`.trim() : null,
      workDate: row.work_date,
      employeeTimezone: row.employee_timezone,
      ruleSetId: row.rule_set_id,
      calculationRunId: row.calculation_run_id,
      shiftType: row.shift_type as ShiftType | null,
      shiftLabel: row.shift_label,
      scheduledStartUtc: row.scheduled_start_utc ? new Date(row.scheduled_start_utc) : null,
      scheduledEndUtc: row.scheduled_end_utc ? new Date(row.scheduled_end_utc) : null,
      scheduledMinutes: row.scheduled_minutes,
      firstInUtc: row.first_in_utc ? new Date(row.first_in_utc) : null,
      firstInLocal: row.first_in_local,
      firstInOffset: row.first_in_offset,
      lastOutUtc: row.last_out_utc ? new Date(row.last_out_utc) : null,
      lastOutLocal: row.last_out_local,
      lastOutOffset: row.last_out_offset,
      grossWorkMinutes: row.gross_work_minutes,
      breakMinutes: row.break_minutes,
      netWorkMinutes: row.net_work_minutes,
      overtimeMinutes: row.overtime_minutes,
      lateMinutes: row.late_minutes,
      earlyLeaveMinutes: row.early_leave_minutes,
      punchCount: row.punch_count,
      duplicatePunchCount: row.duplicate_punch_count,
      status: row.status as DailyAttendanceStatus,
      isHoliday: row.is_holiday,
      holidayName: row.holiday_name,
      isWeeklyOff: row.is_weekly_off,
      hasOpenException: row.has_open_exception,
      hasAdjustments: row.has_adjustments,
      appliedAdjustmentIds: row.applied_adjustment_ids ?? [],
      calculationNotes: Array.isArray(row.calculation_notes)
        ? (row.calculation_notes as string[])
        : [],
      calculatedAt: new Date(row.calculated_at),
    };

    const segments: AttendanceSegmentRecord[] = (segRes.data ?? []).map((s) => ({
      id: s.id,
      organizationId: s.organization_id,
      branchId: s.branch_id,
      dailySummaryId: s.daily_summary_id,
      employeeId: s.employee_id,
      workDate: s.work_date,
      segmentIndex: s.segment_index,
      segmentType: s.segment_type as AttendanceSegmentType,
      shiftBlockLabel: s.shift_block_label,
      startEventId: s.start_event_id,
      endEventId: s.end_event_id,
      startTimeUtc: s.start_time_utc ? new Date(s.start_time_utc) : null,
      endTimeUtc: s.end_time_utc ? new Date(s.end_time_utc) : null,
      startLocalTimestamp: s.start_local_timestamp,
      endLocalTimestamp: s.end_local_timestamp,
      durationMinutes: s.duration_minutes,
      isPaid: s.is_paid,
      isAutoDeducted: s.is_auto_deducted,
      isIncomplete: s.is_incomplete,
    }));

    const exceptions: AttendanceExceptionRecord[] = (excRes.data ?? []).map((ex) => ({
      id: ex.id,
      organizationId: ex.organization_id,
      branchId: ex.branch_id,
      dailySummaryId: ex.daily_summary_id,
      employeeId: ex.employee_id,
      employeeCode: emp?.employee_code ?? null,
      employeeName: emp ? `${emp.first_name} ${emp.last_name}`.trim() : null,
      eventId: ex.event_id,
      workDate: ex.work_date,
      exceptionType: ex.exception_type as AttendanceExceptionType,
      severity: ex.severity as AttendanceExceptionSeverity,
      status: ex.status as AttendanceExceptionStatus,
      minutesImpact: ex.minutes_impact,
      description: ex.description,
      resolvedByAdjustmentId: ex.resolved_by_adjustment_id,
      createdAt: new Date(ex.created_at),
    }));

    const events: NormalizedAttendanceEvent[] = (evRes.data ?? []).map((ev) => ({
      id: ev.id,
      organizationId: ev.organization_id,
      branchId: ev.branch_id,
      employeeId: ev.employee_id,
      deviceId: ev.device_id,
      rawTransactionId: ev.raw_transaction_id,
      eventSource: ev.event_source as NormalizedAttendanceEvent['eventSource'],
      verificationMode: ev.verification_mode,
      occurredAtUtc: new Date(ev.occurred_at_utc),
      serverReceivedAtUtc: new Date(ev.server_received_at_utc),
      deviceLocalTimestamp: ev.device_local_timestamp,
      deviceTimezone: ev.device_timezone,
      deviceTimezoneOffset: ev.device_timezone_offset,
      employeeTimezone: ev.employee_timezone,
      employeeLocalDate: ev.employee_local_date,
      workDate: ev.work_date,
      deviceDirection: ev.device_direction,
      classifiedDirection: ev.classified_direction as ClassifiedPunchDirection,
      classificationReason: ev.classification_reason,
      isDuplicate: ev.is_duplicate,
      duplicateOfEventId: ev.duplicate_of_event_id,
      syncDelaySeconds: ev.sync_delay_seconds,
      deviceTransactionId: ev.device_transaction_id,
      payloadHash: ev.payload_hash,
      createdAt: new Date(ev.created_at),
    }));

    const adjustments: AttendanceAdjustmentRecord[] = (adjRes.data ?? []).map((a) => ({
      id: a.id,
      organizationId: a.organization_id,
      branchId: a.branch_id,
      employeeId: a.employee_id,
      dailySummaryId: a.daily_summary_id,
      targetEventId: a.target_event_id,
      targetExceptionId: a.target_exception_id,
      workDate: a.work_date,
      adjustmentType: a.adjustment_type as AttendanceAdjustmentType,
      status: a.status as AttendanceAdjustmentStatus,
      reason: a.reason,
      originalSnapshot:
        a.original_snapshot &&
        typeof a.original_snapshot === 'object' &&
        !Array.isArray(a.original_snapshot)
          ? (a.original_snapshot as Record<string, unknown>)
          : {},
      adjustmentPayload:
        a.adjustment_payload &&
        typeof a.adjustment_payload === 'object' &&
        !Array.isArray(a.adjustment_payload)
          ? (a.adjustment_payload as Record<string, unknown>)
          : {},
      requestedBy: a.requested_by,
      approvedBy: a.approved_by,
      approvedAt: a.approved_at ? new Date(a.approved_at) : null,
      rejectedBy: a.rejected_by,
      rejectedAt: a.rejected_at ? new Date(a.rejected_at) : null,
      rejectionReason: a.rejection_reason,
      revertedBy: a.reverted_by,
      revertedAt: a.reverted_at ? new Date(a.reverted_at) : null,
      revertReason: a.revert_reason,
      createdAt: new Date(a.created_at),
      updatedAt: new Date(a.updated_at),
    }));

    return { summary, segments, exceptions, events, adjustments };
  }

  async listEvents(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    query: AttendanceEventsQuery,
  ): Promise<{ items: NormalizedAttendanceEvent[]; total: number; page: number; limit: number }> {
    const orgId = authContext.activeOrganizationId as string;
    const scope = this.resolveScopePredicates(authContext, query.branchId, query.employeeId);
    if (scope.emptyResult) return { items: [], total: 0, page: query.page, limit: query.limit };

    let dbQuery = supabase
      .from('attendance_events')
      .select('*', { count: 'exact' })
      .eq('organization_id', orgId);

    if (scope.branchIdEq) dbQuery = dbQuery.eq('branch_id', scope.branchIdEq);
    if (scope.branchIdsIn) dbQuery = dbQuery.in('branch_id', scope.branchIdsIn);
    if (scope.employeeIdEq) dbQuery = dbQuery.eq('employee_id', scope.employeeIdEq);
    if (query.startDate) dbQuery = dbQuery.gte('employee_local_date', query.startDate);
    if (query.endDate) dbQuery = dbQuery.lte('employee_local_date', query.endDate);

    const from = (query.page - 1) * query.limit;
    const to = from + query.limit - 1;
    const { data, error, count } = await dbQuery
      .order('occurred_at_utc', { ascending: false })
      .range(from, to);

    if (error) throw new AppError(error.message, 'ATTENDANCE_EVENTS_QUERY_ERROR', 500);

    const items: NormalizedAttendanceEvent[] = (data ?? []).map((ev) => ({
      id: ev.id,
      organizationId: ev.organization_id,
      branchId: ev.branch_id,
      employeeId: ev.employee_id,
      deviceId: ev.device_id,
      rawTransactionId: ev.raw_transaction_id,
      eventSource: ev.event_source as NormalizedAttendanceEvent['eventSource'],
      verificationMode: ev.verification_mode,
      occurredAtUtc: new Date(ev.occurred_at_utc),
      serverReceivedAtUtc: new Date(ev.server_received_at_utc),
      deviceLocalTimestamp: ev.device_local_timestamp,
      deviceTimezone: ev.device_timezone,
      deviceTimezoneOffset: ev.device_timezone_offset,
      employeeTimezone: ev.employee_timezone,
      employeeLocalDate: ev.employee_local_date,
      workDate: ev.work_date,
      deviceDirection: ev.device_direction,
      classifiedDirection: ev.classified_direction as ClassifiedPunchDirection,
      classificationReason: ev.classification_reason,
      isDuplicate: ev.is_duplicate,
      duplicateOfEventId: ev.duplicate_of_event_id,
      syncDelaySeconds: ev.sync_delay_seconds,
      deviceTransactionId: ev.device_transaction_id,
      payloadHash: ev.payload_hash,
      createdAt: new Date(ev.created_at),
    }));

    return { items, total: count ?? items.length, page: query.page, limit: query.limit };
  }

  async listExceptions(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    query: AttendanceExceptionsQueryInput,
  ): Promise<{ items: AttendanceExceptionRecord[]; total: number; page: number; limit: number }> {
    const orgId = authContext.activeOrganizationId as string;
    const scope = this.resolveScopePredicates(authContext, query.branchId, query.employeeId);
    if (scope.emptyResult) return { items: [], total: 0, page: query.page, limit: query.limit };

    let dbQuery = supabase
      .from('attendance_exceptions')
      .select('*', { count: 'exact' })
      .eq('organization_id', orgId);

    if (scope.branchIdEq) dbQuery = dbQuery.eq('branch_id', scope.branchIdEq);
    if (scope.branchIdsIn) dbQuery = dbQuery.in('branch_id', scope.branchIdsIn);
    if (scope.employeeIdEq) dbQuery = dbQuery.eq('employee_id', scope.employeeIdEq);
    if (query.status) dbQuery = dbQuery.eq('status', query.status);
    if (query.severity) dbQuery = dbQuery.eq('severity', query.severity);
    if (query.exceptionType) dbQuery = dbQuery.eq('exception_type', query.exceptionType);
    if (query.startDate) dbQuery = dbQuery.gte('work_date', query.startDate);
    if (query.endDate) dbQuery = dbQuery.lte('work_date', query.endDate);

    const from = (query.page - 1) * query.limit;
    const to = from + query.limit - 1;
    const { data, error, count } = await dbQuery
      .order('work_date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) throw new AppError(error.message, 'ATTENDANCE_EXCEPTIONS_QUERY_ERROR', 500);

    const empIds = Array.from(
      new Set((data ?? []).map((r) => r.employee_id).filter((id): id is string => Boolean(id))),
    );
    const empMap = new Map<string, { code: string; name: string }>();
    if (empIds.length > 0) {
      const { data: emps } = await supabase
        .from('employees')
        .select('id, employee_code, first_name, last_name')
        .in('id', empIds);
      for (const emp of emps ?? []) {
        empMap.set(emp.id, {
          code: emp.employee_code,
          name: `${emp.first_name} ${emp.last_name}`.trim(),
        });
      }
    }

    const items: AttendanceExceptionRecord[] = (data ?? []).map((ex) => {
      const emp = ex.employee_id ? empMap.get(ex.employee_id) : undefined;
      return {
        id: ex.id,
        organizationId: ex.organization_id,
        branchId: ex.branch_id,
        dailySummaryId: ex.daily_summary_id,
        employeeId: ex.employee_id,
        employeeCode: emp?.code ?? null,
        employeeName: emp?.name ?? null,
        eventId: ex.event_id,
        workDate: ex.work_date,
        exceptionType: ex.exception_type as AttendanceExceptionType,
        severity: ex.severity as AttendanceExceptionSeverity,
        status: ex.status as AttendanceExceptionStatus,
        minutesImpact: ex.minutes_impact,
        description: ex.description,
        resolvedByAdjustmentId: ex.resolved_by_adjustment_id,
        createdAt: new Date(ex.created_at),
      };
    });

    return { items, total: count ?? items.length, page: query.page, limit: query.limit };
  }

  async listCalculationRuns(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    query: PaginationInput,
  ): Promise<{ items: AttendanceCalculationRunRecord[]; total: number; page: number; limit: number }> {
    const orgId = authContext.activeOrganizationId as string;
    const from = (query.page - 1) * query.limit;
    const to = from + query.limit - 1;

    const { data, error, count } = await supabase
      .from('attendance_calculation_runs')
      .select('*', { count: 'exact' })
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) throw new AppError(error.message, 'ATTENDANCE_RUNS_QUERY_ERROR', 500);

    const items: AttendanceCalculationRunRecord[] = (data ?? []).map((r) => ({
      id: r.id,
      organizationId: r.organization_id,
      branchId: r.branch_id,
      triggeredBy: r.triggered_by,
      triggerType: r.trigger_type as AttendanceCalculationRunRecord['triggerType'],
      periodStart: r.period_start,
      periodEnd: r.period_end,
      employeeIds: r.employee_ids ?? [],
      engineVersion: r.engine_version,
      ruleSnapshotHash: r.rule_snapshot_hash,
      inputDigest: r.input_digest,
      outputDigest: r.output_digest,
      status: r.status as AttendanceCalculationRunRecord['status'],
      eventsProcessed: r.events_processed,
      summariesWritten: r.summaries_written,
      exceptionsRaised: r.exceptions_raised,
      startedAt: new Date(r.started_at),
      completedAt: r.completed_at ? new Date(r.completed_at) : null,
      errorMessage: r.error_message,
    }));

    return { items, total: count ?? items.length, page: query.page, limit: query.limit };
  }

  async listAdjustments(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    query: AttendanceAdjustmentsQuery,
  ): Promise<{ items: AttendanceAdjustmentRecord[]; total: number; page: number; limit: number }> {
    const orgId = authContext.activeOrganizationId as string;
    const scope = this.resolveScopePredicates(authContext, query.branchId, query.employeeId);
    if (scope.emptyResult) return { items: [], total: 0, page: query.page, limit: query.limit };

    let dbQuery = supabase
      .from('attendance_adjustments')
      .select('*', { count: 'exact' })
      .eq('organization_id', orgId);

    if (scope.branchIdEq) dbQuery = dbQuery.eq('branch_id', scope.branchIdEq);
    if (scope.branchIdsIn) dbQuery = dbQuery.in('branch_id', scope.branchIdsIn);
    if (scope.employeeIdEq) dbQuery = dbQuery.eq('employee_id', scope.employeeIdEq);
    if (query.status) dbQuery = dbQuery.eq('status', query.status);
    if (query.workDate) dbQuery = dbQuery.eq('work_date', query.workDate);

    const from = (query.page - 1) * query.limit;
    const to = from + query.limit - 1;
    const { data, error, count } = await dbQuery
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) throw new AppError(error.message, 'ATTENDANCE_ADJUSTMENTS_QUERY_ERROR', 500);

    const items: AttendanceAdjustmentRecord[] = (data ?? []).map((a) => ({
      id: a.id,
      organizationId: a.organization_id,
      branchId: a.branch_id,
      employeeId: a.employee_id,
      dailySummaryId: a.daily_summary_id,
      targetEventId: a.target_event_id,
      targetExceptionId: a.target_exception_id,
      workDate: a.work_date,
      adjustmentType: a.adjustment_type as AttendanceAdjustmentType,
      status: a.status as AttendanceAdjustmentStatus,
      reason: a.reason,
      originalSnapshot:
        a.original_snapshot &&
        typeof a.original_snapshot === 'object' &&
        !Array.isArray(a.original_snapshot)
          ? (a.original_snapshot as Record<string, unknown>)
          : {},
      adjustmentPayload:
        a.adjustment_payload &&
        typeof a.adjustment_payload === 'object' &&
        !Array.isArray(a.adjustment_payload)
          ? (a.adjustment_payload as Record<string, unknown>)
          : {},
      requestedBy: a.requested_by,
      approvedBy: a.approved_by,
      approvedAt: a.approved_at ? new Date(a.approved_at) : null,
      rejectedBy: a.rejected_by,
      rejectedAt: a.rejected_at ? new Date(a.rejected_at) : null,
      rejectionReason: a.rejection_reason,
      revertedBy: a.reverted_by,
      revertedAt: a.reverted_at ? new Date(a.reverted_at) : null,
      revertReason: a.revert_reason,
      createdAt: new Date(a.created_at),
      updatedAt: new Date(a.updated_at),
    }));

    return { items, total: count ?? items.length, page: query.page, limit: query.limit };
  }

  async createAdjustment(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateAttendanceAdjustmentInput,
  ): Promise<AttendanceAdjustmentRecord> {
    const orgId = authContext.activeOrganizationId as string;
    const canApprove = authContext.permissions.includes('attendance.approve');

    if (!canApprove) {
      if (authContext.activeMembership?.employeeId !== input.employeeId) {
        throw new ForbiddenError('Employees may only submit attendance corrections for themselves');
      }
      if (input.autoApprove) {
        throw new ForbiddenError('Insufficient permission to auto-approve attendance adjustments');
      }
    }

    const { data: employee, error: empErr } = await supabase
      .from('employees')
      .select('id, organization_id, branch_id')
      .eq('id', input.employeeId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (empErr) throw new AppError(empErr.message, 'EMPLOYEE_LOOKUP_ERROR', 500);
    if (!employee) throw new OrganizationIsolationError();
    if (canApprove && employee.branch_id) {
      this.assertBranchAccess(authContext, employee.branch_id);
    }

    const originalSnapshot: Record<string, unknown> = { workDate: input.workDate };
    if (input.targetEventId) {
      const { data: ev } = await supabase
        .from('attendance_events')
        .select('id, occurred_at_utc, device_direction, classified_direction')
        .eq('id', input.targetEventId)
        .eq('organization_id', orgId)
        .maybeSingle();
      if (!ev) throw new NotFoundError('Target attendance event not found');
      originalSnapshot.event = ev;
    }

    const shouldApprove = canApprove && input.autoApprove === true;
    const nowIso = new Date().toISOString();

    const { data, error } = await supabase
      .from('attendance_adjustments')
      .insert({
        organization_id: orgId,
        branch_id: employee.branch_id,
        employee_id: employee.id,
        daily_summary_id: input.dailySummaryId ?? null,
        target_event_id: input.targetEventId ?? null,
        target_exception_id: input.targetExceptionId ?? null,
        work_date: input.workDate,
        adjustment_type: input.adjustmentType,
        status: shouldApprove ? 'approved' : 'pending',
        reason: input.reason,
        original_snapshot: originalSnapshot as Json,
        adjustment_payload: input.adjustmentPayload as Json,
        requested_by: authContext.user.id,
        approved_by: shouldApprove ? authContext.user.id : null,
        approved_at: shouldApprove ? nowIso : null,
      })
      .select('*')
      .single();

    if (error) throw new AppError(error.message, 'ATTENDANCE_ADJUSTMENT_CREATE_ERROR', 400);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: shouldApprove ? 'attendance_adjustment.approved' : 'attendance_adjustment.requested',
      entityType: 'attendance_adjustment',
      entityId: data.id,
      metadata: {
        employeeId: input.employeeId,
        workDate: input.workDate,
        adjustmentType: input.adjustmentType,
      },
    });

    if (shouldApprove && this.supabaseService.hasAdminClient()) {
      await this.runEngineRecalculation(orgId, {
        startDate: input.workDate,
        endDate: input.workDate,
        employeeIds: [input.employeeId],
        triggerType: 'adjustment_recalc',
        triggeredBy: authContext.user.id,
      });
    }

    return {
      id: data.id,
      organizationId: data.organization_id,
      branchId: data.branch_id,
      employeeId: data.employee_id,
      dailySummaryId: data.daily_summary_id,
      targetEventId: data.target_event_id,
      targetExceptionId: data.target_exception_id,
      workDate: data.work_date,
      adjustmentType: data.adjustment_type as AttendanceAdjustmentType,
      status: data.status as AttendanceAdjustmentStatus,
      reason: data.reason,
      originalSnapshot,
      adjustmentPayload: input.adjustmentPayload,
      requestedBy: data.requested_by,
      approvedBy: data.approved_by,
      approvedAt: data.approved_at ? new Date(data.approved_at) : null,
      rejectedBy: data.rejected_by,
      rejectedAt: data.rejected_at ? new Date(data.rejected_at) : null,
      rejectionReason: data.rejection_reason,
      revertedBy: data.reverted_by,
      revertedAt: data.reverted_at ? new Date(data.reverted_at) : null,
      revertReason: data.revert_reason,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    };
  }

  async reviewAdjustment(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    adjustmentId: string,
    input: ReviewAttendanceAdjustmentInput,
  ): Promise<AttendanceAdjustmentRecord> {
    const orgId = authContext.activeOrganizationId as string;
    const { data: existing, error: fetchErr } = await supabase
      .from('attendance_adjustments')
      .select('*')
      .eq('id', adjustmentId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (fetchErr) throw new AppError(fetchErr.message, 'ATTENDANCE_ADJUSTMENT_QUERY_ERROR', 500);
    if (!existing) throw new NotFoundError('Attendance adjustment not found');
    if (existing.branch_id) this.assertBranchAccess(authContext, existing.branch_id);

    const nowIso = new Date().toISOString();
    const updates: TablesUpdate<'attendance_adjustments'> = {};

    if (input.action === 'approve') {
      if (existing.status !== 'pending') {
        throw new ValidationError('Only pending adjustments can be approved');
      }
      updates.status = 'approved';
      updates.approved_by = authContext.user.id;
      updates.approved_at = nowIso;
    } else if (input.action === 'reject') {
      if (existing.status !== 'pending') {
        throw new ValidationError('Only pending adjustments can be rejected');
      }
      updates.status = 'rejected';
      updates.rejected_by = authContext.user.id;
      updates.rejected_at = nowIso;
      updates.rejection_reason = input.note ?? null;
    } else if (input.action === 'revert') {
      if (existing.status !== 'approved') {
        throw new ValidationError('Only approved adjustments can be reverted');
      }
      updates.status = 'reverted';
      updates.reverted_by = authContext.user.id;
      updates.reverted_at = nowIso;
      updates.revert_reason = input.note ?? null;
    }

    const { data, error } = await supabase
      .from('attendance_adjustments')
      .update(updates)
      .eq('id', adjustmentId)
      .eq('organization_id', orgId)
      .select('*')
      .single();

    if (error) throw new AppError(error.message, 'ATTENDANCE_ADJUSTMENT_UPDATE_ERROR', 400);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: `attendance_adjustment.${input.action}`,
      entityType: 'attendance_adjustment',
      entityId: adjustmentId,
      metadata: { employeeId: existing.employee_id, workDate: existing.work_date, note: input.note },
    });

    if ((input.action === 'approve' || input.action === 'revert') && this.supabaseService.hasAdminClient()) {
      await this.runEngineRecalculation(orgId, {
        startDate: existing.work_date,
        endDate: existing.work_date,
        employeeIds: [existing.employee_id],
        triggerType: 'adjustment_recalc',
        triggeredBy: authContext.user.id,
      });
    }

    return {
      id: data.id,
      organizationId: data.organization_id,
      branchId: data.branch_id,
      employeeId: data.employee_id,
      dailySummaryId: data.daily_summary_id,
      targetEventId: data.target_event_id,
      targetExceptionId: data.target_exception_id,
      workDate: data.work_date,
      adjustmentType: data.adjustment_type as AttendanceAdjustmentType,
      status: data.status as AttendanceAdjustmentStatus,
      reason: data.reason,
      originalSnapshot:
        data.original_snapshot &&
        typeof data.original_snapshot === 'object' &&
        !Array.isArray(data.original_snapshot)
          ? (data.original_snapshot as Record<string, unknown>)
          : {},
      adjustmentPayload:
        data.adjustment_payload &&
        typeof data.adjustment_payload === 'object' &&
        !Array.isArray(data.adjustment_payload)
          ? (data.adjustment_payload as Record<string, unknown>)
          : {},
      requestedBy: data.requested_by,
      approvedBy: data.approved_by,
      approvedAt: data.approved_at ? new Date(data.approved_at) : null,
      rejectedBy: data.rejected_by,
      rejectedAt: data.rejected_at ? new Date(data.rejected_at) : null,
      rejectionReason: data.rejection_reason,
      revertedBy: data.reverted_by,
      revertedAt: data.reverted_at ? new Date(data.reverted_at) : null,
      revertReason: data.revert_reason,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    };
  }

  async recalculatePeriod(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: RecalculateAttendanceInput,
  ): Promise<ExecutedRecalculationResult> {
    const orgId = authContext.activeOrganizationId as string;
    if (input.branchId) {
      this.assertBranchAccess(authContext, input.branchId);
    }

    if (!this.supabaseService.hasAdminClient()) {
      throw new AppError(
        'Server calculation store is unavailable (SUPABASE_SERVICE_ROLE_KEY missing)',
        'WORKER_STORE_UNAVAILABLE',
        503,
      );
    }

    const result = await this.runEngineRecalculation(orgId, {
      startDate: input.startDate,
      endDate: input.endDate,
      branchId: input.branchId,
      employeeIds: input.employeeIds,
      triggerType: 'manual_recalculate',
      triggeredBy: authContext.user.id,
    });

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'attendance.recalculated',
      entityType: 'attendance_calculation_run',
      entityId: result.runId,
      metadata: {
        startDate: input.startDate,
        endDate: input.endDate,
        summariesWritten: result.summariesWritten,
        exceptionsRaised: result.exceptionsRaised,
        outputDigest: result.outputDigest,
      },
    });

    return result;
  }

  private async runEngineRecalculation(
    organizationId: string,
    params: {
      startDate: string;
      endDate: string;
      branchId?: string;
      employeeIds?: string[];
      triggerType: 'manual_recalculate' | 'adjustment_recalc' | 'api_on_demand';
      triggeredBy: string;
    },
  ): Promise<ExecutedRecalculationResult> {
    const adminClient = this.supabaseService.getAdminClient();
    const store = new SupabaseAttendanceStore(adminClient);
    await store.ingestPendingRawForOrganization(organizationId, 500);
    return store.executeRecalculation({
      organizationId,
      periodStart: params.startDate,
      periodEnd: params.endDate,
      branchId: params.branchId,
      employeeIds: params.employeeIds,
      triggerType: params.triggerType,
      triggeredBy: params.triggeredBy,
    });
  }
}
