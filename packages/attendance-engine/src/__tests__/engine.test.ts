import { describe, expect, it } from 'vitest';
import {
  AttendanceSource,
  DailyAttendanceStatus,
  type AttendanceRuleSet,
} from '@timeos/shared';
import {
  calculateAttendancePeriod,
  localDateTimeToUtc,
  normalizeRawPunches,
  toZonedWallClock,
  type EngineAttendanceAdjustment,
  type EngineAttendanceEvent,
  type EngineEmployeeProfile,
  type RawPunchInput,
} from '../index';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const BRANCH_RYD = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BRANCH_NYC = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const EMP_1 = 'e1111111-1111-4111-8111-111111111111';
const EMP_NYC = 'e2222222-2222-4222-8222-222222222222';
const DEVICE_1 = 'd1111111-1111-4111-8111-111111111111';
const USER_HR = 'u1111111-1111-4111-8111-111111111111';

function makeEmployee(overrides: Partial<EngineEmployeeProfile> = {}): EngineEmployeeProfile {
  return {
    id: EMP_1,
    organizationId: ORG_ID,
    branchId: BRANCH_RYD,
    departmentId: null,
    employeeCode: 'E1001',
    fullName: 'Sara Al-Mansoor',
    timezone: 'Asia/Riyadh',
    status: 'active',
    hireDate: '2026-01-01',
    terminationDate: null,
    isActive: true,
    ...overrides,
  };
}

function makeRuleSet(overrides: Partial<AttendanceRuleSet> = {}): AttendanceRuleSet {
  const baseDate = new Date('2026-01-01T00:00:00Z');
  return {
    id: 'r1111111-1111-4111-8111-111111111111',
    organizationId: ORG_ID,
    name: 'Standard Fixed Day',
    code: 'STD-DAY',
    description: null,
    scopeType: 'organization',
    branchId: null,
    departmentId: null,
    employeeId: null,
    shiftType: 'fixed',
    priority: 100,
    isDefault: true,
    isActive: true,
    effectiveFrom: null,
    effectiveTo: null,
    timezone: null,
    punchClassificationMode: 'hybrid',
    dedupWindowSeconds: 60,
    delayedSyncThresholdSeconds: 300,
    lateGraceMinutes: 15,
    earlyLeaveGraceMinutes: 10,
    graceDeductionMode: 'excess_only',
    roundingMode: 'none',
    roundingIntervalMinutes: 15,
    roundPunches: false,
    roundWorkMinutes: false,
    roundOvertimeMinutes: true,
    breakMode: 'unpaid_punched',
    autoDeductBreakMinutes: 0,
    autoDeductAfterMinutes: 360,
    halfDayThresholdMinutes: 240,
    minPresentMinutes: 60,
    overtimeEnabled: true,
    overtimeThresholdMinutes: 480,
    overtimeGraceMinutes: 15,
    holidayWorkAsOvertime: true,
    weeklyOffWorkAsOvertime: true,
    weeklyOffDays: [5, 6], // Fri & Sat
    scheduleBlocks: [
      {
        label: 'Day Shift',
        startTime: '09:00',
        endTime: '17:00',
        isOvernight: false,
        targetMinutes: 480,
        preShiftWindowMinutes: 180,
        postShiftWindowMinutes: 240,
      },
    ],
    rotationAnchorDate: null,
    rotationCycle: [],
    holidays: [],
    createdBy: null,
    createdAt: baseDate,
    updatedAt: baseDate,
    ...overrides,
  };
}

