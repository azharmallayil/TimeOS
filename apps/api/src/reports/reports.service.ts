import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Json, TypedSupabaseClient } from '@timeos/database';
import {
  ForbiddenError,
  PAYROLL_COMPLIANCE_DISCLAIMER,
  ValidationError,
  type AuthContext,
  type ReportCatalogItem,
  type ReportDataset,
  type ReportExportJobRecord,
  type ReportFormat,
  type ReportType,
} from '@timeos/shared';
import type { GenerateReportInput } from '@timeos/validation';
import { AuditService } from '../audit/audit.service';
import { PayrollService } from '../payroll/payroll.service';
import { SupabaseService } from '../supabase/supabase.service';
import { assertBranchAccess, hasFullHrVisibility } from '../workforce/workforce-scope.helper';
import { buildCsvBuffer, buildPdfBuffer, buildXlsxBuffer } from './export-formats';

export const REPORT_CATALOG: ReportCatalogItem[] = [
  {
    reportType: 'daily_attendance',
    title: 'Daily Attendance Report',
    description: 'Daily employee attendance records, shift status, worked hours, and exceptions.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'monthly_attendance',
    title: 'Monthly Attendance Report',
    description: 'Aggregated monthly present, late, half-day, absent, net work, and overtime metrics.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'employee_timesheet',
    title: 'Employee Timesheet',
    description: 'Detailed chronological daily in/out timestamps, breaks, net hours, and adjustments.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'branch_attendance',
    title: 'Branch Attendance Report',
    description: 'Site-by-site attendance compliance, headcount coverage, tardiness, and overtime.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'department_attendance',
    title: 'Department Attendance Report',
    description: 'Department-level attendance breakdown across present days, absences, and overtime.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'absence',
    title: 'Absence Report',
    description: 'Unexcused absences and missing-attendance dates scoped by branch and period.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'late_arrival',
    title: 'Late Arrival Report',
    description: 'Employees with recorded late arrival minutes exceeding scheduled grace thresholds.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'early_departure',
    title: 'Early Departure Report',
    description: 'Early check-out incidents and deducted departure minutes for the period.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'overtime',
    title: 'Overtime Report',
    description: 'Calculated overtime hours alongside overtime request approvals and variance.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'shift_allocation',
    title: 'Shift Allocation Report',
    description: 'Published roster assignments, shift schedules, and off-day distributions.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'leave_balance',
    title: 'Leave Balance Report',
    description: 'Entitled, accrued, carried-over, used, pending, and available days by leave type.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'device_health',
    title: 'Device Health Report',
    description: 'Biometric terminal connectivity, last heartbeat/sync latency, firmware, and status.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'payroll_summary',
    title: 'Payroll Preparation Summary',
    description: 'Working, present, absent, paid/unpaid leave, payable days, deductions & lock digest.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
    requiresPayrollPeriod: true,
  },
];

@Injectable()
export class ReportsService {
  constructor(
    private readonly auditService: AuditService,
    private readonly supabaseService: SupabaseService,
    private readonly payrollService: PayrollService,
  ) {}

  private getWriter(fallback: TypedSupabaseClient): TypedSupabaseClient {
    return this.supabaseService.hasAdminClient() ? this.supabaseService.getAdminClient() : fallback;
  }

  getCatalog(): ReportCatalogItem[] {
    return REPORT_CATALOG;
  }

  private resolveDateBounds(input: GenerateReportInput): { startDate: string; endDate: string } {
    const now = new Date();
    const monthStart = `${now.toISOString().slice(0, 7)}-01`;
    const today = now.toISOString().slice(0, 10);
    return {
      startDate: input.startDate ?? monthStart,
      endDate: input.endDate ?? today,
    };
  }

  private assertReportScope(authContext: AuthContext, input: GenerateReportInput): string | undefined {
    if (input.branchId) assertBranchAccess(authContext, input.branchId);
    const hasOrgReportPerm =
      authContext.permissions.includes('reports.read') || hasFullHrVisibility(authContext);

    if (hasOrgReportPerm) {
      return input.employeeId;
    }

    const selfRestrictedTypes: ReportType[] = [
      'employee_timesheet',
      'daily_attendance',
      'monthly_attendance',
      'leave_balance',
      'payroll_summary',
    ];
    if (!selfRestrictedTypes.includes(input.reportType)) {
      throw new ForbiddenError('Insufficient permissions for organization-wide report type');
    }

    const selfEmpId = authContext.activeMembership?.employeeId;
    if (!selfEmpId) {
      throw new ForbiddenError('Employees without a linked profile cannot export org reports');
    }
    if (input.employeeId && input.employeeId !== selfEmpId) {
      throw new ForbiddenError('Employees may only view or export their own reports');
    }
    return selfEmpId;
  }

