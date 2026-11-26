import { ConfigService } from '@nestjs/config';
import type { TypedSupabaseClient } from '@timeos/database';
import { ForbiddenError, type AuthContext } from '@timeos/shared';
import type { AuditService } from '../audit/audit.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { ReportsService } from '../reports/reports.service';
import type { SupabaseService } from '../supabase/supabase.service';
import { AiProviderService } from './ai-provider.service';
import { IntelligenceService } from './intelligence.service';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const BRANCH_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BRANCH_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const EMP_SELF = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const EMP_OTHER = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

function makeAuth(role: 'admin' | 'branch' | 'employee'): AuthContext {
  return {
    user: {
      id: `user-${role}`,
      email: `${role}@acme.test`,
      isActive: true,
      isPlatformAdmin: false,
    },
    profile: {
      id: `user-${role}`,
      firstName: 'Test',
      lastName: role,
      displayName: null,
      phone: null,
      avatarUrl: null,
      preferredLocale: 'en',
      preferredTimezone: 'UTC',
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
      branchIds: role === 'branch' ? [BRANCH_1] : [],
      employeeId: EMP_SELF,
      status: 'active',
      isActive: true,
      permissions:
        role === 'admin'
          ? ['organizations.manage', 'employees.manage', 'employees.read', 'reports.read', 'attendance.read', 'attendance.approve']
          : role === 'branch'
            ? ['employees.read', 'reports.read', 'attendance.read', 'attendance.approve']
            : ['organizations.read', 'attendance.read'],
    },
    memberships: [],
    permissions:
      role === 'admin'
        ? ['organizations.manage', 'employees.manage', 'employees.read', 'reports.read', 'attendance.read', 'attendance.approve']
        : role === 'branch'
          ? ['employees.read', 'reports.read', 'attendance.read', 'attendance.approve']
          : ['organizations.read', 'attendance.read'],
  };
}