function makeEvent(overrides: Partial<EngineAttendanceEvent> & { id: string; occurredAtUtc: Date }): EngineAttendanceEvent {
  return {
    organizationId: ORG_ID,
    branchId: BRANCH_RYD,
    employeeId: EMP_1,
    deviceId: DEVICE_1,
    rawTransactionId: null,
    eventSource: AttendanceSource.DEVICE,
    verificationMode: 'face',
    serverReceivedAtUtc: overrides.occurredAtUtc,
    deviceLocalTimestamp: null,
    deviceTimezone: 'Asia/Riyadh',
    deviceTimezoneOffset: '+03:00',
    employeeTimezone: 'Asia/Riyadh',
    employeeLocalDate: toZonedWallClock(overrides.occurredAtUtc, 'Asia/Riyadh').isoDate,
    deviceDirection: 'check_in',
    classifiedDirection: 'in',
    isDuplicate: false,
    syncDelaySeconds: 0,
    ...overrides,
  };
}

describe('@timeos/attendance-engine', () => {
  it('maps employees, preserves local timestamps + offsets, detects rapid duplicates without discarding raw punches, and flags delayed sync', () => {
    const rawPunches: RawPunchInput[] = [
      {
        rawTransactionId: 'raw-1',
        organizationId: ORG_ID,
        deviceId: DEVICE_1,
        branchId: BRANCH_RYD,
        employeeId: null,
        employeeDeviceIdentifier: 'PIN-101',
        deviceTimestampRaw: '2026-11-24 09:00:00',
        deviceTimestampUtc: new Date('2026-11-24T06:00:00Z'),
        deviceTimezone: 'Asia/Riyadh',
        deviceTimezoneOffset: null,
        serverReceivedAtUtc: new Date('2026-11-24T06:12:00Z'), // 720s delay
        punchType: 'check_in',
        verificationMode: 'face',
        deviceTransactionId: 'tx-1',
        payloadHash: 'hash-1',
        rawPayload: { pin: 'PIN-101' },
      },
      {
        rawTransactionId: 'raw-2',
        organizationId: ORG_ID,
        deviceId: DEVICE_1,
        branchId: BRANCH_RYD,
        employeeId: null,
        employeeDeviceIdentifier: 'PIN-101',
        deviceTimestampRaw: '2026-11-24 09:00:35', // 35s later -> duplicate within 60s window
        deviceTimestampUtc: new Date('2026-11-24T06:00:35Z'),
        deviceTimezone: 'Asia/Riyadh',
        deviceTimezoneOffset: null,
        serverReceivedAtUtc: new Date('2026-11-24T06:00:38Z'),
        punchType: 'check_in',
        verificationMode: 'face',
        deviceTransactionId: 'tx-2',
        payloadHash: 'hash-2',
        rawPayload: { pin: 'PIN-101' },
      },
      {
        rawTransactionId: 'raw-3',
        organizationId: ORG_ID,
        deviceId: DEVICE_1,
        branchId: BRANCH_RYD,
        employeeId: null,
        employeeDeviceIdentifier: 'PIN-UNKNOWN',
        deviceTimestampRaw: '2026-11-24 09:05:00',
        deviceTimestampUtc: new Date('2026-11-24T06:05:00Z'),
        deviceTimezone: 'Asia/Riyadh',
        deviceTimezoneOffset: null,
        serverReceivedAtUtc: new Date('2026-11-24T06:05:01Z'),
        punchType: 'check_in',
        verificationMode: 'fingerprint',
        deviceTransactionId: 'tx-3',
        payloadHash: 'hash-3',
        rawPayload: { pin: 'PIN-UNKNOWN' },
      },
    ];

    const normalized = normalizeRawPunches({
      rawPunches,
      employees: [makeEmployee()],
      deviceMappings: [
        { deviceId: DEVICE_1, employeeDeviceIdentifier: 'PIN-101', employeeId: EMP_1 },
      ],
      branchTimezones: { [BRANCH_RYD]: 'Asia/Riyadh' },
      organizationTimezone: 'UTC',
      dedupWindowSeconds: 60,
      delayedSyncThresholdSeconds: 300,
    });

    expect(normalized).toHaveLength(3);
    expect(normalized[0]!.employeeId).toBe(EMP_1);
    expect(normalized[0]!.deviceTimezoneOffset).toBe('+03:00');
    expect(normalized[0]!.employeeLocalDate).toBe('2026-11-24');
    expect(normalized[0]!.isDuplicate).toBe(false);
    expect(normalized[0]!.isDelayedSync).toBe(true);
    expect(normalized[0]!.syncDelaySeconds).toBe(720);

    expect(normalized[1]!.isDuplicate).toBe(true);
    expect(normalized[1]!.duplicateOfRawTransactionId).toBe('raw-1');
    expect(normalized[1]!.classifiedDirection).toBe('ignored_duplicate');

    expect(normalized[2]!.employeeId).toBeNull();
    expect(normalized[2]!.isUnmappedEmployee).toBe(true);
  });

  it('does NOT assume single OUT punch or end-of-shift punch is IN; detects missing_in cleanly', () => {
    // Case A: device explicitly marks punch as check_out (forgot to punch in)
    const explicitOutOnly = calculateAttendancePeriod({
      organizationId: ORG_ID,
      periodStart: '2026-11-24',
      periodEnd: '2026-11-24',
      referenceNowUtc: new Date('2026-11-25T00:00:00Z'),
      fallbackOrganizationTimezone: 'Asia/Riyadh',
      branchTimezones: { [BRANCH_RYD]: 'Asia/Riyadh' },
      employees: [makeEmployee()],
      ruleSets: [makeRuleSet()],
      events: [
        makeEvent({
          id: 'ev-out-only',
          occurredAtUtc: new Date('2026-11-24T14:00:00Z'), // 17:00 Riyadh
          deviceDirection: 'check_out',
          classifiedDirection: 'out',
        }),
      ],
      adjustments: [],
    });

    const summaryA = explicitOutOnly.summaries[0]!;
    expect(summaryA.firstInUtc).toBeNull();
    expect(summaryA.lastOutUtc?.toISOString()).toBe('2026-11-24T14:00:00.000Z');
    expect(summaryA.status).toBe(DailyAttendanceStatus.INCOMPLETE);
    expect(summaryA.exceptions.some((e) => e.exceptionType === 'missing_in')).toBe(true);

    // Case B: single punch with 'unknown' direction arriving at 17:05 under scheduled_window mode -> classified OUT, NOT IN
    const unknownNearEnd = calculateAttendancePeriod({
      organizationId: ORG_ID,
      periodStart: '2026-11-24',
      periodEnd: '2026-11-24',
      referenceNowUtc: new Date('2026-11-25T00:00:00Z'),
      fallbackOrganizationTimezone: 'Asia/Riyadh',
      branchTimezones: { [BRANCH_RYD]: 'Asia/Riyadh' },
      employees: [makeEmployee()],
      ruleSets: [makeRuleSet({ punchClassificationMode: 'scheduled_window' })],
      events: [
        makeEvent({
          id: 'ev-unknown-late',
          occurredAtUtc: new Date('2026-11-24T14:05:00Z'), // 17:05 Riyadh
          deviceDirection: 'unknown',
          classifiedDirection: 'unknown',
        }),
      ],
      adjustments: [],
    });

    const summaryB = unknownNearEnd.summaries[0]!;
    expect(summaryB.firstInUtc).toBeNull();
    expect(summaryB.lastOutLocal).toBe('2026-11-24 17:05:00');
    expect(summaryB.status).toBe(DailyAttendanceStatus.INCOMPLETE);
    expect(summaryB.exceptions.some((e) => e.exceptionType === 'missing_in')).toBe(true);
  });

  it('handles missed OUT punch (marks incomplete + missing_out without fabricating checkout)', () => {
    const res = calculateAttendancePeriod({
      organizationId: ORG_ID,
      periodStart: '2026-11-24',
      periodEnd: '2026-11-24',
      referenceNowUtc: new Date('2026-11-25T00:00:00Z'),
      fallbackOrganizationTimezone: 'Asia/Riyadh',
      branchTimezones: {},
      employees: [makeEmployee()],
      ruleSets: [makeRuleSet()],
      events: [
        makeEvent({
          id: 'ev-in-only',
          occurredAtUtc: new Date('2026-11-24T06:00:00Z'), // 09:00 Riyadh
          deviceDirection: 'check_in',
          classifiedDirection: 'in',
        }),
      ],
      adjustments: [],
    });

    const s = res.summaries[0]!;
    expect(s.firstInLocal).toBe('2026-11-24 09:00:00');
    expect(s.lastOutUtc).toBeNull();
    expect(s.netWorkMinutes).toBe(0);
    expect(s.status).toBe(DailyAttendanceStatus.INCOMPLETE);
    expect(s.exceptions.some((e) => e.exceptionType === 'missing_out')).toBe(true);
  });

  it('calculates overnight shifts across midnight and assigns checkout on Day+1 back to Day D', () => {
    const overnightRule = makeRuleSet({
      shiftType: 'overnight',
      weeklyOffDays: [5, 6],
      roundingMode: 'nearest',
      roundingIntervalMinutes: 15,
      roundOvertimeMinutes: true,
      scheduleBlocks: [
        {
          label: 'Night Watch',
          startTime: '22:00',
          endTime: '06:00',
          isOvernight: true,
          targetMinutes: 480,
          preShiftWindowMinutes: 180,
          postShiftWindowMinutes: 240,
        },
      ],
    });

    const res = calculateAttendancePeriod({
      organizationId: ORG_ID,
      periodStart: '2026-11-24',
      periodEnd: '2026-11-25',
      referenceNowUtc: new Date('2026-11-26T00:00:00Z'),
      fallbackOrganizationTimezone: 'Asia/Riyadh',
      branchTimezones: {},
      employees: [makeEmployee()],
      ruleSets: [overnightRule],
      events: [
        makeEvent({
          id: 'night-in',
          occurredAtUtc: new Date('2026-11-24T18:55:00Z'), // 21:55 Riyadh
          deviceDirection: 'check_in',
          classifiedDirection: 'in',
        }),
        makeEvent({
          id: 'night-out',
          occurredAtUtc: new Date('2026-11-25T03:35:00Z'), // 06:35 Riyadh next day (+30m OT)
          deviceDirection: 'check_out',
          classifiedDirection: 'out',
        }),
      ],
      adjustments: [],
    });

    const day24 = res.summaries.find((s) => s.workDate === '2026-11-24')!;
    expect(day24.firstInLocal).toBe('2026-11-24 21:55:00');
    expect(day24.lastOutLocal).toBe('2026-11-25 06:35:00');
    expect(day24.netWorkMinutes).toBe(520); // 8h40m elapsed
    expect(day24.overtimeMinutes).toBe(45); // 40m above 480 rounded nearest 15m -> 45m
    expect(day24.status).toBe(DailyAttendanceStatus.PRESENT);
  });

  it('handles DST spring-forward and fall-back transitions accurately in employee assigned timezone', () => {
    // 2026-03-08 is US DST spring forward (America/New_York: 02:00 jumps to 03:00 -> 23h day)
    // 2026-11-01 is US DST fall back (America/New_York: 01:00 repeats -> 25h day)
    const nyEmployee = makeEmployee({
      id: EMP_NYC,
      branchId: BRANCH_NYC,
      timezone: 'America/New_York',
      employeeCode: 'E-NYC',
    });

    const nyOvernightRule = makeRuleSet({
      id: 'r-nyc',
      scopeType: 'branch',
      branchId: BRANCH_NYC,
      shiftType: 'overnight',
      weeklyOffDays: [],
      overtimeEnabled: false,
      scheduleBlocks: [
        {
          label: 'NYC Night',
          startTime: '22:00',
          endTime: '06:00',
          isOvernight: true,
          preShiftWindowMinutes: 120,
          postShiftWindowMinutes: 180,
        },
      ],
    });

    // Spring-forward overnight: Sat 2026-03-07 22:00 EST -> Sun 2026-03-08 06:00 EDT = 7 real hours (420m)
    const springIn = localDateTimeToUtc('2026-03-07', '22:00', 'America/New_York');
    const springOut = localDateTimeToUtc('2026-03-08', '06:00', 'America/New_York');
    expect(springIn.offsetString).toBe('-05:00');
    expect(springOut.offsetString).toBe('-04:00');

    const springRes = calculateAttendancePeriod({
      organizationId: ORG_ID,
      periodStart: '2026-03-07',
      periodEnd: '2026-03-07',
      referenceNowUtc: new Date('2026-03-09T00:00:00Z'),
      fallbackOrganizationTimezone: 'UTC',
      branchTimezones: { [BRANCH_NYC]: 'America/New_York' },
      employees: [nyEmployee],
      ruleSets: [nyOvernightRule],
      events: [
        makeEvent({
          id: 'spring-in',
          employeeId: EMP_NYC,
          branchId: BRANCH_NYC,
          occurredAtUtc: springIn.utcDate,
          deviceTimezone: 'America/New_York',
          employeeTimezone: 'America/New_York',
          employeeLocalDate: '2026-03-07',
          deviceDirection: 'check_in',
          classifiedDirection: 'in',
        }),
        makeEvent({
          id: 'spring-out',
          employeeId: EMP_NYC,
          branchId: BRANCH_NYC,
          occurredAtUtc: springOut.utcDate,
          deviceTimezone: 'America/New_York',
          employeeTimezone: 'America/New_York',
          employeeLocalDate: '2026-03-08',
          deviceDirection: 'check_out',
          classifiedDirection: 'out',
        }),
      ],
      adjustments: [],
    });

    expect(springRes.summaries[0]!.netWorkMinutes).toBe(420);
    expect(springRes.summaries[0]!.firstInOffset).toBe('-05:00');
    expect(springRes.summaries[0]!.lastOutOffset).toBe('-04:00');

    // Fall-back overnight: Sat 2026-10-31 22:00 EDT -> Sun 2026-11-01 06:00 EST = 9 real hours (540m)
    const fallIn = localDateTimeToUtc('2026-10-31', '22:00', 'America/New_York');
    const fallOut = localDateTimeToUtc('2026-11-01', '06:00', 'America/New_York');
    expect(fallIn.offsetString).toBe('-04:00');
    expect(fallOut.offsetString).toBe('-05:00');

    const fallRes = calculateAttendancePeriod({
      organizationId: ORG_ID,
      periodStart: '2026-10-31',
      periodEnd: '2026-10-31',
      referenceNowUtc: new Date('2026-11-02T00:00:00Z'),
      fallbackOrganizationTimezone: 'UTC',
      branchTimezones: { [BRANCH_NYC]: 'America/New_York' },
      employees: [nyEmployee],
      ruleSets: [nyOvernightRule],
      events: [
        makeEvent({
          id: 'fall-in',
          employeeId: EMP_NYC,
          branchId: BRANCH_NYC,
          occurredAtUtc: fallIn.utcDate,
          deviceTimezone: 'America/New_York',
          employeeTimezone: 'America/New_York',
          employeeLocalDate: '2026-10-31',
          deviceDirection: 'check_in',
          classifiedDirection: 'in',
        }),
        makeEvent({
          id: 'fall-out',
          employeeId: EMP_NYC,
          branchId: BRANCH_NYC,
          occurredAtUtc: fallOut.utcDate,
          deviceTimezone: 'America/New_York',
          employeeTimezone: 'America/New_York',
          employeeLocalDate: '2026-11-01',
          deviceDirection: 'check_out',
          classifiedDirection: 'out',
        }),
      ],
      adjustments: [],
    });

    expect(fallRes.summaries[0]!.netWorkMinutes).toBe(540);
  });

  it('evaluates late arrival, early departure, grace periods, breaks, rounding, and half-day thresholds', () => {
    const policy = makeRuleSet({
      lateGraceMinutes: 10,
      earlyLeaveGraceMinutes: 10,
      graceDeductionMode: 'full_after_grace',
      roundingMode: 'nearest',
      roundingIntervalMinutes: 15,
      roundWorkMinutes: true,
      halfDayThresholdMinutes: 240,
      breakMode: 'unpaid_punched',
    });

    // Day 1: 09:20 IN (20m late > 10m grace), break 12:00-12:30 (30m unpaid), 16:40 OUT (20m early > 10m grace)
    // Gross = 440m (09:20 -> 16:40), Break overlap = 30m -> Net = 410m -> nearest 15m = 405m
    const res = calculateAttendancePeriod({
      organizationId: ORG_ID,
      periodStart: '2026-11-23',
      periodEnd: '2026-11-24',
      referenceNowUtc: new Date('2026-11-26T00:00:00Z'),
      fallbackOrganizationTimezone: 'Asia/Riyadh',
      branchTimezones: {},
      employees: [makeEmployee()],
      ruleSets: [policy],
      events: [
        makeEvent({ id: 'd1-in', occurredAtUtc: new Date('2026-11-23T06:20:00Z'), deviceDirection: 'check_in', classifiedDirection: 'in' }),
        makeEvent({ id: 'd1-b1', occurredAtUtc: new Date('2026-11-23T09:00:00Z'), deviceDirection: 'break_out', classifiedDirection: 'break_start' }),
        makeEvent({ id: 'd1-b2', occurredAtUtc: new Date('2026-11-23T09:30:00Z'), deviceDirection: 'break_in', classifiedDirection: 'break_end' }),
        makeEvent({ id: 'd1-out', occurredAtUtc: new Date('2026-11-23T13:40:00Z'), deviceDirection: 'check_out', classifiedDirection: 'out' }),
        // Day 2: worked 09:00 -> 12:15 (195m < 240m half-day threshold)
        makeEvent({ id: 'd2-in', occurredAtUtc: new Date('2026-11-24T06:00:00Z'), deviceDirection: 'check_in', classifiedDirection: 'in' }),
        makeEvent({ id: 'd2-out', occurredAtUtc: new Date('2026-11-24T09:15:00Z'), deviceDirection: 'check_out', classifiedDirection: 'out' }),
      ],
      adjustments: [],
    });

    const d23 = res.summaries.find((s) => s.workDate === '2026-11-23')!;
    expect(d23.lateMinutes).toBe(20);
    expect(d23.earlyLeaveMinutes).toBe(20);
    expect(d23.breakMinutes).toBe(30);
    expect(d23.grossWorkMinutes).toBe(440);
    expect(d23.netWorkMinutes).toBe(405);
    expect(d23.status).toBe(DailyAttendanceStatus.LATE);

    const d24 = res.summaries.find((s) => s.workDate === '2026-11-24')!;
    expect(d24.netWorkMinutes).toBe(195);
    expect(d24.status).toBe(DailyAttendanceStatus.HALF_DAY);
  });

  it('supports flexible shifts, split shifts, rotational shifts, public holidays, weekly offs, and branch/employee policy precedence', () => {
    const rotationalEmpPolicy = makeRuleSet({
      id: 'r-emp',
      scopeType: 'employee',
      employeeId: EMP_1,
      shiftType: 'rotational',
      rotationAnchorDate: '2026-11-22', // Sunday
      weeklyOffDays: [],
      holidays: [
        { date: '2026-11-25', name: 'Founder Day', scope: 'company', paid: true },
      ],
      holidayWorkAsOvertime: true,
      rotationCycle: [
        {
          dayIndex: 0,
          label: 'Morning',
          isOffDay: false,
          blocks: [{ label: 'Morning', startTime: '08:00', endTime: '16:00', isOvernight: false }],
        },
        {
          dayIndex: 1,
          label: 'Split',
          isOffDay: false,
          blocks: [
            { label: 'Split AM', startTime: '08:00', endTime: '12:00', isOvernight: false },
            { label: 'Split PM', startTime: '16:00', endTime: '20:00', isOvernight: false },
          ],
        },
        {
          dayIndex: 2,
          label: 'Off Day',
          isOffDay: true,
          blocks: [],
        },
        {
          dayIndex: 3,
          label: 'Standard',
          isOffDay: false,
          blocks: [{ label: 'Standard', startTime: '09:00', endTime: '17:00', isOvernight: false }],
        },
      ],
    });

    const orgFallback = makeRuleSet({ id: 'r-org', scopeType: 'organization' });

    const res = calculateAttendancePeriod({
      organizationId: ORG_ID,
      periodStart: '2026-11-22',
      periodEnd: '2026-11-25',
      referenceNowUtc: new Date('2026-11-26T00:00:00Z'),
      fallbackOrganizationTimezone: 'Asia/Riyadh',
      branchTimezones: {},
      employees: [makeEmployee()],
      ruleSets: [orgFallback, rotationalEmpPolicy],
      events: [
        // 2026-11-23: split shift (both sessions)
        makeEvent({ id: 'sp-1', occurredAtUtc: new Date('2026-11-23T05:00:00Z'), deviceDirection: 'check_in', classifiedDirection: 'in' }),
        makeEvent({ id: 'sp-2', occurredAtUtc: new Date('2026-11-23T09:00:00Z'), deviceDirection: 'check_out', classifiedDirection: 'out' }),
        makeEvent({ id: 'sp-3', occurredAtUtc: new Date('2026-11-23T13:00:00Z'), deviceDirection: 'check_in', classifiedDirection: 'in' }),
        makeEvent({ id: 'sp-4', occurredAtUtc: new Date('2026-11-23T17:00:00Z'), deviceDirection: 'check_out', classifiedDirection: 'out' }),
        // 2026-11-25: holiday overtime 2 hours
        makeEvent({ id: 'hol-1', occurredAtUtc: new Date('2026-11-25T07:00:00Z'), deviceDirection: 'check_in', classifiedDirection: 'in' }),
        makeEvent({ id: 'hol-2', occurredAtUtc: new Date('2026-11-25T09:00:00Z'), deviceDirection: 'check_out', classifiedDirection: 'out' }),
      ],
      adjustments: [],
    });

    const d22 = res.summaries.find((s) => s.workDate === '2026-11-22')!;
    expect(d22.ruleSetId).toBe('r-emp'); // employee policy overrides org policy
    expect(d22.status).toBe(DailyAttendanceStatus.ABSENT); // missed scheduled shift

    const d23 = res.summaries.find((s) => s.workDate === '2026-11-23')!;
    expect(d23.netWorkMinutes).toBe(480);
    expect(d23.segments.filter((s) => s.segmentType === 'work')).toHaveLength(2);
    expect(d23.status).toBe(DailyAttendanceStatus.PRESENT);

    const d24 = res.summaries.find((s) => s.workDate === '2026-11-24')!;
    expect(d24.isWeeklyOff).toBe(true);
    expect(d24.status).toBe(DailyAttendanceStatus.WEEKEND);

    const d25 = res.summaries.find((s) => s.workDate === '2026-11-25')!;
    expect(d25.isHoliday).toBe(true);
    expect(d25.holidayName).toBe('Founder Day');
    expect(d25.overtimeMinutes).toBe(120);

    // Verify flexible shift core hours & auto-deduct break
    const flexRule = makeRuleSet({
      id: 'r-flex',
      shiftType: 'flexible',
      weeklyOffDays: [],
      breakMode: 'auto_deduct',
      autoDeductBreakMinutes: 30,
      autoDeductAfterMinutes: 360,
      lateGraceMinutes: 5,
      scheduleBlocks: [
        {
          label: 'Flex Core',
          startTime: '07:00',
          endTime: '20:00',
          isOvernight: false,
          targetMinutes: 480,
          coreStartTime: '10:30',
          coreEndTime: '15:30',
        },
      ],
    });
    const flexRes = calculateAttendancePeriod({
      organizationId: ORG_ID,
      periodStart: '2026-11-24',
      periodEnd: '2026-11-24',
      referenceNowUtc: new Date('2026-11-25T00:00:00Z'),
      fallbackOrganizationTimezone: 'Asia/Riyadh',
      branchTimezones: {},
      employees: [makeEmployee()],
      ruleSets: [flexRule],
      events: [
        makeEvent({ id: 'fl-1', occurredAtUtc: new Date('2026-11-24T07:20:00Z'), deviceDirection: 'check_in', classifiedDirection: 'in' }), // 10:20 Riyadh (before 10:30 core start!)
        makeEvent({ id: 'fl-2', occurredAtUtc: new Date('2026-11-24T15:50:00Z'), deviceDirection: 'check_out', classifiedDirection: 'out' }), // 18:50 Riyadh -> 510m gross - 30m break = 480m
      ],
      adjustments: [],
    });
    expect(flexRes.summaries[0]!.lateMinutes).toBe(0);
    expect(flexRes.summaries[0]!.breakMinutes).toBe(30);
    expect(flexRes.summaries[0]!.netWorkMinutes).toBe(480);
    expect(flexRes.summaries[0]!.status).toBe(DailyAttendanceStatus.PRESENT);
  });

  it('applies auditable HR adjustments without mutating original events and produces identical digests on repeated runs', () => {
    const originalEvents = [
      makeEvent({
        id: 'ev-raw-1',
        occurredAtUtc: new Date('2026-11-24T06:00:00Z'), // 09:00 Riyadh
        deviceDirection: 'check_in',
        classifiedDirection: 'in',
      }),
      makeEvent({
        id: 'ev-raw-2',
        occurredAtUtc: new Date('2026-11-24T14:00:00Z'), // 17:00 Riyadh, wrongly tapped check_in at device
        deviceDirection: 'check_in',
        classifiedDirection: 'in',
      }),
    ];

    const adjustments: EngineAttendanceAdjustment[] = [
      {
        id: 'adj-reclassify-1',
        organizationId: ORG_ID,
        branchId: BRANCH_RYD,
        employeeId: EMP_1,
        targetEventId: 'ev-raw-2',
        targetExceptionId: null,
        workDate: '2026-11-24',
        adjustmentType: 'reclassify_punch',
        status: 'approved',
        reason: 'Employee mistakenly selected check_in button when leaving',
        adjustmentPayload: { newDirection: 'out' },
        createdAt: new Date('2026-11-24T15:00:00Z'),
      },
    ];

    const input = {
      organizationId: ORG_ID,
      periodStart: '2026-11-24',
      periodEnd: '2026-11-24',
      referenceNowUtc: new Date('2026-11-25T00:00:00Z'),
      fallbackOrganizationTimezone: 'Asia/Riyadh',
      branchTimezones: {},
      employees: [makeEmployee()],
      ruleSets: [makeRuleSet()],
      events: originalEvents,
      adjustments,
    };

    const run1 = calculateAttendancePeriod(input);
    const run2 = calculateAttendancePeriod(input);

    // Original event objects remained completely untouched
    expect(originalEvents[1]!.deviceDirection).toBe('check_in');
    expect(originalEvents[1]!.classifiedDirection).toBe('in');

    // Derived calculation applied adjustment cleanly
    expect(run1.summaries[0]!.netWorkMinutes).toBe(480);
    expect(run1.summaries[0]!.status).toBe(DailyAttendanceStatus.PRESENT);
    expect(run1.summaries[0]!.hasAdjustments).toBe(true);
    expect(run1.summaries[0]!.appliedAdjustmentIds).toEqual(['adj-reclassify-1']);

    // Determinism check: identical digests across runs
    expect(run1.inputDigest).toBe(run2.inputDigest);
    expect(run1.outputDigest).toBe(run2.outputDigest);
    expect(run1.ruleSnapshotHash).toBe(run2.ruleSnapshotHash);
    expect({ user: USER_HR }).toBeDefined();
  });
});
