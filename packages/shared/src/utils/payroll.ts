import type { PayrollPolicyRecord } from '../types/phase7';

export interface PayrollDailySummaryInput {
  workDate: string;
  status: string;
  netWorkMinutes: number;
  overtimeMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  isHoliday: boolean;
  isWeeklyOff: boolean;
  appliedAdjustmentIds: string[];
}

export interface PayrollLeaveInput {
  startDate: string;
  endDate: string;
  isPaid: boolean;
  isHalfDay: boolean;
  status: string;
}

export interface PayrollAdjustmentInput {
  id: string;
  status: string;
  adjustmentType: string;
  adjustmentPayload: Record<string, unknown>;
}

export interface ComputedPayrollSummary {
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
}

function enumerateIsoDates(startDate: string, endDate: string): string[] {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const startMs = Date.UTC(sy ?? 1970, (sm ?? 1) - 1, sd ?? 1);
  const endMs = Date.UTC(ey ?? 1970, (em ?? 1) - 1, ed ?? 1);
  if (endMs < startMs) return [];

  const days = Math.min(366, Math.floor((endMs - startMs) / 86_400_000) + 1);
  const out: string[] = [];
  for (let i = 0; i < days; i += 1) {
    out.push(new Date(startMs + i * 86_400_000).toISOString().slice(0, 10));
  }
  return out;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Computes deterministic attendance-derived payroll preparation metrics for a single employee.
 * Clearly distinguishes working days, present days, absent days, paid/unpaid leave,
 * overtime hours, late & early-departure deductions, and approved HR adjustments.
 */
export function computePayrollSummaryForEmployee(input: {
  startDate: string;
  endDate: string;
  weeklyOffDays: number[];
  holidayDates: Set<string>;
  dailySummaries: PayrollDailySummaryInput[];
  approvedLeaves: PayrollLeaveInput[];
  approvedAdjustments: PayrollAdjustmentInput[];
  policy: PayrollPolicyRecord;
}): ComputedPayrollSummary {
  const {
    startDate,
    endDate,
    weeklyOffDays,
    holidayDates,
    dailySummaries,
    approvedLeaves,
    approvedAdjustments,
    policy,
  } = input;

  const dates = enumerateIsoDates(startDate, endDate);
  const summaryByDate = new Map(dailySummaries.map((s) => [s.workDate, s]));
  const offSet = new Set(weeklyOffDays);

  let workingDays = 0;
  let presentDays = 0;
  let absentDays = 0;
  let paidLeaveDays = 0;
  let unpaidLeaveDays = 0;
  let holidayPaidDays = 0;
  let regularMinutes = 0;
  let overtimeMinutes = 0;
  let lateMinutes = 0;
  let lateDeductionMinutes = 0;
  let earlyLeaveMinutes = 0;
  let earlyDeductionMinutes = 0;
  const notes: string[] = [];

  for (const dateIso of dates) {
    const dayOfWeek = new Date(`${dateIso}T00:00:00Z`).getUTCDay();
    const isWeeklyOff = offSet.has(dayOfWeek);
    const isHoliday = holidayDates.has(dateIso);
    const daily = summaryByDate.get(dateIso);

    if (!isWeeklyOff && !isHoliday) {
      workingDays += 1;
    }

    // Check approved leave overlapping dateIso
    const leaveForDay = approvedLeaves.find(
      (l) => l.status === 'approved' && l.startDate <= dateIso && l.endDate >= dateIso,
    );

    if (leaveForDay && !isWeeklyOff && !isHoliday) {
      const increment = leaveForDay.isHalfDay ? 0.5 : 1;
      if (leaveForDay.isPaid) {
        paidLeaveDays += increment;
      } else {
        unpaidLeaveDays += increment;
      }
      if (!leaveForDay.isHalfDay) {
        continue;
      }
    }

    if (daily) {
      const effectiveLate = Math.max(0, daily.lateMinutes - policy.lateGraceMinutes);
      const effectiveEarly = Math.max(0, daily.earlyLeaveMinutes - policy.earlyLeaveGraceMinutes);

      overtimeMinutes += daily.overtimeMinutes;
      regularMinutes += Math.max(0, daily.netWorkMinutes - daily.overtimeMinutes);
      lateMinutes += daily.lateMinutes;
      earlyLeaveMinutes += daily.earlyLeaveMinutes;
      lateDeductionMinutes += Math.round(effectiveLate * policy.lateDeductionMultiplier);
      earlyDeductionMinutes += Math.round(effectiveEarly * policy.earlyLeaveDeductionMultiplier);

      if (daily.status === 'present' || daily.status === 'late' || daily.status === 'incomplete') {
        presentDays += 1;
      } else if (daily.status === 'half_day') {
        presentDays += 0.5;
        if (!leaveForDay && !isWeeklyOff && !isHoliday) {
          absentDays += 0.5;
        }
      } else if (daily.status === 'absent') {
        if (!isWeeklyOff && !isHoliday && !leaveForDay) {
          absentDays += 1;
        }
      } else if (daily.status === 'on_leave' && !leaveForDay && !isWeeklyOff && !isHoliday) {
        paidLeaveDays += 1;
      } else if (daily.status === 'holiday' || isHoliday) {
        holidayPaidDays += 1;
      }
    } else if (isHoliday && !isWeeklyOff) {
      holidayPaidDays += 1;
    } else if (!isWeeklyOff && !leaveForDay) {
      absentDays += 1;
    }
  }

  let adjustmentMinutes = 0;
  if (policy.countApprovedAdjustments) {
    for (const adj of approvedAdjustments) {
      if (adj.status !== 'approved') continue;
      const deltaMin = Number(adj.adjustmentPayload?.minutesDelta ?? 0);
      if (!Number.isNaN(deltaMin) && deltaMin !== 0) {
        adjustmentMinutes += deltaMin;
      }
    }
  }

  const basePayable = workingDays + holidayPaidDays;
  const deductedDays =
    (policy.deductAbsences ? absentDays : 0) + (policy.deductUnpaidLeave ? unpaidLeaveDays : 0);
  const payableDays = Math.max(0, round2(basePayable - deductedDays));

  if (unpaidLeaveDays > 0) {
    notes.push(`${unpaidLeaveDays}d unpaid leave`);
  }
  if (absentDays > 0) {
    notes.push(`${absentDays}d absent`);
  }
  if (approvedAdjustments.length > 0) {
    notes.push(`${approvedAdjustments.length} approved adjustments`);
  }

  return {
    workingDays: round2(workingDays),
    presentDays: round2(presentDays),
    absentDays: round2(absentDays),
    paidLeaveDays: round2(paidLeaveDays),
    unpaidLeaveDays: round2(unpaidLeaveDays),
    payableDays,
    regularMinutes: Math.max(0, regularMinutes + adjustmentMinutes),
    overtimeMinutes,
    overtimeHours: round2(overtimeMinutes / 60),
    lateMinutes,
    lateDeductionMinutes,
    earlyLeaveMinutes,
    earlyDeductionMinutes,
    approvedAdjustmentCount: approvedAdjustments.filter((a) => a.status === 'approved').length,
    adjustmentMinutes,
    notes,
  };
}
