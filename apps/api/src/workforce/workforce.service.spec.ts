import { ForbiddenError, type AuthContext, type RosterEntryRecord, type ShiftTemplateRecord } from '@timeos/shared';
import type { AuditService } from '../audit/audit.service';
import type { SupabaseService } from '../supabase/supabase.service';
import { buildOvertimeComparison, computeAvailableLeaveDays, LeaveOvertimeService } from './leave-overtime.service';
import { detectRosterConflicts, RosterService } from './roster.service';

describe('WorkforceModule Domain Logic & RBAC', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const emp1 = 'e1111111-1111-4111-8111-111111111111';
  const emp2 = 'e2222222-2222-4222-8222-222222222222';
  const tplNight = 't1111111-1111-4111-8111-111111111111';
  const tplMorning = 't2222222-2222-4222-8222-222222222222';

  it('detects insufficient rest gap (overnight to morning), leave conflicts, and understaffing cleanly', () => {
    const templates = new Map<string, ShiftTemplateRecord>([
      [
        tplNight,
        {
          id: tplNight,
          organizationId: orgId,
          branchId: null,
          ruleSetId: null,
          name: 'Night Watch',
          code: 'NIGHT',
          shiftType: 'overnight',
          colorHex: '#6366f1',
          startTime: '22:00',
          endTime: '06:00',
          isOvernight: true,
          breakMinutes: 0,
          paidBreak: false,
          graceLateMinutes: 15,
          graceEarlyMinutes: 10,
          scheduleBlocks: [],
          minStaffCount: 2,
          minRestHoursBefore: 8,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      [
        tplMorning,
        {
          id: tplMorning,
          organizationId: orgId,
          branchId: null,
          ruleSetId: null,
          name: 'Morning Shift',
          code: 'AM',
          shiftType: 'fixed',
          colorHex: '#10b981',
          startTime: '08:00',
          endTime: '16:00',
          isOvernight: false,
          breakMinutes: 0,
          paidBreak: false,
          graceLateMinutes: 15,
          graceEarlyMinutes: 10,
          scheduleBlocks: [],
          minStaffCount: 1,
          minRestHoursBefore: 8,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    ]);

    const entries: RosterEntryRecord[] = [
      {
        id: 'r1',
        organizationId: orgId,
        branchId: null,
        employeeId: emp1,
        employeeName: 'Tariq',
        rosterDate: '2026-12-01',
        shiftTemplateId: tplNight,
        shiftPatternId: null,
        ruleSetId: null,
        shiftName: 'Night Watch',
        startTime: '22:00',
        endTime: '06:00',
        isOvernight: true,
        isOffDay: false,
        status: 'scheduled',
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 'r2',
        organizationId: orgId,
        branchId: null,
        employeeId: emp1,
        employeeName: 'Tariq',
        rosterDate: '2026-12-02',
        shiftTemplateId: tplMorning,
        shiftPatternId: null,
        ruleSetId: null,
        shiftName: 'Morning Shift',
        startTime: '08:00', // ends 06:00, starts 08:00 -> only 2h rest (< 8h) + on leave!
        endTime: '16:00',
        isOvernight: false,
        isOffDay: false,
        status: 'scheduled',
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    const conflicts = detectRosterConflicts({
      entries,
      approvedLeaves: [{ employeeId: emp1, startDate: '2026-12-02', endDate: '2026-12-02' }],
      templatesById: templates,
    });

    expect(conflicts.some((c) => c.type === 'insufficient_rest')).toBe(true);
    expect(conflicts.some((c) => c.type === 'leave_conflict')).toBe(true);
    expect(conflicts.some((c) => c.type === 'understaffed')).toBe(true);
  });

  it('computes accurate leave balances and approved vs calculated overtime variances', () => {
    const avail = computeAvailableLeaveDays({
      entitled_days: 21,
      accrued_days: 1.75,
      carried_over_days: 3,
      adjusted_days: -0.5,
      used_days: 4,
      pending_days: 2,
    });
    expect(avail).toBe(19.25);

    const comparison = buildOvertimeComparison(
      [
        {
          employeeId: emp1,
          employeeCode: 'E1001',
          employeeName: 'Tariq',
          workDate: '2026-11-24',
          overtimeMinutes: 120,
        },
      ],
      [{ employeeId: emp1, workDate: '2026-11-24', approvedMinutes: 90 }],
    );
    expect(comparison).toHaveLength(1);
    expect(comparison[0]!.varianceMinutes).toBe(-30);
  });

  it('enforces self-service isolation on roster, leave, and shift swaps', async () => {
    const auditMock = { logAction: jest.fn() } as unknown as AuditService;
    const supaMock = { hasAdminClient: () => false } as unknown as SupabaseService;
    const rosterSvc = new RosterService(auditMock, supaMock);
    const leaveSvc = new LeaveOvertimeService(auditMock, supaMock);

    const empAuth: AuthContext = {
      user: { id: 'u1', email: 'emp@acme.test', isActive: true, isPlatformAdmin: false },
      profile: null,
      memberships: [],
      activeOrganizationId: orgId,
      activeMembership: {
        id: 'm1',
        organizationId: orgId,
        organizationName: 'Acme',
        organizationSlug: 'acme',
        roleCode: 'employee',
        roleName: 'Employee',
        hierarchyLevel: 10,
        branchScopeMode: 'all',
        branchIds: [],
        employeeId: emp1,
        status: 'active',
        isActive: true,
        permissions: ['organizations.read', 'attendance.read'],
      },
      permissions: ['organizations.read', 'attendance.read'],
    };

    await expect(
      rosterSvc.getRosterGrid({} as never, empAuth, {
        startDate: '2026-12-01',
        endDate: '2026-12-07',
        employeeId: emp2,
      }),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      leaveSvc.createLeaveRequest({} as never, empAuth, {
        employeeId: emp2,
        leaveTypeId: '11111111-1111-4111-8111-111111111111',
        startDate: '2026-12-01',
        endDate: '2026-12-02',
        isHalfDay: false,
        reason: 'Cross employee attempt',
      }),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      leaveSvc.getOvertimeComparison({} as never, empAuth, '2026-11-01', '2026-11-30'),
    ).rejects.toThrow(ForbiddenError);
  });
});
