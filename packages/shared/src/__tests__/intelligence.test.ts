import { describe, expect, it } from 'vitest';
import {
  AI_PREDICTION_LABEL,
  computeWorkforceAnalytics,
  detectAttendanceAndPunchAnomalies,
  detectDuplicateIdentities,
  detectSuspiciousLocationPatterns,
  evaluateDocumentExpiryReminders,
  parseWorkforceQuestionIntent,
} from '../index';

describe('@timeos/shared Phase 8 Workforce Intelligence Engine', () => {
  const employees = [
    {
      id: 'emp-1',
      employeeCode: 'E1001',
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@acme.test',
      phone: '+966501112233',
      branchId: 'br-1',
      branchName: 'Riyadh HQ',
      isActive: true,
    },
    {
      id: 'emp-2',
      employeeCode: 'E1002',
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada.dup@acme.test',
      phone: '0501112233',
      branchId: 'br-2',
      branchName: 'Jeddah Hub',
      isActive: true,
    },
  ];

  it('detects attendance anomalies, unusual overtime spikes, and repeated missed punches', () => {
    const drafts = detectAttendanceAndPunchAnomalies({
      employees,
      periodStart: '2026-11-01',
      periodEnd: '2026-11-25',
      overtimeSpikeMinutesThreshold: 180,
      missedPunchThreshold: 2,
      summaries: [
        {
          employeeId: 'emp-1',
          branchId: 'br-1',
          workDate: '2026-11-01',
          status: 'absent',
          overtimeMinutes: 0,
          lateMinutes: 0,
          netWorkMinutes: 0,
          punchCount: 0,
          shiftLabel: 'Day',
          hasOpenException: false,
        },
        {
          employeeId: 'emp-1',
          branchId: 'br-1',
          workDate: '2026-11-02',
          status: 'absent',
          overtimeMinutes: 0,
          lateMinutes: 0,
          netWorkMinutes: 0,
          punchCount: 0,
          shiftLabel: 'Day',
          hasOpenException: false,
        },
        {
          employeeId: 'emp-1',
          branchId: 'br-1',
          workDate: '2026-11-03',
          status: 'absent',
          overtimeMinutes: 0,
          lateMinutes: 0,
          netWorkMinutes: 0,
          punchCount: 0,
          shiftLabel: 'Day',
          hasOpenException: false,
        },
        {
          employeeId: 'emp-1',
          branchId: 'br-1',
          workDate: '2026-11-04',
          status: 'incomplete',
          overtimeMinutes: 0,
          lateMinutes: 0,
          netWorkMinutes: 0,
          punchCount: 1,
          shiftLabel: 'Day',
          hasOpenException: true,
        },
        {
          employeeId: 'emp-1',
          branchId: 'br-1',
          workDate: '2026-11-05',
          status: 'incomplete',
          overtimeMinutes: 240,
          lateMinutes: 0,
          netWorkMinutes: 600,
          punchCount: 1,
          shiftLabel: 'Day',
          hasOpenException: true,
        },
      ],
    });

    const categories = drafts.map((d) => d.category);
    expect(categories).toContain('attendance_anomaly');
    expect(categories).toContain('repeated_missed_punch');
    expect(categories).toContain('unusual_overtime');
  });

  it('detects potential duplicate identities and suspicious mobile location patterns', () => {
    const dups = detectDuplicateIdentities({
      employees,
      periodStart: '2026-11-01',
      periodEnd: '2026-11-25',
    });
    expect(dups).toHaveLength(1);
    expect(dups[0]!.category).toBe('duplicate_identity');

    const locAlerts = detectSuspiciousLocationPatterns({
      employees,
      periodStart: '2026-11-01',
      periodEnd: '2026-11-25',
      mobileEvents: [
        {
          id: 'm1',
          employeeId: 'emp-1',
          branchId: 'br-1',
          mobileDeviceId: 'dev-shared',
          occurredAtUtc: '2026-11-25T08:00:00.000Z',
          latitude: 24.7136,
          longitude: 46.6753,
          verificationStatus: 'outside-geofence',
          locationName: null,
        },
        {
          id: 'm2',
          employeeId: 'emp-1',
          branchId: 'br-1',
          mobileDeviceId: 'dev-shared',
          occurredAtUtc: '2026-11-25T08:20:00.000Z',
          latitude: 21.4858,
          longitude: 39.1925,
          verificationStatus: 'outside-geofence',
          locationName: null,
        },
        {
          id: 'm3',
          employeeId: 'emp-2',
          branchId: 'br-2',
          mobileDeviceId: 'dev-shared',
          occurredAtUtc: '2026-11-25T08:25:00.000Z',
          latitude: 21.4858,
          longitude: 39.1925,
          verificationStatus: 'verified',
          locationName: null,
        },
      ],
    });

    expect(locAlerts.some((a) => a.title.includes('Impossible mobile travel jump'))).toBe(true);
    expect(locAlerts.some((a) => a.title.includes('Shared mobile device'))).toBe(true);
  });

  it('computes branch comparison, shift recommendations with prediction labels, doc expiry, and NL intents', () => {
    const analytics = computeWorkforceAnalytics({
      branches: [
        { id: 'br-1', name: 'Riyadh HQ', code: 'RUH' },
        { id: 'br-2', name: 'Jeddah Hub', code: 'JED' },
      ],
      employees,
      summaries: [
        {
          employeeId: 'emp-1',
          branchId: 'br-1',
          workDate: '2026-11-20',
          status: 'present',
          overtimeMinutes: 60,
          lateMinutes: 0,
          netWorkMinutes: 480,
          punchCount: 2,
          shiftLabel: 'Morning',
          hasOpenException: false,
        },
        {
          employeeId: 'emp-2',
          branchId: 'br-2',
          workDate: '2026-11-20',
          status: 'absent',
          overtimeMinutes: 0,
          lateMinutes: 0,
          netWorkMinutes: 0,
          punchCount: 0,
          shiftLabel: 'Morning',
          hasOpenException: false,
        },
      ],
      rosterEntries: [
        { branchId: 'br-1', rosterDate: '2026-11-20', shiftName: 'Morning', isOffDay: false },
        { branchId: 'br-2', rosterDate: '2026-11-20', shiftName: 'Morning', isOffDay: false },
      ],
      shiftTemplates: [{ branchId: null, name: 'Morning', minStaffCount: 2, isActive: true }],
      approvedOvertimeHoursTotal: 22,
      openExceptionsCount: 1,
      expiringDocumentsCount: 1,
      periodStart: '2026-11-01',
      periodEnd: '2026-11-25',
      dataScopeLabel: 'Organization-Wide',
    });

    expect(analytics.branchComparisons[0]!.branchCode).toBe('JED');
    expect(analytics.shiftRecommendations[0]!.isPrediction).toBe(true);
    expect(analytics.shiftRecommendations[0]!.label).toBe(AI_PREDICTION_LABEL);

    const { reminders } = evaluateDocumentExpiryReminders({
      employees,
      documents: [
        {
          id: 'doc-1',
          employeeId: 'emp-1',
          documentType: 'iqama',
          title: 'Residency ID',
          expiresOn: '2026-12-01',
          status: 'valid',
        },
      ],
      referenceDateIso: '2026-11-25',
      horizonDays: 30,
    });
    expect(reminders).toHaveLength(1);
    expect(reminders[0]!.urgency).toBe('critical_7d');

    expect(
      parseWorkforceQuestionIntent('Which branch had the highest absenteeism this month?').intent,
    ).toBe('highest_absenteeism_branch');
    const otIntent = parseWorkforceQuestionIntent(
      'Who has more than 20 hours of approved overtime?',
    );
    expect(otIntent.intent).toBe('approved_overtime_threshold');
    expect(otIntent.overtimeHoursThreshold).toBe(20);
    expect(parseWorkforceQuestionIntent('Show employees with repeated missed punches.').intent).toBe(
      'repeated_missed_punches',
    );
    expect(parseWorkforceQuestionIntent('Compare attendance across branches.').intent).toBe(
      'compare_branches',
    );
    expect(parseWorkforceQuestionIntent('Which employees have expiring documents?').intent).toBe(
      'expiring_documents',
    );
  });
});
