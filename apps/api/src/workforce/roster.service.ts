import { Injectable } from '@nestjs/common';
import type { Json, TypedSupabaseClient } from '@timeos/database';
import {
  AppError,
  DuplicateError,
  ForbiddenError,
  NotFoundError,
  OrganizationIsolationError,
  ShiftType,
  ValidationError,
  type AuthContext,
  type RosterConflictRecord,
  type RosterEntryRecord,
  type RosterEntryStatus,
  type RosterHistoryRecord,
  type ScheduleBlockDefinition,
  type ShiftPatternEntry,
  type ShiftPatternRecord,
  type ShiftSwapRequestRecord,
  type ShiftSwapStatus,
  type ShiftTemplateRecord,
} from '@timeos/shared';
import type {
  BulkAssignRosterInput,
  CreateShiftPatternInput,
  CreateShiftSwapInput,
  CreateShiftTemplateInput,
  ReviewShiftSwapInput,
  RosterQueryInput,
} from '@timeos/validation';
import { AuditService } from '../audit/audit.service';
import { SupabaseService } from '../supabase/supabase.service';
import {
  assertBranchAccess,
  diffIsoDays,
  enumerateDateRange,
  hasFullHrVisibility,
  hasHrAdminPermission,
} from './workforce-scope.helper';

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/**
 * Computes pure staffing & rest-gap conflicts across roster entries + approved leave dates.
 */
export function detectRosterConflicts(params: {
  entries: RosterEntryRecord[];
  approvedLeaves: Array<{ employeeId: string; startDate: string; endDate: string }>;
  templatesById: Map<string, ShiftTemplateRecord>;
}): RosterConflictRecord[] {
  const conflicts: RosterConflictRecord[] = [];
  const entriesByEmp = new Map<string, RosterEntryRecord[]>();
  const staffingCountByBranchDateShift = new Map<
    string,
    { count: number; minRequired: number; date: string; branchId: string | null; shiftName: string }
  >();

  for (const entry of params.entries) {
    const empList = entriesByEmp.get(entry.employeeId) ?? [];
    empList.push(entry);
    entriesByEmp.set(entry.employeeId, empList);

    if (!entry.isOffDay && entry.shiftTemplateId && entry.status !== 'cancelled') {
      const tpl = params.templatesById.get(entry.shiftTemplateId);
      if (tpl && tpl.minStaffCount > 0) {
        const key = `${entry.rosterDate}:${entry.branchId ?? 'org'}:${tpl.id}`;
        const cur = staffingCountByBranchDateShift.get(key) ?? {
          count: 0,
          minRequired: tpl.minStaffCount,
          date: entry.rosterDate,
          branchId: entry.branchId,
          shiftName: tpl.name,
        };
        cur.count += 1;
        staffingCountByBranchDateShift.set(key, cur);
      }
    }

    if (!entry.isOffDay && entry.status !== 'cancelled') {
      const onLeave = params.approvedLeaves.some(
        (lv) =>
          lv.employeeId === entry.employeeId &&
          entry.rosterDate >= lv.startDate &&
          entry.rosterDate <= lv.endDate,
      );
      if (onLeave) {
        conflicts.push({
          type: 'leave_conflict',
          severity: 'critical',
          rosterDate: entry.rosterDate,
          employeeId: entry.employeeId,
          branchId: entry.branchId,
          description: `${entry.employeeName ?? entry.employeeId} is scheduled (${entry.shiftName}) on an approved leave date`,
        });
      }
    }
  }

  for (const [, list] of entriesByEmp.entries()) {
    list.sort((a, b) => a.rosterDate.localeCompare(b.rosterDate));
    for (let i = 1; i < list.length; i += 1) {
      const prev = list[i - 1]!;
      const cur = list[i]!;
      if (
        prev.isOffDay ||
        cur.isOffDay ||
        prev.status === 'cancelled' ||
        cur.status === 'cancelled' ||
        !prev.startTime ||
        !prev.endTime ||
        !cur.startTime
      ) {
        continue;
      }

      if (diffIsoDays(prev.rosterDate, cur.rosterDate) !== 1) continue;

      const prevEndMins = prev.isOvernight
        ? timeToMinutes(prev.endTime) + 1440
        : timeToMinutes(prev.endTime);
      const curStartMins = timeToMinutes(cur.startTime) + 1440;
      const restHours = (curStartMins - prevEndMins) / 60;
      const requiredHours =
        (cur.shiftTemplateId
          ? params.templatesById.get(cur.shiftTemplateId)?.minRestHoursBefore
          : undefined) ?? 8;

      if (restHours < requiredHours) {
        conflicts.push({
          type: 'insufficient_rest',
          severity: 'warning',
          rosterDate: cur.rosterDate,
          employeeId: cur.employeeId,
          branchId: cur.branchId,
          description: `Only ${restHours.toFixed(1)}h rest gap after prior day shift (minimum ${requiredHours}h required)`,
        });
      }
    }
  }

  for (const [, group] of staffingCountByBranchDateShift.entries()) {
    if (group.count < group.minRequired) {
      conflicts.push({
        type: 'understaffed',
        severity: 'warning',
        rosterDate: group.date,
        employeeId: null,
        branchId: group.branchId,
        description: `${group.shiftName} on ${group.date} has ${group.count} assigned (minimum staffing requires ${group.minRequired})`,
      });
    }
  }

  return conflicts;
}