  private async loadScopedDailySummaries(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: GenerateReportInput,
    scopedEmployeeId: string | undefined,
  ) {
    const orgId = authContext.activeOrganizationId as string;
    const { startDate, endDate } = this.resolveDateBounds(input);

    let q = supabase
      .from('attendance_daily_summaries')
      .select('*, employees(employee_code, first_name, last_name, department_id, departments(name)), branches(name)')
      .eq('organization_id', orgId)
      .gte('work_date', startDate)
      .lte('work_date', endDate)
      .order('work_date', { ascending: false })
      .limit(1000);

    if (scopedEmployeeId) q = q.eq('employee_id', scopedEmployeeId);
    if (input.branchId) q = q.eq('branch_id', input.branchId);
    else if (
      authContext.activeMembership?.branchScopeMode === 'assigned' &&
      authContext.activeMembership.branchIds.length > 0
    ) {
      q = q.in('branch_id', authContext.activeMembership.branchIds);
    }

    const { data, error } = await q;
    if (error) throw new ValidationError(error.message);

    const rows = data ?? [];
    if (input.departmentId) {
      return rows.filter(
        (r) =>
          (r.employees as unknown as { department_id?: string } | null)?.department_id ===
          input.departmentId,
      );
    }
    return rows;
  }

  async buildDataset(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: GenerateReportInput,
  ): Promise<ReportDataset> {
    const orgId = authContext.activeOrganizationId as string;
    const scopedEmployeeId = this.assertReportScope(authContext, input);
    const { startDate, endDate } = this.resolveDateBounds(input);
    const generatedAtUtc = new Date().toISOString();
    const subtitle = `Period ${startDate} to ${endDate}`;

    if (input.reportType === 'payroll_summary') {
      let targetPeriodId = input.payrollPeriodId;
      if (!targetPeriodId) {
        const periods = await this.payrollService.listPeriods(supabase, authContext);
        targetPeriodId = periods[0]?.id;
      }
      if (!targetPeriodId) {
        return {
          reportType: 'payroll_summary',
          title: 'Payroll Preparation Summary',
          subtitle: 'No payroll periods created yet',
          generatedAtUtc,
          disclaimer: PAYROLL_COMPLIANCE_DISCLAIMER,
          columns: [
            { key: 'employeeCode', label: 'Emp Code' },
            { key: 'employeeName', label: 'Employee' },
            { key: 'workingDays', label: 'Working Days', align: 'right' },
            { key: 'presentDays', label: 'Present Days', align: 'right' },
            { key: 'absentDays', label: 'Absent Days', align: 'right' },
            { key: 'paidLeaveDays', label: 'Paid Leave', align: 'right' },
            { key: 'unpaidLeaveDays', label: 'Unpaid Leave', align: 'right' },
            { key: 'payableDays', label: 'Payable Days', align: 'right' },
            { key: 'overtimeHours', label: 'OT Hours', align: 'right' },
            { key: 'lateDeductionMinutes', label: 'Late Ded (m)', align: 'right' },
            { key: 'earlyDeductionMinutes', label: 'Early Ded (m)', align: 'right' },
            { key: 'approvedAdjustmentCount', label: 'Adjustments', align: 'right' },
          ],
          rows: [],
        };
      }

      const detail = await this.payrollService.getPeriodDetail(supabase, authContext, targetPeriodId);
      const filteredSummaries = scopedEmployeeId
        ? detail.summaries.filter((s) => s.employeeId === scopedEmployeeId)
        : detail.summaries;

      return {
        reportType: 'payroll_summary',
        title: `Payroll Preparation Summary — ${detail.period.label}`,
        subtitle: `${detail.period.periodCode} (${detail.period.startDate} to ${detail.period.endDate}) · Status: ${detail.period.status}`,
        generatedAtUtc,
        disclaimer: PAYROLL_COMPLIANCE_DISCLAIMER,
        columns: [
          { key: 'employeeCode', label: 'Emp Code' },
          { key: 'employeeName', label: 'Employee' },
          { key: 'workingDays', label: 'Working Days', align: 'right' },
          { key: 'presentDays', label: 'Present Days', align: 'right' },
          { key: 'absentDays', label: 'Absent Days', align: 'right' },
          { key: 'paidLeaveDays', label: 'Paid Leave', align: 'right' },
          { key: 'unpaidLeaveDays', label: 'Unpaid Leave', align: 'right' },
          { key: 'payableDays', label: 'Payable Days', align: 'right' },
          { key: 'overtimeHours', label: 'OT Hours', align: 'right' },
          { key: 'lateDeductionMinutes', label: 'Late Ded (m)', align: 'right' },
          { key: 'earlyDeductionMinutes', label: 'Early Ded (m)', align: 'right' },
          { key: 'approvedAdjustmentCount', label: 'Adjustments', align: 'right' },
        ],
        rows: filteredSummaries.map((s) => ({
          employeeCode: s.employeeCode ?? s.employeeId.slice(0, 8),
          employeeName: s.employeeName ?? 'Employee',
          workingDays: s.workingDays,
          presentDays: s.presentDays,
          absentDays: s.absentDays,
          paidLeaveDays: s.paidLeaveDays,
          unpaidLeaveDays: s.unpaidLeaveDays,
          payableDays: s.payableDays,
          overtimeHours: s.overtimeHours,
          lateDeductionMinutes: s.lateDeductionMinutes,
          earlyDeductionMinutes: s.earlyDeductionMinutes,
          approvedAdjustmentCount: s.approvedAdjustmentCount,
        })),
      };
    }

    if (input.reportType === 'device_health') {
      let devQ = supabase
        .from('devices')
        .select('*, branches(name)')
        .eq('organization_id', orgId)
        .order('device_name', { ascending: true });
      if (input.branchId) devQ = devQ.eq('branch_id', input.branchId);
      else if (
        authContext.activeMembership?.branchScopeMode === 'assigned' &&
        authContext.activeMembership.branchIds.length > 0
      ) {
        devQ = devQ.in('branch_id', authContext.activeMembership.branchIds);
      }

      const { data: devs, error } = await devQ;
      if (error) throw new ValidationError(error.message);

      return {
        reportType: 'device_health',
        title: 'Biometric Device Health Report',
        subtitle: `Snapshot as of ${generatedAtUtc.slice(0, 10)}`,
        generatedAtUtc,
        disclaimer: null,
        columns: [
          { key: 'serialNumber', label: 'Serial Number' },
          { key: 'deviceName', label: 'Device Name' },
          { key: 'branchName', label: 'Branch' },
          { key: 'protocol', label: 'Protocol' },
          { key: 'connectionStatus', label: 'Status' },
          { key: 'lastHeartbeatAt', label: 'Last Heartbeat' },
          { key: 'lastSyncAt', label: 'Last Sync' },
        ],
        rows: (devs ?? []).map((d) => ({
          serialNumber: d.device_serial_number,
          deviceName: d.device_name,
          branchName: (d.branches as unknown as { name?: string } | null)?.name ?? 'Unassigned',
          protocol: d.protocol,
          connectionStatus: d.connection_status,
          lastHeartbeatAt: d.last_heartbeat_at ?? 'Never',
          lastSyncAt: d.last_sync_at ?? 'Never',
        })),
      };
    }

    if (input.reportType === 'leave_balance') {
      const year = input.year ?? new Date().getUTCFullYear();
      let balQ = supabase
        .from('leave_balances')
        .select('*, employees(employee_code, first_name, last_name, branch_id), leave_types(name, code)')
        .eq('organization_id', orgId)
        .eq('balance_year', year);
      if (scopedEmployeeId) balQ = balQ.eq('employee_id', scopedEmployeeId);
      const { data: bals, error } = await balQ;
      if (error) throw new ValidationError(error.message);

      const filtered = (bals ?? []).filter((b) => {
        const branchId = (b.employees as unknown as { branch_id?: string } | null)?.branch_id;
        if (input.branchId && branchId !== input.branchId) return false;
        if (
          authContext.activeMembership?.branchScopeMode === 'assigned' &&
          authContext.activeMembership.branchIds.length > 0
        ) {
          return branchId ? authContext.activeMembership.branchIds.includes(branchId) : false;
        }
        return true;
      });

      return {
        reportType: 'leave_balance',
        title: `Leave Balance Report (${year})`,
        subtitle: `Entitlement & Remaining Leave Balances`,
        generatedAtUtc,
        disclaimer: null,
        columns: [
          { key: 'employeeCode', label: 'Emp Code' },
          { key: 'employeeName', label: 'Employee' },
          { key: 'leaveType', label: 'Leave Type' },
          { key: 'entitledDays', label: 'Entitled', align: 'right' },
          { key: 'accruedDays', label: 'Accrued', align: 'right' },
          { key: 'carriedOverDays', label: 'Carryover', align: 'right' },
          { key: 'usedDays', label: 'Used', align: 'right' },
          { key: 'pendingDays', label: 'Pending', align: 'right' },
          { key: 'availableDays', label: 'Available', align: 'right' },
        ],
        rows: filtered.map((b) => {
          const emp = b.employees as unknown as {
            employee_code?: string;
            first_name?: string;
            last_name?: string;
          } | null;
          const lt = b.leave_types as unknown as { name?: string } | null;
          const entitledDays = Number(b.entitled_days);
          const accruedDays = Number(b.accrued_days);
          const carriedOverDays = Number(b.carried_over_days);
          const adjustedDays = Number(b.adjusted_days);
          const usedDays = Number(b.used_days);
          const pendingDays = Number(b.pending_days);
          const availableDays =
            Math.round(
              (entitledDays + accruedDays + carriedOverDays + adjustedDays - usedDays - pendingDays) *
                100,
            ) / 100;
          return {
            employeeCode: emp?.employee_code ?? b.employee_id.slice(0, 8),
            employeeName: emp ? `${emp.first_name ?? ''} ${emp.last_name ?? ''}`.trim() : 'Employee',
            leaveType: lt?.name ?? b.leave_type_id.slice(0, 8),
            entitledDays,
            accruedDays,
            carriedOverDays,
            usedDays,
            pendingDays,
            availableDays,
          };
        }),
      };
    }

    if (input.reportType === 'shift_allocation') {
      let rosQ = supabase
        .from('roster_entries')
        .select('*, employees(employee_code, first_name, last_name), shift_templates(name, start_time, end_time)')
        .eq('organization_id', orgId)
        .gte('roster_date', startDate)
        .lte('roster_date', endDate)
        .order('roster_date', { ascending: true })
        .limit(1000);
      if (scopedEmployeeId) rosQ = rosQ.eq('employee_id', scopedEmployeeId);
      if (input.branchId) rosQ = rosQ.eq('branch_id', input.branchId);
      else if (
        authContext.activeMembership?.branchScopeMode === 'assigned' &&
        authContext.activeMembership.branchIds.length > 0
      ) {
        rosQ = rosQ.in('branch_id', authContext.activeMembership.branchIds);
      }

      const { data: roster, error } = await rosQ;
      if (error) throw new ValidationError(error.message);

      return {
        reportType: 'shift_allocation',
        title: 'Shift Allocation & Roster Report',
        subtitle,
        generatedAtUtc,
        disclaimer: null,
        columns: [
          { key: 'rosterDate', label: 'Date' },
          { key: 'employeeCode', label: 'Emp Code' },
          { key: 'employeeName', label: 'Employee' },
          { key: 'shiftName', label: 'Assigned Shift' },
          { key: 'scheduleWindow', label: 'Schedule' },
          { key: 'status', label: 'Status' },
        ],
        rows: (roster ?? []).map((r) => {
          const emp = r.employees as unknown as {
            employee_code?: string;
            first_name?: string;
            last_name?: string;
          } | null;
          const tpl = r.shift_templates as unknown as {
            name?: string;
            start_time?: string;
            end_time?: string;
          } | null;
          return {
            rosterDate: r.roster_date,
            employeeCode: emp?.employee_code ?? r.employee_id.slice(0, 8),
            employeeName: emp ? `${emp.first_name ?? ''} ${emp.last_name ?? ''}`.trim() : 'Employee',
            shiftName: r.is_off_day ? 'Weekly Off' : (tpl?.name ?? 'Custom Shift'),
            scheduleWindow:
              r.is_off_day || !tpl?.start_time ? 'Off' : `${tpl.start_time}-${tpl.end_time}`,
            status: r.status,
          };
        }),
      };
    }

    // Daily summary derived reports (9 remaining report types handled cleanly)
    const summaries = await this.loadScopedDailySummaries(
      supabase,
      authContext,
      input,
      scopedEmployeeId,
    );

    const empNameOf = (r: (typeof summaries)[number]) => {
      const emp = r.employees as unknown as {
        employee_code?: string;
        first_name?: string;
        last_name?: string;
      } | null;
      return {
        code: emp?.employee_code ?? r.employee_id.slice(0, 8),
        name: emp ? `${emp.first_name ?? ''} ${emp.last_name ?? ''}`.trim() : 'Employee',
      };
    };

    if (input.reportType === 'monthly_attendance') {
      const agg = new Map<
        string,
        {
          employeeCode: string;
          employeeName: string;
          presentDays: number;
          lateDays: number;
          absentDays: number;
          netHours: number;
          overtimeHours: number;
        }
      >();
      for (const r of summaries) {
        const info = empNameOf(r);
        const cur = agg.get(r.employee_id) ?? {
          employeeCode: info.code,
          employeeName: info.name,
          presentDays: 0,
          lateDays: 0,
          absentDays: 0,
          netHours: 0,
          overtimeHours: 0,
        };
        if (r.status === 'present' || r.status === 'late') cur.presentDays += 1;
        if (r.status === 'late' || r.late_minutes > 0) cur.lateDays += 1;
        if (r.status === 'absent') cur.absentDays += 1;
        cur.netHours = Math.round((cur.netHours + r.net_work_minutes / 60) * 100) / 100;
        cur.overtimeHours = Math.round((cur.overtimeHours + r.overtime_minutes / 60) * 100) / 100;
        agg.set(r.employee_id, cur);
      }
      return {
        reportType: 'monthly_attendance',
        title: 'Monthly Attendance Summary Report',
        subtitle,
        generatedAtUtc,
        disclaimer: null,
        columns: [
          { key: 'employeeCode', label: 'Emp Code' },
          { key: 'employeeName', label: 'Employee' },
          { key: 'presentDays', label: 'Present Days', align: 'right' },
          { key: 'lateDays', label: 'Late Days', align: 'right' },
          { key: 'absentDays', label: 'Absent Days', align: 'right' },
          { key: 'netHours', label: 'Net Hours', align: 'right' },
          { key: 'overtimeHours', label: 'OT Hours', align: 'right' },
        ],
        rows: Array.from(agg.values()),
      };
    }

    if (input.reportType === 'branch_attendance' || input.reportType === 'department_attendance') {
      const isDept = input.reportType === 'department_attendance';
      const groups = new Map<
        string,
        {
          groupName: string;
          recordCount: number;
          presentCount: number;
          absentCount: number;
          lateCount: number;
          overtimeHours: number;
        }
      >();

      for (const r of summaries) {
        const key = isDept
          ? ((r.employees as unknown as { departments?: { name?: string } | null } | null)
              ?.departments?.name ?? 'Unassigned Dept')
          : ((r.branches as unknown as { name?: string } | null)?.name ?? 'Unassigned Branch');

        const cur = groups.get(key) ?? {
          groupName: key,
          recordCount: 0,
          presentCount: 0,
          absentCount: 0,
          lateCount: 0,
          overtimeHours: 0,
        };
        cur.recordCount += 1;
        if (r.status === 'present' || r.status === 'late') cur.presentCount += 1;
        if (r.status === 'absent') cur.absentCount += 1;
        if (r.late_minutes > 0) cur.lateCount += 1;
        cur.overtimeHours = Math.round((cur.overtimeHours + r.overtime_minutes / 60) * 100) / 100;
        groups.set(key, cur);
      }

      return {
        reportType: input.reportType,
        title: isDept ? 'Department Attendance Report' : 'Branch Attendance Report',
        subtitle,
        generatedAtUtc,
        disclaimer: null,
        columns: [
          { key: 'groupName', label: isDept ? 'Department' : 'Branch' },
          { key: 'recordCount', label: 'Employee-Days', align: 'right' },
          { key: 'presentCount', label: 'Present', align: 'right' },
          { key: 'absentCount', label: 'Absent', align: 'right' },
          { key: 'lateCount', label: 'Late', align: 'right' },
          { key: 'overtimeHours', label: 'OT Hours', align: 'right' },
        ],
        rows: Array.from(groups.values()),
      };
    }

    const filteredRows = summaries.filter((r) => {
      if (input.reportType === 'absence') return r.status === 'absent';
      if (input.reportType === 'late_arrival') return r.late_minutes > 0;
      if (input.reportType === 'early_departure') return r.early_leave_minutes > 0;
      if (input.reportType === 'overtime') return r.overtime_minutes > 0;
      return true;
    });

    const meta = REPORT_CATALOG.find((c) => c.reportType === input.reportType);
    return {
      reportType: input.reportType,
      title: meta?.title ?? 'Attendance Report',
      subtitle,
      generatedAtUtc,
      disclaimer: null,
      columns: [
        { key: 'workDate', label: 'Date' },
        { key: 'employeeCode', label: 'Emp Code' },
        { key: 'employeeName', label: 'Employee' },
        { key: 'status', label: 'Status' },
        { key: 'firstInLocal', label: 'First In' },
        { key: 'lastOutLocal', label: 'Last Out' },
        { key: 'netHours', label: 'Net Hours', align: 'right' },
        { key: 'lateMinutes', label: 'Late (m)', align: 'right' },
        { key: 'earlyLeaveMinutes', label: 'Early (m)', align: 'right' },
        { key: 'overtimeMinutes', label: 'OT (m)', align: 'right' },
      ],
      rows: filteredRows.map((r) => {
        const info = empNameOf(r);
        return {
          workDate: r.work_date,
          employeeCode: info.code,
          employeeName: info.name,
          status: r.status,
          firstInLocal: r.first_in_local ?? '-',
          lastOutLocal: r.last_out_local ?? '-',
          netHours: Math.round((r.net_work_minutes / 60) * 100) / 100,
          lateMinutes: r.late_minutes,
          earlyLeaveMinutes: r.early_leave_minutes,
          overtimeMinutes: r.overtime_minutes,
        };
      }),
    };
  }