function makeStubClient() {
  const insightsStore: Array<Record<string, unknown>> = [];
  const messagesStore: Array<Record<string, unknown>> = [];
  let providerConfig: Record<string, unknown> | null = {
    id: 'prov-1',
    organization_id: ORG_ID,
    provider_kind: 'ollama_local',
    display_name: 'Local Ollama',
    model_name: 'llama3.2:3b',
    endpoint_url: 'http://127.0.0.1:59999', // unreachable local port triggers fallback
    secret_ciphertext: null,
    is_enabled: true,
    use_deterministic_fallback: true,
    timeout_ms: 500,
    temperature: 0.1,
    updated_at: '2026-11-25T10:00:00.000Z',
  };

  const from = (table: string) => {
    const filters: Record<string, unknown> = {};
    const inFilters: Record<string, unknown[]> = {};
    let mode: 'select' | 'insert' | 'update' = 'select';
    let payload: unknown = null;

    const exec = () => {
      if (table === 'branches') {
        const rows = [
          { id: BRANCH_1, name: 'Riyadh HQ', code: 'RUH' },
          { id: BRANCH_2, name: 'Jeddah Hub', code: 'JED' },
        ];
        const allowed = inFilters.id as string[] | undefined;
        return {
          data: allowed ? rows.filter((r) => allowed.includes(r.id)) : rows,
          error: null,
        };
      }
      if (table === 'employees') {
        let rows = [
          {
            id: EMP_SELF,
            employee_code: 'E1001',
            first_name: 'Ada',
            last_name: 'Lovelace',
            email: 'ada@acme.test',
            phone: '+966501112233',
            branch_id: BRANCH_1,
            is_active: true,
          },
          {
            id: EMP_OTHER,
            employee_code: 'E2002',
            first_name: 'Grace',
            last_name: 'Hopper',
            email: 'grace@acme.test',
            phone: '+966509998877',
            branch_id: BRANCH_2,
            is_active: true,
          },
        ];
        if (filters.id) rows = rows.filter((r) => r.id === filters.id);
        if (inFilters.branch_id) rows = rows.filter((r) => inFilters.branch_id!.includes(r.branch_id));
        return { data: rows, error: null };
      }
      if (table === 'attendance_daily_summaries') {
        return {
          data: [
            {
              employee_id: EMP_SELF,
              branch_id: BRANCH_1,
              work_date: '2026-11-20',
              status: 'incomplete',
              overtime_minutes: 0,
              late_minutes: 0,
              net_work_minutes: 0,
              punch_count: 1,
              shift_label: 'Morning',
              has_open_exception: true,
            },
            {
              employee_id: EMP_SELF,
              branch_id: BRANCH_1,
              work_date: '2026-11-21',
              status: 'incomplete',
              overtime_minutes: 0,
              late_minutes: 0,
              net_work_minutes: 0,
              punch_count: 1,
              shift_label: 'Morning',
              has_open_exception: true,
            },
            {
              employee_id: EMP_OTHER,
              branch_id: BRANCH_2,
              work_date: '2026-11-20',
              status: 'absent',
              overtime_minutes: 0,
              late_minutes: 0,
              net_work_minutes: 0,
              punch_count: 0,
              shift_label: 'Morning',
              has_open_exception: false,
            },
          ],
          error: null,
        };
      }
      if (table === 'overtime_requests') {
        return {
          data: [
            {
              employee_id: EMP_SELF,
              branch_id: BRANCH_1,
              work_date: '2026-11-20',
              approved_minutes: 300,
              requested_minutes: 300,
            },
            {
              employee_id: EMP_OTHER,
              branch_id: BRANCH_2,
              work_date: '2026-11-20',
              approved_minutes: 1500, // 25 hours approved overtime in Branch 2!
              requested_minutes: 1500,
            },
          ],
          error: null,
        };
      }
      if (table === 'employee_documents') {
        return {
          data: [
            {
              id: 'doc-self',
              employee_id: EMP_SELF,
              document_type: 'passport',
              title: 'Ada Passport',
              expires_on: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10),
              status: 'valid',
            },
            {
              id: 'doc-other',
              employee_id: EMP_OTHER,
              document_type: 'iqama',
              title: 'Grace Iqama',
              expires_on: new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10),
              status: 'valid',
            },
          ],
          error: null,
        };
      }
      if (table === 'mobile_attendance_events' || table === 'roster_entries' || table === 'shift_templates') {
        return { data: [], error: null };
      }
      if (table === 'ai_provider_configs') {
        if (mode === 'update' || mode === 'insert') {
          providerConfig = {
            id: 'prov-1',
            ...(payload as Record<string, unknown>),
            updated_at: '2026-11-25T12:00:00.000Z',
          };
          return { data: providerConfig, error: null };
        }
        return { data: providerConfig, error: null };
      }
      if (table === 'workforce_insights') {
        if (mode === 'insert') {
          const row = {
            id: `ins-${insightsStore.length + 1}`,
            ...(payload as Record<string, unknown>),
            acknowledged_by: null,
            acknowledged_at: null,
            resolution_note: null,
            created_at: '2026-11-25T12:00:00.000Z',
            updated_at: '2026-11-25T12:00:00.000Z',
          };
          insightsStore.push(row);
          return { data: row, error: null };
        }
        return { data: insightsStore, error: null };
      }
      if (table === 'ai_assistant_sessions') {
        if (mode === 'insert') {
          return { data: { id: 'sess-1' }, error: null };
        }
        return { data: null, error: null };
      }
      if (table === 'ai_assistant_messages') {
        if (mode === 'insert') {
          const row = {
            id: `msg-${messagesStore.length + 1}`,
            ...(payload as Record<string, unknown>),
            created_at: '2026-11-25T12:00:00.000Z',
          };
          messagesStore.push(row);
          return { data: row, error: null };
        }
        return { data: messagesStore, error: null };
      }
      return { data: [], error: null };
    };

    const builder = {
      select: () => builder,
      insert: (d: unknown) => {
        mode = 'insert';
        payload = d;
        return builder;
      },
      update: (d: unknown) => {
        mode = 'update';
        payload = d;
        return builder;
      },
      eq: (col: string, val: unknown) => {
        filters[col] = val;
        return builder;
      },
      in: (col: string, vals: unknown[]) => {
        inFilters[col] = vals;
        return builder;
      },
      gte: () => builder,
      lte: () => builder,
      not: () => builder,
      order: () => builder,
      limit: () => builder,
      maybeSingle: async () => exec(),
      single: async () => exec(),
      then: (res: (v: unknown) => void) => res(exec()),
    };
    return builder;
  };

  return {
    client: { from } as unknown as TypedSupabaseClient,
    insightsStore,
  };
}