@Injectable()
export class RosterService {
  constructor(
    private readonly auditService: AuditService,
    private readonly supabaseService: SupabaseService,
  ) {}

  private mapTemplateRow(row: {
    id: string;
    organization_id: string;
    branch_id: string | null;
    rule_set_id: string | null;
    name: string;
    code: string;
    shift_type: string;
    color_hex: string;
    start_time: string;
    end_time: string;
    is_overnight: boolean;
    break_minutes: number;
    paid_break: boolean;
    grace_late_minutes: number;
    grace_early_minutes: number;
    schedule_blocks: unknown;
    min_staff_count: number;
    min_rest_hours_before: number | string;
    is_active: boolean;
    created_at: string;
    updated_at: string;
  }): ShiftTemplateRecord {
    return {
      id: row.id,
      organizationId: row.organization_id,
      branchId: row.branch_id,
      ruleSetId: row.rule_set_id,
      name: row.name,
      code: row.code,
      shiftType: row.shift_type as ShiftType,
      colorHex: row.color_hex,
      startTime: row.start_time,
      endTime: row.end_time,
      isOvernight: row.is_overnight,
      breakMinutes: row.break_minutes,
      paidBreak: row.paid_break,
      graceLateMinutes: row.grace_late_minutes,
      graceEarlyMinutes: row.grace_early_minutes,
      scheduleBlocks: Array.isArray(row.schedule_blocks)
        ? (row.schedule_blocks as ScheduleBlockDefinition[])
        : [],
      minStaffCount: row.min_staff_count,
      minRestHoursBefore: Number(row.min_rest_hours_before),
      isActive: row.is_active,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  private mapPatternRow(row: {
    id: string;
    organization_id: string;
    branch_id: string | null;
    name: string;
    code: string;
    description: string | null;
    anchor_date: string;
    cycle_days: number;
    pattern_entries: unknown;
    is_active: boolean;
    created_at: string;
    updated_at: string;
  }): ShiftPatternRecord {
    return {
      id: row.id,
      organizationId: row.organization_id,
      branchId: row.branch_id,
      name: row.name,
      code: row.code,
      description: row.description,
      anchorDate: row.anchor_date,
      cycleDays: row.cycle_days,
      patternEntries: Array.isArray(row.pattern_entries)
        ? (row.pattern_entries as ShiftPatternEntry[])
        : [],
      isActive: row.is_active,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  async listShiftTemplates(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<ShiftTemplateRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('shift_templates')
      .select('*')
      .eq('organization_id', orgId)
      .order('name', { ascending: true });

    if (error) throw new AppError(error.message, 'SHIFT_TEMPLATE_QUERY_ERROR', 500);
    return (data ?? []).map((r) => this.mapTemplateRow(r));
  }

  async createShiftTemplate(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateShiftTemplateInput,
  ): Promise<ShiftTemplateRecord> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to manage shift templates');
    }
    const orgId = authContext.activeOrganizationId as string;
    if (input.branchId) {
      assertBranchAccess(authContext, input.branchId);
      const { data: branch } = await supabase
        .from('branches')
        .select('id')
        .eq('id', input.branchId)
        .eq('organization_id', orgId)
        .maybeSingle();
      if (!branch) throw new OrganizationIsolationError();
    }

    const { data, error } = await supabase
      .from('shift_templates')
      .insert({
        organization_id: orgId,
        branch_id: input.branchId ?? null,
        rule_set_id: input.ruleSetId ?? null,
        name: input.name,
        code: input.code,
        shift_type: input.shiftType,
        color_hex: input.colorHex,
        start_time: input.startTime,
        end_time: input.endTime,
        is_overnight: input.isOvernight,
        break_minutes: input.breakMinutes,
        paid_break: input.paidBreak,
        grace_late_minutes: input.graceLateMinutes,
        grace_early_minutes: input.graceEarlyMinutes,
        schedule_blocks: input.scheduleBlocks as unknown as Json,
        min_staff_count: input.minStaffCount,
        min_rest_hours_before: input.minRestHoursBefore,
        created_by: authContext.user.id,
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') throw new DuplicateError('ShiftTemplate', 'code');
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'shift_template.created',
      entityType: 'shift_template',
      entityId: data.id,
      metadata: { code: data.code, shiftType: data.shift_type },
    });

    return this.mapTemplateRow(data);
  }

  async deleteShiftTemplate(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    templateId: string,
  ): Promise<void> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to delete shift templates');
    }
    const orgId = authContext.activeOrganizationId as string;
    const { data: existing } = await supabase
      .from('shift_templates')
      .select('id, branch_id, code')
      .eq('id', templateId)
      .eq('organization_id', orgId)
      .maybeSingle();
    if (!existing) throw new NotFoundError('ShiftTemplate', templateId);
    if (existing.branch_id) assertBranchAccess(authContext, existing.branch_id);

    const { error } = await supabase
      .from('shift_templates')
      .delete()
      .eq('id', templateId)
      .eq('organization_id', orgId);
    if (error) throw new AppError(error.message, 'SHIFT_TEMPLATE_DELETE_ERROR', 400);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'shift_template.deleted',
      entityType: 'shift_template',
      entityId: templateId,
      metadata: { code: existing.code },
    });
  }

  async listShiftPatterns(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<ShiftPatternRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('shift_patterns')
      .select('*')
      .eq('organization_id', orgId)
      .order('name', { ascending: true });
    if (error) throw new AppError(error.message, 'SHIFT_PATTERN_QUERY_ERROR', 500);
    return (data ?? []).map((r) => this.mapPatternRow(r));
  }

  async createShiftPattern(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateShiftPatternInput,
  ): Promise<ShiftPatternRecord> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to create shift patterns');
    }
    const orgId = authContext.activeOrganizationId as string;
    if (input.branchId) assertBranchAccess(authContext, input.branchId);

    const { data, error } = await supabase
      .from('shift_patterns')
      .insert({
        organization_id: orgId,
        branch_id: input.branchId ?? null,
        name: input.name,
        code: input.code,
        description: input.description ?? null,
        anchor_date: input.anchorDate,
        cycle_days: input.cycleDays,
        pattern_entries: input.patternEntries as unknown as Json,
        created_by: authContext.user.id,
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') throw new DuplicateError('ShiftPattern', 'code');
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'shift_pattern.created',
      entityType: 'shift_pattern',
      entityId: data.id,
      metadata: { code: data.code, cycleDays: data.cycle_days },
    });

    return this.mapPatternRow(data);
  }

  async getRosterGrid(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    query: RosterQueryInput,
  ): Promise<{
    entries: RosterEntryRecord[];
    conflicts: RosterConflictRecord[];
    history: RosterHistoryRecord[];
  }> {
    const orgId = authContext.activeOrganizationId as string;
    const membership = authContext.activeMembership!;
    const fullVis = hasFullHrVisibility(authContext);

    if (query.branchId) assertBranchAccess(authContext, query.branchId);

    let empScopeId = query.employeeId;
    if (!fullVis) {
      if (!membership.employeeId) {
        return { entries: [], conflicts: [], history: [] };
      }
      if (empScopeId && empScopeId !== membership.employeeId) {
        throw new ForbiddenError('You can only inspect your own shift schedule');
      }
      empScopeId = membership.employeeId;
    }

    let entriesQuery = supabase
      .from('roster_entries')
      .select('*')
      .eq('organization_id', orgId)
      .gte('roster_date', query.startDate)
      .lte('roster_date', query.endDate);

    if (empScopeId) {
      entriesQuery = entriesQuery.eq('employee_id', empScopeId);
    } else if (query.branchId) {
      entriesQuery = entriesQuery.eq('branch_id', query.branchId);
    } else if (membership.branchScopeMode === 'assigned' && membership.branchIds.length > 0) {
      entriesQuery = entriesQuery.in('branch_id', membership.branchIds);
    }

    const [entriesRes, templatesRes, leavesRes, historyRes] = await Promise.all([
      entriesQuery.order('roster_date', { ascending: true }),
      supabase.from('shift_templates').select('*').eq('organization_id', orgId),
      supabase
        .from('leave_requests')
        .select('employee_id, start_date, end_date')
        .eq('organization_id', orgId)
        .eq('status', 'approved')
        .lte('start_date', query.endDate)
        .gte('end_date', query.startDate),
      supabase
        .from('roster_history')
        .select('*')
        .eq('organization_id', orgId)
        .gte('roster_date', query.startDate)
        .lte('roster_date', query.endDate)
        .order('created_at', { ascending: false })
        .limit(50),
    ]);

    if (entriesRes.error) throw new AppError(entriesRes.error.message, 'ROSTER_QUERY_ERROR', 500);

    const empIds = Array.from(new Set((entriesRes.data ?? []).map((e) => e.employee_id)));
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

    const entries: RosterEntryRecord[] = (entriesRes.data ?? []).map((r) => {
      const emp = empMap.get(r.employee_id);
      return {
        id: r.id,
        organizationId: r.organization_id,
        branchId: r.branch_id,
        employeeId: r.employee_id,
        employeeCode: emp?.code ?? null,
        employeeName: emp?.name ?? null,
        rosterDate: r.roster_date,
        shiftTemplateId: r.shift_template_id,
        shiftPatternId: r.shift_pattern_id,
        ruleSetId: r.rule_set_id,
        shiftName: r.shift_name,
        startTime: r.start_time,
        endTime: r.end_time,
        isOvernight: r.is_overnight,
        isOffDay: r.is_off_day,
        status: r.status as RosterEntryStatus,
        notes: r.notes,
        createdAt: new Date(r.created_at),
        updatedAt: new Date(r.updated_at),
      };
    });

    const templatesById = new Map<string, ShiftTemplateRecord>();
    for (const row of templatesRes.data ?? []) {
      const mapped = this.mapTemplateRow(row);
      templatesById.set(mapped.id, mapped);
    }

    const conflicts = fullVis
      ? detectRosterConflicts({
          entries,
          approvedLeaves: (leavesRes.data ?? []).map((lv) => ({
            employeeId: lv.employee_id,
            startDate: lv.start_date,
            endDate: lv.end_date,
          })),
          templatesById,
        })
      : [];

    const history: RosterHistoryRecord[] = (historyRes.data ?? [])
      .filter((h) => !empScopeId || h.employee_id === empScopeId)
      .map((h) => ({
        id: h.id,
        organizationId: h.organization_id,
        rosterEntryId: h.roster_entry_id,
        employeeId: h.employee_id,
        rosterDate: h.roster_date,
        action: h.action as RosterHistoryRecord['action'],
        previousSnapshot:
          h.previous_snapshot && typeof h.previous_snapshot === 'object' && !Array.isArray(h.previous_snapshot)
            ? (h.previous_snapshot as Record<string, unknown>)
            : {},
        newSnapshot:
          h.new_snapshot && typeof h.new_snapshot === 'object' && !Array.isArray(h.new_snapshot)
            ? (h.new_snapshot as Record<string, unknown>)
            : {},
        actorUserId: h.actor_user_id,
        notes: h.notes,
        createdAt: new Date(h.created_at),
      }));

    return { entries, conflicts, history };
  }

  async bulkAssignRoster(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: BulkAssignRosterInput,
  ): Promise<{ assignedCount: number; conflicts: RosterConflictRecord[] }> {
    const orgId = authContext.activeOrganizationId as string;
    const dates = enumerateDateRange(input.startDate, input.endDate);
    if (dates.length === 0) {
      throw new ValidationError('Invalid date range');
    }

    const { data: targetEmps, error: empErr } = await supabase
      .from('employees')
      .select('id, branch_id')
      .eq('organization_id', orgId)
      .in('id', input.employeeIds);

    if (empErr) throw new AppError(empErr.message, 'EMPLOYEE_LOOKUP_ERROR', 500);
    if (!targetEmps || targetEmps.length !== input.employeeIds.length) {
      throw new OrganizationIsolationError();
    }
    for (const emp of targetEmps) {
      if (emp.branch_id) assertBranchAccess(authContext, emp.branch_id);
    }

    const empBranchMap = new Map(targetEmps.map((e) => [e.id, e.branch_id]));

    let template: ShiftTemplateRecord | null = null;
    if (input.shiftTemplateId) {
      const { data: tplRow } = await supabase
        .from('shift_templates')
        .select('*')
        .eq('id', input.shiftTemplateId)
        .eq('organization_id', orgId)
        .maybeSingle();
      if (!tplRow) throw new NotFoundError('ShiftTemplate', input.shiftTemplateId);
      template = this.mapTemplateRow(tplRow);
    }

    let pattern: ShiftPatternRecord | null = null;
    const patternTemplates = new Map<string, ShiftTemplateRecord>();
    if (input.shiftPatternId) {
      const { data: patRow } = await supabase
        .from('shift_patterns')
        .select('*')
        .eq('id', input.shiftPatternId)
        .eq('organization_id', orgId)
        .maybeSingle();
      if (!patRow) throw new NotFoundError('ShiftPattern', input.shiftPatternId);
      pattern = this.mapPatternRow(patRow);

      const tplIds = Array.from(
        new Set(
          pattern.patternEntries
            .map((e) => e.shiftTemplateId)
            .filter((id): id is string => Boolean(id)),
        ),
      );
      if (tplIds.length > 0) {
        const { data: tplRows } = await supabase
          .from('shift_templates')
          .select('*')
          .eq('organization_id', orgId)
          .in('id', tplIds);
        for (const row of tplRows ?? []) {
          patternTemplates.set(row.id, this.mapTemplateRow(row));
        }
      }
    }

    const upsertRows: Array<{
      organization_id: string;
      branch_id: string | null;
      employee_id: string;
      roster_date: string;
      shift_template_id: string | null;
      shift_pattern_id: string | null;
      rule_set_id: string | null;
      shift_name: string;
      start_time: string | null;
      end_time: string | null;
      is_overnight: boolean;
      is_off_day: boolean;
      status: string;
      notes: string | null;
      assigned_by: string;
    }> = [];

    for (const employeeId of input.employeeIds) {
      const branchId = empBranchMap.get(employeeId) ?? null;
      for (const dateKey of dates) {
        let dayTemplate = template;
        let isOffDay = input.isOffDay;
        let shiftName = template?.name ?? (isOffDay ? 'Weekly Off' : 'Custom Shift');

        if (pattern) {
          const delta = diffIsoDays(pattern.anchorDate, dateKey);
          const idx = ((delta % pattern.cycleDays) + pattern.cycleDays) % pattern.cycleDays;
          const entry =
            pattern.patternEntries.find((p) => p.dayIndex === idx) ?? pattern.patternEntries[idx];
          if (entry) {
            isOffDay = entry.isOffDay;
            shiftName = entry.label;
            dayTemplate = entry.shiftTemplateId
              ? (patternTemplates.get(entry.shiftTemplateId) ?? null)
              : null;
          }
        }

        upsertRows.push({
          organization_id: orgId,
          branch_id: branchId,
          employee_id: employeeId,
          roster_date: dateKey,
          shift_template_id: isOffDay ? null : (dayTemplate?.id ?? null),
          shift_pattern_id: pattern?.id ?? null,
          rule_set_id: isOffDay ? null : (dayTemplate?.ruleSetId ?? null),
          shift_name: isOffDay ? 'Off Day' : (dayTemplate?.name ?? shiftName),
          start_time: isOffDay ? null : (dayTemplate?.startTime ?? null),
          end_time: isOffDay ? null : (dayTemplate?.endTime ?? null),
          is_overnight: isOffDay ? false : (dayTemplate?.isOvernight ?? false),
          is_off_day: isOffDay,
          status: 'scheduled',
          notes: input.notes ?? null,
          assigned_by: authContext.user.id,
        });
      }
    }

    const { data: saved, error: upsertErr } = await supabase
      .from('roster_entries')
      .upsert(upsertRows, { onConflict: 'organization_id,employee_id,roster_date' })
      .select('id, employee_id, roster_date, shift_name, is_off_day');

    if (upsertErr) throw new ValidationError(upsertErr.message);

    const historyClient = this.supabaseService.hasAdminClient()
      ? this.supabaseService.getAdminClient()
      : supabase;

    if (saved && saved.length > 0) {
      await historyClient.from('roster_history').insert(
        saved.map((row) => ({
          organization_id: orgId,
          roster_entry_id: row.id,
          employee_id: row.employee_id,
          roster_date: row.roster_date,
          action: 'bulk_assigned',
          previous_snapshot: {},
          new_snapshot: {
            shiftName: row.shift_name,
            isOffDay: row.is_off_day,
          } as Json,
          actor_user_id: authContext.user.id,
          notes: input.notes ?? null,
        })),
      );
    }

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'roster.bulk_assigned',
      entityType: 'roster_entry',
      entityId: null,
      metadata: {
        employeeCount: input.employeeIds.length,
        startDate: input.startDate,
        endDate: input.endDate,
        assignedCount: upsertRows.length,
      },
    });

    const grid = await this.getRosterGrid(supabase, authContext, {
      startDate: input.startDate,
      endDate: input.endDate,
    });

    return {
      assignedCount: upsertRows.length,
      conflicts: grid.conflicts,
    };
  }

  async listShiftSwaps(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<ShiftSwapRequestRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const fullVis = hasFullHrVisibility(authContext);
    const selfEmpId = authContext.activeMembership?.employeeId;

    const { data, error } = await supabase
      .from('shift_swap_requests')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw new AppError(error.message, 'SHIFT_SWAP_QUERY_ERROR', 500);

    const filtered = (data ?? []).filter(
      (r) =>
        fullVis ||
        (selfEmpId &&
          (r.requester_employee_id === selfEmpId || r.target_employee_id === selfEmpId)),
    );

    const empIds = Array.from(
      new Set(filtered.flatMap((r) => [r.requester_employee_id, r.target_employee_id])),
    );
    const empMap = new Map<string, string>();
    if (empIds.length > 0) {
      const { data: emps } = await supabase
        .from('employees')
        .select('id, first_name, last_name')
        .in('id', empIds);
      for (const e of emps ?? []) {
        empMap.set(e.id, `${e.first_name} ${e.last_name}`.trim());
      }
    }

    return filtered.map((r) => ({
      id: r.id,
      organizationId: r.organization_id,
      branchId: r.branch_id,
      requesterEmployeeId: r.requester_employee_id,
      requesterEmployeeName: empMap.get(r.requester_employee_id) ?? null,
      requesterRosterId: r.requester_roster_id,
      requesterDate: r.requester_date,
      targetEmployeeId: r.target_employee_id,
      targetEmployeeName: empMap.get(r.target_employee_id) ?? null,
      targetRosterId: r.target_roster_id,
      targetDate: r.target_date,
      reason: r.reason,
      status: r.status as ShiftSwapStatus,
      peerRespondedAt: r.peer_responded_at ? new Date(r.peer_responded_at) : null,
      managerReviewedBy: r.manager_reviewed_by,
      managerReviewedAt: r.manager_reviewed_at ? new Date(r.manager_reviewed_at) : null,
      reviewNote: r.review_note,
      createdAt: new Date(r.created_at),
    }));
  }

  async createShiftSwap(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateShiftSwapInput,
  ): Promise<ShiftSwapRequestRecord> {
    const orgId = authContext.activeOrganizationId as string;
    const canApprove = authContext.permissions.includes('attendance.approve');
    const requesterEmployeeId =
      input.requesterEmployeeId ?? authContext.activeMembership?.employeeId;

    if (!requesterEmployeeId) {
      throw new ValidationError('requesterEmployeeId is required');
    }
    if (!canApprove && authContext.activeMembership?.employeeId !== requesterEmployeeId) {
      throw new ForbiddenError('Employees can only initiate shift swaps for their own roster');
    }
    if (requesterEmployeeId === input.targetEmployeeId) {
      throw new ValidationError('Cannot swap shift with yourself');
    }

    const [{ data: reqRoster }, { data: tgtRoster }] = await Promise.all([
      supabase
        .from('roster_entries')
        .select('id, branch_id, employee_id, roster_date')
        .eq('id', input.requesterRosterId)
        .eq('organization_id', orgId)
        .eq('employee_id', requesterEmployeeId)
        .maybeSingle(),
      supabase
        .from('roster_entries')
        .select('id, branch_id, employee_id, roster_date')
        .eq('id', input.targetRosterId)
        .eq('organization_id', orgId)
        .eq('employee_id', input.targetEmployeeId)
        .maybeSingle(),
    ]);

    if (!reqRoster || !tgtRoster) {
      throw new NotFoundError('RosterEntry');
    }

    const { data, error } = await supabase
      .from('shift_swap_requests')
      .insert({
        organization_id: orgId,
        branch_id: reqRoster.branch_id,
        requester_employee_id: requesterEmployeeId,
        requester_roster_id: reqRoster.id,
        requester_date: reqRoster.roster_date,
        target_employee_id: input.targetEmployeeId,
        target_roster_id: tgtRoster.id,
        target_date: tgtRoster.roster_date,
        reason: input.reason,
        status: 'pending_peer',
      })
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'shift_swap.requested',
      entityType: 'shift_swap_request',
      entityId: data.id,
      metadata: {
        requesterEmployeeId,
        targetEmployeeId: input.targetEmployeeId,
        requesterDate: reqRoster.roster_date,
        targetDate: tgtRoster.roster_date,
      },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      branchId: data.branch_id,
      requesterEmployeeId: data.requester_employee_id,
      requesterRosterId: data.requester_roster_id,
      requesterDate: data.requester_date,
      targetEmployeeId: data.target_employee_id,
      targetRosterId: data.target_roster_id,
      targetDate: data.target_date,
      reason: data.reason,
      status: data.status as ShiftSwapStatus,
      peerRespondedAt: null,
      managerReviewedBy: null,
      managerReviewedAt: null,
      reviewNote: null,
      createdAt: new Date(data.created_at),
    };
  }

  async reviewShiftSwap(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    swapId: string,
    input: ReviewShiftSwapInput,
  ): Promise<ShiftSwapRequestRecord> {
    const orgId = authContext.activeOrganizationId as string;
    const selfEmpId = authContext.activeMembership?.employeeId;
    const canApprove = authContext.permissions.includes('attendance.approve');

    const { data: existing } = await supabase
      .from('shift_swap_requests')
      .select('*')
      .eq('id', swapId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!existing) throw new NotFoundError('ShiftSwapRequest', swapId);

    const nowIso = new Date().toISOString();
    let nextStatus: ShiftSwapStatus = existing.status as ShiftSwapStatus;

    if (input.action === 'cancel') {
      if (selfEmpId !== existing.requester_employee_id && !canApprove) {
        throw new ForbiddenError('Only requester or manager can cancel a shift swap');
      }
      if (existing.status === 'approved') {
        throw new ValidationError('Approved shift swaps cannot be cancelled');
      }
      nextStatus = 'cancelled';
    } else if (input.action === 'peer_accept' || input.action === 'peer_reject') {
      if (selfEmpId !== existing.target_employee_id && !canApprove) {
        throw new ForbiddenError('Only the target peer employee can respond to this swap');
      }
      if (existing.status !== 'pending_peer') {
        throw new ValidationError('Swap request is not awaiting peer response');
      }
      nextStatus = input.action === 'peer_accept' ? 'pending_manager' : 'rejected';
    } else if (input.action === 'manager_approve' || input.action === 'manager_reject') {
      if (!canApprove) throw new ForbiddenError('Requires attendance.approve permission');
      if (existing.branch_id) assertBranchAccess(authContext, existing.branch_id);
      if (existing.status !== 'pending_manager' && existing.status !== 'pending_peer') {
        throw new ValidationError('Swap request has already been finalized');
      }
      nextStatus = input.action === 'manager_approve' ? 'approved' : 'rejected';
    }

    if (nextStatus === 'approved') {
      // Swap the two employees' shift metadata atomically across both roster entries
      const [{ data: reqEntry }, { data: tgtEntry }] = await Promise.all([
        supabase
          .from('roster_entries')
          .select('*')
          .eq('id', existing.requester_roster_id)
          .single(),
        supabase
          .from('roster_entries')
          .select('*')
          .eq('id', existing.target_roster_id)
          .single(),
      ]);

      if (!reqEntry || !tgtEntry) throw new NotFoundError('RosterEntry');

      await Promise.all([
        supabase
          .from('roster_entries')
          .update({
            shift_template_id: tgtEntry.shift_template_id,
            rule_set_id: tgtEntry.rule_set_id,
            shift_name: tgtEntry.shift_name,
            start_time: tgtEntry.start_time,
            end_time: tgtEntry.end_time,
            is_overnight: tgtEntry.is_overnight,
            is_off_day: tgtEntry.is_off_day,
            status: 'swapped',
          })
          .eq('id', reqEntry.id),
        supabase
          .from('roster_entries')
          .update({
            shift_template_id: reqEntry.shift_template_id,
            rule_set_id: reqEntry.rule_set_id,
            shift_name: reqEntry.shift_name,
            start_time: reqEntry.start_time,
            end_time: reqEntry.end_time,
            is_overnight: reqEntry.is_overnight,
            is_off_day: reqEntry.is_off_day,
            status: 'swapped',
          })
          .eq('id', tgtEntry.id),
      ]);

      const historyClient = this.supabaseService.hasAdminClient()
        ? this.supabaseService.getAdminClient()
        : supabase;

      await historyClient.from('roster_history').insert([
        {
          organization_id: orgId,
          roster_entry_id: reqEntry.id,
          employee_id: reqEntry.employee_id,
          roster_date: reqEntry.roster_date,
          action: 'swapped',
          previous_snapshot: { shiftName: reqEntry.shift_name } as Json,
          new_snapshot: { shiftName: tgtEntry.shift_name, swapId } as Json,
          actor_user_id: authContext.user.id,
          notes: input.note ?? existing.reason,
        },
        {
          organization_id: orgId,
          roster_entry_id: tgtEntry.id,
          employee_id: tgtEntry.employee_id,
          roster_date: tgtEntry.roster_date,
          action: 'swapped',
          previous_snapshot: { shiftName: tgtEntry.shift_name } as Json,
          new_snapshot: { shiftName: reqEntry.shift_name, swapId } as Json,
          actor_user_id: authContext.user.id,
          notes: input.note ?? existing.reason,
        },
      ]);
    }

    const { data: updated, error } = await supabase
      .from('shift_swap_requests')
      .update({
        status: nextStatus,
        ...(input.action === 'peer_accept' || input.action === 'peer_reject'
          ? { peer_responded_at: nowIso }
          : {}),
        ...(input.action === 'manager_approve' || input.action === 'manager_reject'
          ? {
              manager_reviewed_by: authContext.user.id,
              manager_reviewed_at: nowIso,
              review_note: input.note ?? null,
            }
          : {}),
      })
      .eq('id', swapId)
      .eq('organization_id', orgId)
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: `shift_swap.${input.action}`,
      entityType: 'shift_swap_request',
      entityId: swapId,
      metadata: { nextStatus, note: input.note },
    });

    return {
      id: updated.id,
      organizationId: updated.organization_id,
      branchId: updated.branch_id,
      requesterEmployeeId: updated.requester_employee_id,
      requesterRosterId: updated.requester_roster_id,
      requesterDate: updated.requester_date,
      targetEmployeeId: updated.target_employee_id,
      targetRosterId: updated.target_roster_id,
      targetDate: updated.target_date,
      reason: updated.reason,
      status: updated.status as ShiftSwapStatus,
      peerRespondedAt: updated.peer_responded_at ? new Date(updated.peer_responded_at) : null,
      managerReviewedBy: updated.manager_reviewed_by,
      managerReviewedAt: updated.manager_reviewed_at ? new Date(updated.manager_reviewed_at) : null,
      reviewNote: updated.review_note,
      createdAt: new Date(updated.created_at),
    };
  }
}
