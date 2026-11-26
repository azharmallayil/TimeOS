import type { TypedSupabaseClient } from '@timeos/database';
import {
  ForbiddenError,
  PAYROLL_COMPLIANCE_DISCLAIMER,
  ValidationError,
  type AuthContext,
} from '@timeos/shared';
import type { AuditService } from '../audit/audit.service';
import type { WebhookDispatcherService } from '../integrations/webhook-dispatcher.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { SupabaseService } from '../supabase/supabase.service';
import { PayrollService } from './payroll.service';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const BRANCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_BRANCH_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const EMP_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

function makeAuth(role: 'admin' | 'branch' | 'employee'): AuthContext {
  return {
    user: {
      id: '10000000-0000-4000-8000-000000000001',
      email: `${role}@acme.test`,
      isActive: true,
      isPlatformAdmin: false,
    },
    profile: {
      id: '10000000-0000-4000-8000-000000000001',
      firstName: 'Samira',
      lastName: 'Khan',
      displayName: null,
      phone: null,
      avatarUrl: null,
      preferredLocale: 'en',
      preferredTimezone: 'Asia/Riyadh',
      defaultOrganizationId: ORG_ID,
    },
    activeOrganizationId: ORG_ID,
    activeMembership: {
      id: 'mem-1',
      organizationId: ORG_ID,
      organizationName: 'Acme Corp',
      organizationSlug: 'acme-corp',
      roleCode: role === 'admin' ? 'company_admin' : role === 'branch' ? 'branch_admin' : 'employee',
      roleName: role,
      hierarchyLevel: role === 'admin' ? 70 : role === 'branch' ? 60 : 10,
      branchScopeMode: role === 'branch' ? 'assigned' : 'all',
      branchIds: role === 'branch' ? [BRANCH_ID] : [],
      employeeId: EMP_ID,
      status: 'active',
      isActive: true,
      permissions:
        role === 'admin'
          ? ['organizations.manage', 'employees.manage', 'reports.read', 'attendance.read']
          : role === 'branch'
            ? ['employees.manage', 'reports.read', 'attendance.read']
            : ['organizations.read', 'attendance.read'],
    },
    memberships: [],
    permissions:
      role === 'admin'
        ? ['organizations.manage', 'employees.manage', 'reports.read', 'attendance.read']
        : role === 'branch'
          ? ['employees.manage', 'reports.read', 'attendance.read']
          : ['organizations.read', 'attendance.read'],
  };
}