describe('IntelligenceService (Phase 8)', () => {
  const createHarness = () => {
    const stub = makeStubClient();
    const auditMock = { logAction: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    const supabaseMock = {
      hasAdminClient: () => false,
      getAdminClient: () => stub.client,
    } as unknown as SupabaseService;
    const reportsMock = {
      buildDataset: jest.fn().mockResolvedValue({
        reportType: 'daily_attendance',
        title: 'Daily Attendance Report',
        subtitle: 'Period 2026-11-01 to 2026-11-25',
        generatedAtUtc: '2026-11-25T12:00:00Z',
        disclaimer: null,
        columns: [{ key: 'employeeCode', label: 'Emp Code' }],
        rows: [{ employeeCode: 'E1001', status: 'present' }],
      }),
    } as unknown as ReportsService;
    const notificationsMock = {
      sendNotification: jest.fn().mockResolvedValue([{ status: 'sent' }]),
    } as unknown as NotificationsService;
    const providerService = new AiProviderService(
      auditMock,
      supabaseMock,
      new ConfigService({}),
    );
    const service = new IntelligenceService(
      auditMock,
      supabaseMock,
      providerService,
      reportsMock,
      notificationsMock,
    );
    return { service, stub, notificationsMock, auditMock };
  };

  it('computes overview, branch comparison, and falls back deterministically when local Ollama is offline', async () => {
    const { service, stub } = createHarness();
    const admin = makeAuth('admin');

    const overview = await service.getOverview(stub.client, admin, {
      startDate: '2026-11-01',
      endDate: '2026-11-25',
    });
    expect(overview.branchComparisons).toHaveLength(2);
    expect(overview.branchComparisons[0]!.branchCode).toBe('JED');
    expect(overview.documentReminders).toHaveLength(2);

    const msg = await service.askAssistant(stub.client, admin, {
      question: 'Who has more than 20 hours of approved overtime?',
      startDate: '2026-11-01',
      endDate: '2026-11-25',
    });
    expect(msg.detectedIntent).toBe('approved_overtime_threshold');
    expect(msg.usedFallback).toBe(true);
    expect(msg.answer).toContain('E2002 (25h)');
    expect(msg.periodStart).toBe('2026-11-01');
    expect(msg.dataScopeLabel).toContain('Organization-Wide');
  });

  it('enforces server-side RBAC, branch isolation, and self-service scoping in AI assistant & scans', async () => {
    const { service, stub } = createHarness();
    const employee = makeAuth('employee');
    const branchAdmin = makeAuth('branch');

    // Employee is blocked from scanning or modifying AI provider settings
    await expect(service.runDetectionScan(stub.client, employee, {})).rejects.toThrow(ForbiddenError);
    await expect(
      service.updateProviderConfig(stub.client, employee, {
        providerKind: 'deterministic_fallback',
        displayName: 'Fallback',
        modelName: 'none',
        isEnabled: true,
        useDeterministicFallback: true,
        timeoutMs: 1000,
        temperature: 0.1,
      }),
    ).rejects.toThrow(ForbiddenError);

    // Employee asking about expiring documents ONLY sees Ada (self), never Grace (other employee)
    const empDocAnswer = await service.askAssistant(stub.client, employee, {
      question: 'Which employees have expiring documents?',
      startDate: '2026-11-01',
      endDate: '2026-11-25',
    });
    expect(empDocAnswer.dataScopeLabel).toBe('Self-Service Scope (Own Employee Record Only)');
    expect(empDocAnswer.answer).toContain('E1001');
    expect(empDocAnswer.answer).not.toContain('E2002');
    expect(empDocAnswer.answer).not.toContain('Grace');

    // Branch admin cannot query outside assigned branch
    await expect(
      service.getOverview(stub.client, branchAdmin, { branchId: BRANCH_2 }),
    ).rejects.toThrow(ForbiddenError);

    // Company admin scan stores advisory insights & summarizes reports safely
    const scan = await service.runDetectionScan(stub.client, makeAuth('admin'), {
      startDate: '2026-11-01',
      endDate: '2026-11-25',
      documentHorizonDays: 60,
      overtimeSpikeMinutesThreshold: 240,
      missedPunchThreshold: 2,
    });
    expect(scan.detectedCount).toBeGreaterThan(0);

    const summary = await service.summarizeReport(stub.client, makeAuth('admin'), {
      reportType: 'daily_attendance',
      format: 'json',
      startDate: '2026-11-01',
      endDate: '2026-11-25',
    });
    expect(summary.isPrediction).toBe(true);
    expect(summary.usedFallback).toBe(true);
    expect(summary.dataScopeLabel).toContain('Organization-Wide');
  });
});