  async exportReport(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: GenerateReportInput,
  ): Promise<{
    dataset: ReportDataset;
    format: ReportFormat;
    buffer: Buffer;
    mimeType: string;
    fileName: string;
    fileSha256: string;
  }> {
    const dataset = await this.buildDataset(supabase, authContext, input);
    const format: ReportFormat = input.format ?? 'xlsx';
    const stamp = new Date().toISOString().slice(0, 10);
    const fileName = `timeos-${input.reportType}-${stamp}.${format}`;

    let buffer: Buffer;
    let mimeType: string;

    if (format === 'xlsx') {
      buffer = buildXlsxBuffer(dataset);
      mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    } else if (format === 'pdf') {
      buffer = buildPdfBuffer(dataset);
      mimeType = 'application/pdf';
    } else if (format === 'csv') {
      buffer = buildCsvBuffer(dataset);
      mimeType = 'text/csv; charset=utf-8';
    } else {
      buffer = Buffer.from(JSON.stringify(dataset, null, 2), 'utf8');
      mimeType = 'application/json; charset=utf-8';
    }

    const fileSha256 = createHash('sha256').update(buffer).digest('hex');
    const orgId = authContext.activeOrganizationId as string;
    const writer = this.getWriter(supabase);

    await writer.from('report_export_jobs').insert({
      organization_id: orgId,
      report_type: input.reportType,
      format,
      filters: input as unknown as Json,
      row_count: dataset.rows.length,
      file_name: fileName,
      file_sha256: fileSha256,
      status: 'completed',
      created_by: authContext.user.id,
    });

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'report.exported',
      entityType: 'report_export_job',
      metadata: {
        reportType: input.reportType,
        format,
        rowCount: dataset.rows.length,
        fileSha256,
      },
    });

    return { dataset, format, buffer, mimeType, fileName, fileSha256 };
  }

  async listExportJobs(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<ReportExportJobRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('report_export_jobs')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw new ValidationError(error.message);

    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      reportType: row.report_type as ReportType,
      format: row.format as ReportFormat,
      filters:
        row.filters && typeof row.filters === 'object' && !Array.isArray(row.filters)
          ? (row.filters as Record<string, unknown>)
          : {},
      rowCount: row.row_count,
      fileName: row.file_name,
      fileSha256: row.file_sha256,
      status: row.status as ReportExportJobRecord['status'],
      errorMessage: row.error_message,
      createdBy: row.created_by,
      completedAt: new Date(row.completed_at),
      createdAt: new Date(row.created_at),
    }));
  }
}
