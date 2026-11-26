import { describe, expect, it } from 'vitest';
import {
  PAYROLL_COMPLIANCE_DISCLAIMER,
  computePayrollSummaryForEmployee,
  type PayrollPolicyRecord,
} from '../index';

describe('Phase 7 Deterministic Payroll Preparation Calculator', () => {
  const defaultPolicy: PayrollPolicyRecord = {
    organizationId: 'org-1',
    branchId: null,
    name: 'Standard Monthly Prep',
    standardWorkingDaysPerMonth: 22,
    standardDailyHours: 8,
    lateGraceMinutes: 10,
    lateDeductionMultiplier: 1,
    earlyLeaveGraceMinutes: 5,
    earlyLeaveDeductionMultiplier: 1.5,
    overtimeMultiplier: 1.5,
    weekendOvertimeMultiplier: 2,
    deductUnpaidLeave: true,
    deductAbsences: true,
    countApprovedAdjustments: true,
    complianceDisclaimer: PAYROLL_COMPLIANCE_DISCLAIMER,
    isDefault: true,
  };

  it('computes working, present, absent, paid/unpaid leave, payable days, overtime, deductions, and adjustments', () => {
    // 2026-11-01 (Sun) .. 2026-11-07 (Sat); weekly off = Fri(5), Sat(6) -> 5 working days (Sun..Thu)
    // Holiday on 2026-11-03 (Tue) -> working days = 4, holidayPaidDays = 1
    const result = computePayrollSummaryForEmployee({
      startDate: '2026-11-01',
      endDate: '2026-11-07',
      weeklyOffDays: [5, 6],
      holidayDates: new Set(['2026-11-03']),
      dailySummaries: [
        {
          workDate: '2026-11-01', // present with 25m late, 90m OT
          status: 'late',
          netWorkMinutes: 570,
          overtimeMinutes: 90,
          lateMinutes: 25,
          earlyLeaveMinutes: 0,
          isHoliday: false,
          isWeeklyOff: false,
          appliedAdjustmentIds: [],
        },
        {
          workDate: '2026-11-02', // present with 15m early leave
          status: 'present',
          netWorkMinutes: 465,
          overtimeMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 15,
          isHoliday: false,
          isWeeklyOff: false,
          appliedAdjustmentIds: ['adj-1'],
        },
      ],
      approvedLeaves: [
        {
          startDate: '2026-11-04',
          endDate: '2026-11-04',
          isPaid: true,
          isHalfDay: false,
          status: 'approved',
        },
        {
          startDate: '2026-11-05',
          endDate: '2026-11-05',
          isPaid: false,
          isHalfDay: false,
          status: 'approved',
        },
      ],
      approvedAdjustments: [
        {
          id: 'adj-1',
          status: 'approved',
          adjustmentType: 'add_punch',
          adjustmentPayload: { minutesDelta: 30 },
        },
      ],
      policy: defaultPolicy,
    });

    expect(result.workingDays).toBe(4);
    expect(result.presentDays).toBe(2);
    expect(result.paidLeaveDays).toBe(1);
    expect(result.unpaidLeaveDays).toBe(1);
    expect(result.absentDays).toBe(0);
    // 4 working + 1 holidayPaid - 1 unpaid leave = 4 payable days
    expect(result.payableDays).toBe(4);
    expect(result.overtimeMinutes).toBe(90);
    expect(result.overtimeHours).toBe(1.5);
    // Late: 25m - 10m grace = 15m * 1 = 15
    expect(result.lateDeductionMinutes).toBe(15);
    // Early: 15m - 5m grace = 10m * 1.5 = 15
    expect(result.earlyDeductionMinutes).toBe(15);
    expect(result.approvedAdjustmentCount).toBe(1);
    expect(result.adjustmentMinutes).toBe(30);
    expect(PAYROLL_COMPLIANCE_DISCLAIMER).toContain('not a certified Saudi labor');
  });
});
