import type { TypedSupabaseClient } from '@timeos/database';
import { ForbiddenError, type AuthContext } from '@timeos/shared';
import { AuditService } from '../audit/audit.service';
import type { SupabaseService } from '../supabase/supabase.service';
import { AttendanceService } from './attendance.service';

describe('AttendanceService', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const branchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const empSelf = 'e1111111-1111-4111-8111-111111111111';
  const empOther = 'e2222222-2222-4222-8222-222222222222';

  const makeService = () => {
    const auditMock = {
      logAction: jest.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;
    const supabaseMock = {
      hasAdminClient: jest.fn().mockReturnValue(false),
    } as unknown as SupabaseService;
    return { service: new AttendanceService(auditMock, supabaseMock), auditMock };
  };

  it('prevents an employee without employees.read or attendance.approve from viewing another employee summary or approving corrections', async () => {
    const { service } = makeService();
    const employeeAuth: AuthContext = {
      user: { id: 'u-1', email: 'emp@acme.test', isActive: true, isPlatformAdmin: false },
      profile: null,
      memberships: [],
      activeOrganizationId: orgId,
      activeMembership: {
        membershipId: 'm-1',
        organizationId: orgId,
        organizationName: 'Acme',
        organizationSlug: 'acme',
        roleId: 'role-emp',
        roleCode: 'employee',
        roleName: 'Employee',
        hierarchyLevel: 10,
        branchScopeMode: 'all',
        branchIds: [],
        employeeId: empSelf,
        isActive: true,
      },
      permissions: ['attendance.read'],
    };

    const dummySupabase = {} as TypedSupabaseClient;

    await expect(
      service.listDailySummaries(dummySupabase, employeeAuth, {
        employeeId: empOther,
        page: 1,
        limit: 25,
      }),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      service.createAdjustment(dummySupabase, employeeAuth, {
        employeeId: empOther,
        workDate: '2026-11-24',
        adjustmentType: 'add_punch',
        reason: 'Trying to modify another employee',
        adjustmentPayload: {},
      }),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      service.createAdjustment(dummySupabase, employeeAuth, {
        employeeId: empSelf,
        workDate: '2026-11-24',
        adjustmentType: 'add_punch',
        reason: 'Trying to self-approve',
        adjustmentPayload: {},
        autoApprove: true,
      }),
    ).rejects.toThrow(ForbiddenError);
  });

  it('rejects rule set queries for an unassigned branch when branchScopeMode is assigned', async () => {
    const { service } = makeService();
    const branchAdminAuth: AuthContext = {
      user: { id: 'u-2', email: 'ba@acme.test', isActive: true, isPlatformAdmin: false },
      profile: null,
      memberships: [],
      activeOrganizationId: orgId,
      activeMembership: {
        membershipId: 'm-2',
        organizationId: orgId,
        organizationName: 'Acme',
        organizationSlug: 'acme',
        roleId: 'role-ba',
        roleCode: 'branch_admin',
        roleName: 'Branch Admin',
        hierarchyLevel: 60,
        branchScopeMode: 'assigned',
        branchIds: [branchA],
        employeeId: null,
        isActive: true,
      },
      permissions: ['attendance.read', 'employees.read', 'attendance.approve'],
    };

    await expect(
      service.listDailySummaries({} as TypedSupabaseClient, branchAdminAuth, {
        branchId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        page: 1,
        limit: 25,
      }),
    ).rejects.toThrow(ForbiddenError);
  });
});