function makePayrollSupabaseStub() {
  const periods: Array<Record<string, unknown>> = [];
  const summaries: Array<Record<string, unknown>> = [];

  const from = (table: string) => {
    const filters: Record<string, unknown> = {};
    let mode: 'select' | 'insert' | 'upsert' | 'update' = 'select';
    let payload: unknown = null;

    const exec = () => {
      if (table === 'payroll_policies') {
        return { data: [], error: null };
      }
      if (table === 'payroll_periods') {
        if (mode === 'insert') {
          const row = {
            id: 'per-1',
            ...(payload as Record<string, unknown>),
            employee_count: 0,
            total_payable_days: 0,
            total_overtime_hours: 0,
            digest_sha256: null,
            calculated_at: null,
            calculated_by: null,
            locked_at: null,
            locked_by: null,
            lock_note: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          periods.push(row);
          return { data: row, error: null };
        }
        if (mode === 'update') {
          const target = periods.find((p) => p.id === filters.id);
          if (target) Object.assign(target, payload, { updated_at: new Date().toISOString() });
          return { data: target ?? null, error: null };
        }
        if (filters.id) {
          return { data: periods.find((p) => p.id === filters.id) ?? null, error: null };
        }
        return { data: [...periods], error: null };
      }
      if (table === 'payroll_summaries') {
        if (mode === 'upsert') {
          const rows = Array.isArray(payload) ? payload : [payload];
          summaries.length = 0;
          for (let i = 0; i < rows.length; i += 1) {
            summaries.push({
              id: `sum-${i + 1}`,
              ...(rows[i] as Record<string, unknown>),
              employees: { employee_code: 'EMP-101', first_name: 'Samira', last_name: 'Khan' },
            });
          }
          return { data: [...summaries], error: null };
        }
        return { data: [...summaries], error: null };
      }
      if (table === 'employees') {
        return {
          data: [
            {
              id: EMP_ID,
              employee_code: 'EMP-101',
              first_name: 'Samira',
              last_name: 'Khan',
              branch_id: BRANCH_ID,
              department_id: null,
            },
          ],
          error: null,
        };
      }
      if (table === 'attendance_daily_summaries') {
        return {
          data: [
            {
              employee_id: EMP_ID,
              work_date: '2026-11-01',
              status: 'present',
              net_work_minutes: 540,
              overtime_minutes: 60,
              late_minutes: 10,
              early_leave_minutes: 0,
              is_holiday: false,
              is_weekly_off: false,
              applied_adjustment_ids: [],
            },
          ],
          error: null,
        };
      }
      if (table === 'attendance_rule_sets') {
        return { data: [{ is_default: true, weekly_off_days: [5, 6] }], error: null };
      }
      return { data: [], error: null };
    };

    const builder = {
      select: () => builder,
      insert: (data: unknown) => {
        mode = 'insert';
        payload = data;
        return builder;
      },
      upsert: (data: unknown) => {
        mode = 'upsert';
        payload = data;
        return builder;
      },
      update: (data: unknown) => {
        mode = 'update';
        payload = data;
        return builder;
      },
      eq: (col: string, val: unknown) => {
        filters[col] = val;
        return builder;
      },
      gte: () => builder,
      lte: () => builder,
      in: () => builder,
      or: () => builder,
      is: () => builder,
      order: () => builder,
      maybeSingle: async () => exec(),
      single: async () => exec(),
      then: (resolve: (v: unknown) => void) => resolve(exec()),
    };
    return builder;
  };

  return { from } as unknown as TypedSupabaseClient;
}

describe('PayrollService Preparation, Calculation & Locking Lifecycle', () => {
  const auditStub = { logAction: jest.fn(async () => undefined) } as unknown as AuditService;
  const supabaseStub = { hasAdminClient: () => false } as unknown as SupabaseService;
  const webhookStub = {
    dispatchEvent: jest.fn(async () => []),
  } as unknown as WebhookDispatcherService;
  const notifStub = {
    sendNotification: jest.fn(async () => []),
  } as unknown as NotificationsService;

  it('creates, calculates, locks period with disclaimer & digest, and blocks recalculation of locked period', async () => {
    const client = makePayrollSupabaseStub();
    const service = new PayrollService(auditStub, supabaseStub, webhookStub, notifStub);
    const admin = makeAuth('admin');

    const period = await service.createPeriod(client, admin, {
      periodCode: 'PAY-2026-11',
      label: 'November 2026 Prep',
      startDate: '2026-11-01',
      endDate: '2026-11-02',
    });

    expect(period.status).toBe('draft');
    expect(period.complianceDisclaimer).toBe(PAYROLL_COMPLIANCE_DISCLAIMER);

    // Draft period cannot be locked before calculation
    await expect(service.lockPeriod(client, admin, period.id, {})).rejects.toThrow(ValidationError);

    const calculated = await service.calculatePeriod(client, admin, period.id, {});
    expect(calculated.period.status).toBe('calculated');
    expect(calculated.period.digestSha256).toHaveLength(64);
    expect(calculated.summaries).toHaveLength(1);
    expect(calculated.summaries[0]?.overtimeHours).toBe(1);

    const locked = await service.lockPeriod(client, admin, period.id, { lockNote: 'Signoff' });
    expect(locked.status).toBe('locked');
    expect(locked.lockNote).toBe('Signoff');

    // Locked periods reject recalculation and duplicate locks
    await expect(service.calculatePeriod(client, admin, period.id, {})).rejects.toThrow(
      ForbiddenError,
    );
    await expect(service.lockPeriod(client, admin, period.id, {})).rejects.toThrow(ForbiddenError);
  });

  it('enforces RBAC and assigned branch isolation on payroll preparation actions', async () => {
    const client = makePayrollSupabaseStub();
    const service = new PayrollService(auditStub, supabaseStub, webhookStub, notifStub);
    const employee = makeAuth('employee');
    const branchAdmin = makeAuth('branch');

    await expect(
      service.createPeriod(client, employee, {
        periodCode: 'EMP-NO',
        label: 'Unauthorized',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      }),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      service.createPeriod(client, branchAdmin, {
        branchId: OTHER_BRANCH_ID,
        periodCode: 'OTHER-BRANCH',
        label: 'Cross Branch',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      }),
    ).rejects.toThrow(ForbiddenError);
  });
});
