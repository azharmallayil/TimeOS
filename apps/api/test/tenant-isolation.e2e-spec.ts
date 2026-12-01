import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { TypedSupabaseClient } from '@timeos/database';
import { AppModule } from '../src/app.module';
import { AppExceptionFilter } from '../src/common/filters/app-exception.filter';
import { SupabaseService } from '../src/supabase/supabase.service';

const ORG_A_ID = '11111111-1111-4111-8111-111111111111';
const ORG_B_ID = '22222222-2222-4222-8222-222222222222';
const BRANCH_A1_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BRANCH_A2_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const BRANCH_B1_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const EMP_SELF_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const EMP_OTHER_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

interface FakeTokenRecord {
  userId: string;
  email: string;
  roleCode: string;
  roleName: string;
  hierarchyLevel: number;
  branchScopeMode: 'all' | 'assigned';
  branchIds: string[];
  employeeId?: string | null;
  permissions: string[];
  isPlatformAdmin?: boolean;
}

const TOKENS: Record<string, FakeTokenRecord> = {
  'token-admin-a': {
    userId: '10000000-0000-4000-8000-000000000001',
    email: 'admin-a@acme.test',
    roleCode: 'company_admin',
    roleName: 'Company Administrator',
    hierarchyLevel: 70,
    branchScopeMode: 'all',
    branchIds: [],
    permissions: [
      'organizations.read',
      'organizations.manage',
      'branches.read',
      'branches.manage',
      'departments.read',
      'departments.manage',
      'employees.read',
      'employees.manage',
      'memberships.read',
      'memberships.manage',
      'devices.read',
      'devices.manage',
      'attendance.read',
      'attendance.approve',
      'reports.read',
      'audit_logs.read',
    ],
  },
  'token-branch-a1': {
    userId: '10000000-0000-4000-8000-000000000002',
    email: 'branch-a1@acme.test',
    roleCode: 'branch_admin',
    roleName: 'Branch Administrator',
    hierarchyLevel: 60,
    branchScopeMode: 'assigned',
    branchIds: [BRANCH_A1_ID],
    permissions: [
      'organizations.read',
      'branches.read',
      'employees.read',
      'employees.manage',
      'devices.read',
      'devices.manage',
      'attendance.read',
      'attendance.approve',
      'reports.read',
    ],
  },
  'token-employee-a': {
    userId: '10000000-0000-4000-8000-000000000003',
    email: 'employee-a@acme.test',
    roleCode: 'employee',
    roleName: 'Employee',
    hierarchyLevel: 10,
    branchScopeMode: 'all',
    branchIds: [],
    employeeId: EMP_SELF_ID,
    permissions: ['organizations.read', 'branches.read', 'attendance.read'],
  },
  'token-platform-owner': {
    userId: '10000000-0000-4000-8000-000000000099',
    email: 'owner@timeos.cloud',
    roleCode: 'platform_owner',
    roleName: 'Platform Owner',
    hierarchyLevel: 100,
    branchScopeMode: 'all',
    branchIds: [],
    permissions: [],
    isPlatformAdmin: true,
  },
};

interface FakePlatformStore {
  docsById: Map<string, Record<string, unknown>>;
  docBytesByPath: Map<string, Buffer>;
  orgLogo: {
    logo_bucket: string | null;
    logo_path: string | null;
    logo_mime_type: string | null;
    logo_url: string | null;
    logo_updated_at: string | null;
  };
  adminEnabled: boolean;
}

function createFakeUserClient(
  record: FakeTokenRecord,
  capturedInserts: unknown[],
  store: FakePlatformStore,
): TypedSupabaseClient {
  const queryResult = (data: unknown, count?: number) => ({
    data,
    error: null,
    count: count ?? (Array.isArray(data) ? data.length : 1),
  });

  const { docsById, docBytesByPath } = store;

  const makeChain = (table: string) => {
    const filters: Record<string, unknown> = {};
    let mode: 'select' | 'insert' | 'update' = 'select';
    let payload: unknown = null;

    const resolveData = (singleRow = false) => {
      if (mode === 'insert') {
        capturedInserts.push({ table, payload });
        if (table === 'audit_logs') {
          return queryResult([{ id: 'log-1' }]);
        }
        const row = payload as Record<string, unknown>;
        if (table === 'platform_client_documents' || table === 'employee_documents') {
          const docId =
            table === 'employee_documents'
              ? 'eeeeeeee-1111-4111-8111-111111111111'
              : 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
          const savedDoc = {
            id: docId,
            ...row,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          docsById.set(docId, savedDoc);
          return queryResult(savedDoc);
        }
        return queryResult({
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          organization_id: row.organization_id ?? ORG_A_ID,
          ...row,
          employee_code: row.employee_code ?? 'EMP-1',
          first_name: row.first_name ?? 'Test',
          last_name: row.last_name ?? 'User',
          email: row.email ?? null,
          phone: row.phone ?? null,
          status: row.status ?? 'active',
          department_id: row.department_id ?? null,
          branch_id: row.branch_id ?? null,
          location_id: row.location_id ?? null,
          cost_center_id: row.cost_center_id ?? null,
          position_title: row.position_title ?? null,
          manager_id: row.manager_id ?? null,
          timezone: row.timezone ?? null,
          hire_date: row.hire_date ?? '2026-01-01',
          termination_date: null,
          user_id: row.user_id ?? null,
          is_active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }

      if (table === 'users') {
        if (filters.id) {
          return queryResult({
            id: record.userId,
            email: record.email,
            is_active: true,
            is_platform_admin: Boolean(record.isPlatformAdmin),
          });
        }
        if (filters.email) {
          return queryResult(null);
        }
        return queryResult([
          {
            id: record.userId,
            email: record.email,
            is_active: true,
            is_platform_admin: Boolean(record.isPlatformAdmin),
            created_at: new Date().toISOString(),
          },
        ]);
      }
      if (table === 'user_profiles') {
        const profileRow = {
          id: record.userId,
          first_name: 'Test',
          last_name: 'Member',
          display_name: null,
          phone: null,
          avatar_url: null,
          preferred_locale: 'en',
          preferred_timezone: 'UTC',
          default_organization_id: ORG_A_ID,
        };
        return queryResult(filters.id ? profileRow : [profileRow]);
      }
      if (table === 'user_organization_memberships') {
        return queryResult([
          {
            id: '99999999-9999-4999-8999-999999999999',
            organization_id: ORG_A_ID,
            role_id: '88888888-8888-4888-8888-888888888888',
            employee_id: record.employeeId ?? null,
            branch_scope_mode: record.branchScopeMode,
            status: 'active',
            is_active: true,
            organizations: {
              id: ORG_A_ID,
              name: 'Org Alpha',
              slug: 'org-alpha',
              logo_url: store.orgLogo.logo_url,
              is_active: true,
              status: 'active',
            },
            roles: {
              id: '88888888-8888-4888-8888-888888888888',
              code: record.roleCode,
              name: record.roleName,
              hierarchy_level: record.hierarchyLevel,
              role_permissions: record.permissions.map((code) => ({ permissions: { code } })),
            },
          },
        ]);
      }
      if (table === 'user_branch_assignments') {
        return queryResult(
          record.branchIds.map((branchId) => ({
            membership_id: '99999999-9999-4999-8999-999999999999',
            branch_id: branchId,
          })),
        );
      }
      if (table === 'organizations') {
        if (mode === 'update' && payload && typeof payload === 'object') {
          const upd = payload as Record<string, unknown>;
          if ('logo_url' in upd) {
            store.orgLogo = {
              logo_bucket: (upd.logo_bucket as string | null) ?? null,
              logo_path: (upd.logo_path as string | null) ?? null,
              logo_mime_type: (upd.logo_mime_type as string | null) ?? null,
              logo_url: (upd.logo_url as string | null) ?? null,
              logo_updated_at: (upd.logo_updated_at as string | null) ?? null,
            };
          }
        }
        const orgRow = {
          id: ORG_A_ID,
          name: 'Org Alpha',
          slug: 'org-alpha',
          status: 'active',
          is_active: true,
          contact_email: 'admin-a@acme.test',
          country_code: 'SA',
          ...store.orgLogo,
          suspension_reason: null,
          last_activity_at: null,
          approved_at: null,
          suspended_at: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        if (filters.slug) {
          return queryResult(filters.slug === 'org-alpha' ? orgRow : null);
        }
        return queryResult(filters.id ? orgRow : [orgRow]);
      }
      if (table === 'roles') {
        return queryResult({ id: '88888888-8888-4888-8888-888888888888', code: 'company_admin', name: 'Company Administrator' });
      }
      if (table === 'platform_client_documents') {
        if (filters.id) {
          return queryResult(docsById.get(String(filters.id)) ?? null);
        }
        if (filters.document_type) {
          return queryResult(null);
        }
        return queryResult(Array.from(docsById.values()));
      }
      if (table === 'organization_settings') {
        return queryResult({
          timezone: 'UTC',
          date_format: 'YYYY-MM-DD',
          time_format: '24h',
          week_start_day: 1,
          retention_days: 365,
          features: {},
        });
      }
      if (table === 'organization_subscriptions') {
        const subRow = {
          organization_id: ORG_A_ID,
          plan_id: 'plan-trial-1',
          status: 'trial',
          starts_at: new Date().toISOString(),
          trial_ends_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
          ends_at: null,
          max_employees_override: null,
          max_branches_override: null,
          max_devices_override: null,
          suspension_reason: null,
          subscription_plans: {
            code: 'trial',
            name: 'Trial',
            max_employees: 25,
            max_branches: 2,
            max_devices: 3,
            enabled_modules: {},
            billing_model: 'free_trial',
          },
        };
        return queryResult(filters.organization_id ? subRow : [subRow]);
      }
      if (table === 'subscription_plans') {
        return queryResult([
          {
            id: 'plan-trial-1',
            code: 'trial',
            name: 'Trial',
            description: 'Evaluation plan',
            max_employees: 25,
            max_devices: 3,
            max_branches: 2,
            trial_days: 14,
            billing_model: 'free_trial',
            enabled_modules: {},
            sort_order: 10,
            is_active: true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ]);
      }
      if (table === 'branches') {
        if (filters.id === BRANCH_B1_ID) {
          return queryResult(null);
        }
        if (filters.id) {
          return queryResult({ id: BRANCH_A1_ID, name: 'Branch Alpha One', code: 'A1' });
        }
        return queryResult([{ id: BRANCH_A1_ID, name: 'Branch Alpha One', code: 'A1' }]);
      }
      if (table === 'ai_provider_configs' || table === 'ai_assistant_sessions') {
        return queryResult(null);
      }
      if (table === 'employee_documents') {
        if (filters.id) {
          return queryResult(docsById.get(String(filters.id)) ?? null);
        }
        return queryResult(Array.from(docsById.values()));
      }
      if (table === 'employees') {
        if (filters.id === EMP_SELF_ID || filters.id === EMP_OTHER_ID) {
          const empRow = {
            id: filters.id,
            organization_id: ORG_A_ID,
            employee_code: filters.id === EMP_SELF_ID ? 'EMP-SELF' : 'EMP-OTHER',
            first_name: 'Worker',
            last_name: 'Sample',
            email: 'worker@acme.test',
            phone: null,
            status: 'active',
            department_id: null,
            branch_id: BRANCH_A1_ID,
            location_id: null,
            cost_center_id: null,
            position_title: null,
            manager_id: null,
            timezone: 'UTC',
            hire_date: '2026-01-01',
            termination_date: null,
            user_id: null,
            is_active: true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          return queryResult(singleRow ? empRow : [empRow]);
        }
        return queryResult([], 0);
      }
      return queryResult([], 0);
    };

    const builder = {
      select: () => builder,
      insert: (data: unknown) => {
        mode = 'insert';
        payload = data;
        return builder;
      },
      update: (data: unknown) => {
        mode = 'update';
        payload = data;
        return builder;
      },
      upsert: (data: unknown) => {
        mode = 'insert';
        payload = data;
        return builder;
      },
      delete: () => builder,
      eq: (col: string, val: unknown) => {
        filters[col] = val;
        return builder;
      },
      neq: () => builder,
      gt: () => builder,
      gte: () => builder,
      lt: () => builder,
      lte: () => builder,
      is: () => builder,
      in: () => builder,
      or: () => builder,
      not: () => builder,
      order: () => builder,
      range: () => builder,
      limit: () => builder,
      maybeSingle: async () => resolveData(true),
      single: async () => resolveData(true),
      then: (resolve: (val: unknown) => void) => resolve(resolveData(false)),
    };
    return builder;
  };

  return {
    from: (table: string) => makeChain(table),
    rpc: async () => ({ data: {}, error: null }),
    auth: {
      resetPasswordForEmail: async () => ({ data: {}, error: null }),
      admin: {
        createUser: async ({ email }: { email: string }) => ({
          data: { user: { id: '20000000-0000-4000-8000-000000000001', email } },
          error: null,
        }),
        listUsers: async () => ({ data: { users: [] }, error: null }),
      },
    },
    storage: {
      from: () => ({
        upload: async (path: string, buf: Buffer) => {
          docBytesByPath.set(path, buf);
          return { data: { path }, error: null };
        },
        download: async (path: string) => {
          const buf = docBytesByPath.get(path);
          return buf ? { data: buf, error: null } : { data: null, error: { message: 'Missing' } };
        },
        remove: async (paths: string[]) => {
          for (const p of paths) docBytesByPath.delete(p);
          return { data: [], error: null };
        },
      }),
    },
  } as unknown as TypedSupabaseClient;
}

describe('Phase 2 HTTP Tenant Isolation, Auth & RBAC (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  const capturedInserts: unknown[] = [];
  const fakePlatformStore: FakePlatformStore = {
    docsById: new Map<string, Record<string, unknown>>(),
    docBytesByPath: new Map<string, Buffer>(),
    orgLogo: {
      logo_bucket: null,
      logo_path: null,
      logo_mime_type: null,
      logo_url: null,
      logo_updated_at: null,
    },
    adminEnabled: false,
  };

  beforeAll(async () => {
    const mockSupabaseService: Partial<SupabaseService> = {
      verifyAccessToken: async (token: string) => {
        const found = TOKENS[token];
        if (!found) {
          throw new (await import('@timeos/shared')).UnauthorizedError(
            'Invalid or expired authentication token',
          );
        }
        return { id: found.userId, email: found.email };
      },
      createUserClient: (token: string) =>
        createFakeUserClient(TOKENS[token], capturedInserts, fakePlatformStore),
      hasAdminClient: () => fakePlatformStore.adminEnabled,
      getAdminClient: () =>
        createFakeUserClient(TOKENS['token-platform-owner'], capturedInserts, fakePlatformStore),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SupabaseService)
      .useValue(mockSupabaseService)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new AppExceptionFilter());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: false },
      }),
    );
    app.setGlobalPrefix('api/v1');
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    capturedInserts.length = 0;
  });

  it('rejects unauthenticated requests across protected routes with 401', async () => {
    for (const path of [
      '/api/v1/auth/me',
      '/api/v1/organizations/current',
      '/api/v1/employees',
      '/api/v1/memberships',
      '/api/v1/audit-logs',
    ]) {
      const res = await fetch(`${baseUrl}${path}`);
      expect(res.status).toBe(401);
    }

    const healthRes = await fetch(`${baseUrl}/api/v1/health`);
    expect(healthRes.status).toBe(200);
  });

  it('rejects x-organization-id for non-member Org B with 403 ORGANIZATION_ISOLATION', async () => {
    const res = await fetch(`${baseUrl}/api/v1/employees`, {
      headers: {
        Authorization: 'Bearer token-admin-a',
        'x-organization-id': ORG_B_ID,
      },
    });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe('ORGANIZATION_ISOLATION');
  });

  it('rejects invalid UUID in x-organization-id with 400 VALIDATION_ERROR', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: {
        Authorization: 'Bearer token-admin-a',
        'x-organization-id': 'not-a-uuid',
      },
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe('VALIDATION_ERROR');
  });

  it('enforces RBAC permission denials for low-privilege employee role', async () => {
    for (const [method, path, payload] of [
      [
        'POST',
        '/api/v1/employees',
        {
          employeeCode: 'E1',
          firstName: 'A',
          lastName: 'B',
          hireDate: '2026-01-01',
        },
      ],
      ['PATCH', '/api/v1/organizations/current/settings', { timezone: 'UTC' }],
      ['POST', '/api/v1/invitations', { email: 'x@y.com', roleCode: 'employee' }],
      ['GET', '/api/v1/audit-logs', undefined],
    ] as const) {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          Authorization: 'Bearer token-employee-a',
          ...(payload ? { 'Content-Type': 'application/json' } : {}),
        },
        body: payload ? JSON.stringify(payload) : undefined,
      });
      expect(res.status).toBe(403);
      const body = (await res.json()) as { code: string };
      expect(body.code).toBe('FORBIDDEN');
    }
  });

  it('blocks assigned-branch manager from creating employees in unassigned branches', async () => {
    const res = await fetch(`${baseUrl}/api/v1/employees`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-branch-a1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        employeeCode: 'EMP-BR2',
        firstName: 'Outside',
        lastName: 'Branch',
        branchId: BRANCH_A2_ID,
        hireDate: '2026-01-10',
      }),
    });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe('FORBIDDEN');
  });

  it('blocks attaching foreign-org branchId when creating employee and forces server organization_id', async () => {
    const evilRes = await fetch(`${baseUrl}/api/v1/employees`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        employeeCode: 'EMP-FOREIGN',
        firstName: 'Foreign',
        lastName: 'Branch',
        branchId: BRANCH_B1_ID,
        hireDate: '2026-01-10',
      }),
    });
    expect(evilRes.status).toBe(403);

    const okRes = await fetch(`${baseUrl}/api/v1/employees`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        employeeCode: 'EMP-VALID',
        firstName: 'Ada',
        lastName: 'Lovelace',
        branchId: BRANCH_A1_ID,
        hireDate: '2026-01-10',
      }),
    });
    expect(okRes.status).toBe(201);
    const employeeInsert = capturedInserts.find(
      (entry) => (entry as { table: string }).table === 'employees',
    ) as { payload: { organization_id: string } };
    expect(employeeInsert.payload.organization_id).toBe(ORG_A_ID);
  });

  it('enforces Phase 3 device tenant isolation, branch scope, and biometric template blocking', async () => {
    const empDenied = await fetch(`${baseUrl}/api/v1/devices`, {
      headers: { Authorization: 'Bearer token-employee-a' },
    });
    expect(empDenied.status).toBe(403);

    const branchDenied = await fetch(`${baseUrl}/api/v1/devices`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-branch-a1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        serialNumber: 'ZK-BAD-BR',
        name: 'Out of Branch Terminal',
        type: 'multi_biometric',
        protocol: 'adms_push',
        model: 'SpeedFace-V5L',
        branchId: BRANCH_A2_ID,
      }),
    });
    expect(branchDenied.status).toBe(403);

    const foreignBranch = await fetch(`${baseUrl}/api/v1/devices`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        serialNumber: 'ZK-FOREIGN-BR',
        name: 'Cross Org Terminal',
        type: 'multi_biometric',
        protocol: 'adms_push',
        model: 'SpeedFace-V5L',
        branchId: BRANCH_B1_ID,
      }),
    });
    expect(foreignBranch.status).toBe(403);

    const templateBlocked = await fetch(
      `${baseUrl}/api/v1/devices/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/commands`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-admin-a',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          commandType: 'UPDATE_USERINFO',
          commandPayload: 'BIODATA Pin=1\tTmp=ABC',
        }),
      },
    );
    expect(templateBlocked.status).toBe(400);
  });

  it('enforces Phase 4 attendance RBAC, self-service isolation, and branch scope boundaries', async () => {
    const empReadOther = await fetch(
      `${baseUrl}/api/v1/attendance/daily?employeeId=${EMP_OTHER_ID}`,
      {
        headers: { Authorization: 'Bearer token-employee-a' },
      },
    );
    expect(empReadOther.status).toBe(403);

    const empRecalcDenied = await fetch(`${baseUrl}/api/v1/attendance/recalculate`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ startDate: '2026-11-01', endDate: '2026-11-25' }),
    });
    expect(empRecalcDenied.status).toBe(403);

    const empAdjOtherDenied = await fetch(`${baseUrl}/api/v1/attendance/adjustments`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        employeeId: EMP_OTHER_ID,
        workDate: '2026-11-24',
        adjustmentType: 'add_punch',
        reason: 'Cross-employee tamper attempt',
      }),
    });
    expect(empAdjOtherDenied.status).toBe(403);

    const branchOutDenied = await fetch(
      `${baseUrl}/api/v1/attendance/daily?branchId=${BRANCH_A2_ID}`,
      {
        headers: { Authorization: 'Bearer token-branch-a1' },
      },
    );
    expect(branchOutDenied.status).toBe(403);

    const crossOrgRuleSetDenied = await fetch(`${baseUrl}/api/v1/attendance/rule-sets`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Cross-org Branch Policy',
        code: 'EVIL-BR-POLICY',
        scopeType: 'branch',
        branchId: BRANCH_B1_ID,
        shiftType: 'fixed',
        scheduleBlocks: [
          { label: 'Day', startTime: '09:00', endTime: '17:00', isOvernight: false },
        ],
      }),
    });
    expect(crossOrgRuleSetDenied.status).toBe(403);
  });

  it('enforces Phase 5 HR, roster, leave, overtime, and holiday RBAC & scope boundaries', async () => {
    const empAccrueDenied = await fetch(`${baseUrl}/api/v1/workforce/leave/accrue`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        year: 2026,
        month: 11,
        accrualType: 'monthly_accrual',
      }),
    });
    expect(empAccrueDenied.status).toBe(403);

    const empOtComparisonDenied = await fetch(
      `${baseUrl}/api/v1/workforce/overtime/comparison?startDate=2026-11-01&endDate=2026-11-25`,
      {
        headers: { Authorization: 'Bearer token-employee-a' },
      },
    );
    expect(empOtComparisonDenied.status).toBe(403);

    const empRosterOtherDenied = await fetch(
      `${baseUrl}/api/v1/workforce/roster?startDate=2026-11-01&endDate=2026-11-07&employeeId=${EMP_OTHER_ID}`,
      {
        headers: { Authorization: 'Bearer token-employee-a' },
      },
    );
    expect(empRosterOtherDenied.status).toBe(403);

    const empLeaveOtherDenied = await fetch(`${baseUrl}/api/v1/workforce/leave/requests`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        employeeId: EMP_OTHER_ID,
        leaveTypeId: EMP_SELF_ID,
        startDate: '2026-11-20',
        endDate: '2026-11-21',
        reason: 'Cross-employee leave tamper attempt',
      }),
    });
    expect(empLeaveOtherDenied.status).toBe(403);

    const empImportDenied = await fetch(`${baseUrl}/api/v1/employees/import`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        dryRun: true,
        fileType: 'csv',
        csvText: 'employee_code,first_name,last_name\nEMP-99,Jane,Doe',
      }),
    });
    expect(empImportDenied.status).toBe(403);

    const branchOutHolidayDenied = await fetch(`${baseUrl}/api/v1/workforce/holidays`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-branch-a1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        scope: 'branch',
        branchId: BRANCH_A2_ID,
        holidayDate: '2026-12-25',
        name: 'Out of Branch Holiday',
      }),
    });
    expect(branchOutHolidayDenied.status).toBe(403);

    const templateOk = await fetch(`${baseUrl}/api/v1/employees/import/template`, {
      headers: { Authorization: 'Bearer token-admin-a' },
    });
    expect(templateOk.status).toBe(200);
    const templateText = await templateOk.text();
    expect(templateText).toContain('employeeCode,firstName,lastName');

    const essOverviewOk = await fetch(
      `${baseUrl}/api/v1/workforce/self-service/overview?month=2026-11`,
      {
        headers: { Authorization: 'Bearer token-employee-a' },
      },
    );
    expect(essOverviewOk.status).toBe(200);

    // Worker ID PDF upload, HR access, self-service view, and cross-worker isolation
    const workerPdf = Buffer.from('%PDF-1.4\nworker-id-e2e\n%%EOF', 'utf8');
    const createDocRes = await fetch(`${baseUrl}/api/v1/employees/${EMP_SELF_ID}/documents`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        documentType: 'National ID / Passport',
        title: 'Worker National ID',
        documentNumber: 'NID-778899',
        pdfFile: {
          fileName: 'worker-id.pdf',
          mimeType: 'application/pdf',
          contentBase64: workerPdf.toString('base64'),
        },
      }),
    });
    expect(createDocRes.status).toBe(201);
    const createdWorkerDoc = (await createDocRes.json()) as { id: string; fileName: string };
    expect(createdWorkerDoc.fileName).toBe('worker-id.pdf');

    const selfViewPdfRes = await fetch(
      `${baseUrl}/api/v1/employees/${EMP_SELF_ID}/documents/${createdWorkerDoc.id}/file`,
      {
        headers: { Authorization: 'Bearer token-employee-a' },
      },
    );
    expect(selfViewPdfRes.status).toBe(200);
    expect(selfViewPdfRes.headers.get('content-type')).toContain('application/pdf');

    const otherWorkerDocDenied = await fetch(
      `${baseUrl}/api/v1/employees/${EMP_OTHER_ID}/documents/${createdWorkerDoc.id}/file`,
      {
        headers: { Authorization: 'Bearer token-employee-a' },
      },
    );
    expect(otherWorkerDocDenied.status).toBe(403);
  });

  it('enforces Phase 6 mobile geofencing, privacy retention, and coordinate RBAC isolation', async () => {
    const empCreateLocDenied = await fetch(`${baseUrl}/api/v1/mobile/locations`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        branchId: BRANCH_A1_ID,
        name: 'Unauthorized Site',
        code: 'SITE-NOPE',
        latitude: 24.7136,
        longitude: 46.6753,
        geofenceRadiusMeters: 150,
      }),
    });
    expect(empCreateLocDenied.status).toBe(403);

    const empAssignLocDenied = await fetch(`${baseUrl}/api/v1/mobile/authorized-locations`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        employeeId: EMP_SELF_ID,
        locationId: BRANCH_A1_ID,
      }),
    });
    expect(empAssignLocDenied.status).toBe(403);

    const empPrivacyDenied = await fetch(`${baseUrl}/api/v1/mobile/privacy`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ locationRetentionDays: 365 }),
    });
    expect(empPrivacyDenied.status).toBe(403);

    const empPurgeDenied = await fetch(`${baseUrl}/api/v1/mobile/retention/purge`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    expect(empPurgeDenied.status).toBe(403);

    const empOtherPunchesDenied = await fetch(
      `${baseUrl}/api/v1/mobile/punches?employeeId=${EMP_OTHER_ID}`,
      {
        headers: { Authorization: 'Bearer token-employee-a' },
      },
    );
    expect(empOtherPunchesDenied.status).toBe(403);

    const empOtherPunchPostDenied = await fetch(`${baseUrl}/api/v1/mobile/punches`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        clientEventId: '99999999-1111-4111-8111-111111111111',
        employeeId: EMP_OTHER_ID,
        punchType: 'clock_in',
        occurredAtUtc: new Date().toISOString(),
      }),
    });
    expect(empOtherPunchPostDenied.status).toBe(403);

    const empOtherAuthLocsDenied = await fetch(
      `${baseUrl}/api/v1/mobile/authorized-locations?employeeId=${EMP_OTHER_ID}`,
      {
        headers: { Authorization: 'Bearer token-employee-a' },
      },
    );
    expect(empOtherAuthLocsDenied.status).toBe(403);

    const branchOutLocDenied = await fetch(`${baseUrl}/api/v1/mobile/locations`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-branch-a1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        branchId: BRANCH_A2_ID,
        name: 'Out of Branch Project Site',
        code: 'SITE-OUT-BRANCH',
        latitude: 24.7136,
        longitude: 46.6753,
        geofenceRadiusMeters: 150,
      }),
    });
    expect(branchOutLocDenied.status).toBe(403);

    const privacyGetOk = await fetch(`${baseUrl}/api/v1/mobile/privacy`, {
      headers: { Authorization: 'Bearer token-employee-a' },
    });
    expect(privacyGetOk.status).toBe(200);
    const privacyJson = (await privacyGetOk.json()) as { continuousTrackingProhibited: boolean };
    expect(privacyJson.continuousTrackingProhibited).toBe(true);
  });

  it('enforces Phase 7 payroll RBAC, 13-report catalog, WhatsApp paid provider acknowledgement, and external API key auth', async () => {
    const empPayrollDenied = await fetch(`${baseUrl}/api/v1/payroll/periods`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        periodCode: 'EMP-NO-PAY',
        label: 'Denied Period',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      }),
    });
    expect(empPayrollDenied.status).toBe(403);

    const empDeviceHealthDenied = await fetch(`${baseUrl}/api/v1/reports/preview`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ reportType: 'device_health', format: 'json' }),
    });
    expect(empDeviceHealthDenied.status).toBe(403);

    const empApiKeysDenied = await fetch(`${baseUrl}/api/v1/integrations/api-keys`, {
      headers: { Authorization: 'Bearer token-employee-a' },
    });
    expect(empApiKeysDenied.status).toBe(403);

    const empWhatsappDenied = await fetch(`${baseUrl}/api/v1/notifications/providers/whatsapp`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        providerName: 'meta_cloud_api',
        isEnabled: true,
        endpointUrl: 'https://graph.facebook.com/v20.0/1/messages',
        acknowledgePaidExternalProvider: true,
      }),
    });
    expect(empWhatsappDenied.status).toBe(403);

    const adminWhatsappUnacked = await fetch(`${baseUrl}/api/v1/notifications/providers/whatsapp`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer token-admin-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        providerName: 'meta_cloud_api',
        isEnabled: true,
        endpointUrl: 'https://graph.facebook.com/v20.0/1/messages',
        acknowledgePaidExternalProvider: false,
      }),
    });
    expect(adminWhatsappUnacked.status).toBe(400);

    const externalNoKey = await fetch(`${baseUrl}/api/v1/integrations/external/employees`);
    expect(externalNoKey.status).toBe(401);

    const catalogRes = await fetch(`${baseUrl}/api/v1/reports/catalog`, {
      headers: { Authorization: 'Bearer token-admin-a' },
    });
    expect(catalogRes.status).toBe(200);
    const catalog = (await catalogRes.json()) as Array<{ reportType: string }>;
    expect(catalog.length).toBe(13);

    const branchOutPayrollDenied = await fetch(`${baseUrl}/api/v1/payroll/periods`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-branch-a1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        branchId: BRANCH_A2_ID,
        periodCode: 'OTHER-BRANCH-PAY',
        label: 'Denied Branch Period',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      }),
    });
    expect(branchOutPayrollDenied.status).toBe(403);
  });

  it('enforces Phase 8 Workforce Intelligence RBAC, branch isolation, scoped AI assistant, and masked AI provider config', async () => {
    const unauthIntel = await fetch(`${baseUrl}/api/v1/intelligence/overview`);
    expect(unauthIntel.status).toBe(401);

    const empScanDenied = await fetch(`${baseUrl}/api/v1/intelligence/scan`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    expect(empScanDenied.status).toBe(403);

    const empProviderDenied = await fetch(`${baseUrl}/api/v1/intelligence/provider`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        providerKind: 'deterministic_fallback',
        displayName: 'Denied Update',
        modelName: 'none',
      }),
    });
    expect(empProviderDenied.status).toBe(403);

    const empAsk = await fetch(`${baseUrl}/api/v1/intelligence/assistant/ask`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-employee-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        question: 'Which branch had the highest absenteeism this month?',
        startDate: '2026-11-01',
        endDate: '2026-11-25',
      }),
    });
    expect(empAsk.status).toBe(201);
    const empAskJson = (await empAsk.json()) as {
      dataScopeLabel: string;
      usedFallback: boolean;
      periodStart: string;
      periodEnd: string;
    };
    expect(empAskJson.dataScopeLabel).toBe('Self-Service Scope (Own Employee Record Only)');
    expect(empAskJson.usedFallback).toBe(true);
    expect(empAskJson.periodStart).toBe('2026-11-01');
    expect(empAskJson.periodEnd).toBe('2026-11-25');

    const branchOutDenied = await fetch(
      `${baseUrl}/api/v1/intelligence/overview?branchId=${BRANCH_A2_ID}`,
      {
        headers: { Authorization: 'Bearer token-branch-a1' },
      },
    );
    expect(branchOutDenied.status).toBe(403);

    const adminOverviewRes = await fetch(`${baseUrl}/api/v1/intelligence/overview`, {
      headers: { Authorization: 'Bearer token-admin-a' },
    });
    expect(adminOverviewRes.status).toBe(200);
    const overviewJson = (await adminOverviewRes.json()) as {
      dataScopeLabel: string;
      notice: string;
    };
    expect(overviewJson.dataScopeLabel).toContain('Organization-Wide');
    expect(overviewJson.notice).toContain('Deterministic business rules');

    const adminReportSummaryRes = await fetch(`${baseUrl}/api/v1/intelligence/reports/summarize`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ reportType: 'daily_attendance', format: 'json' }),
    });
    expect(adminReportSummaryRes.status).toBe(201);

    const providerPutRes = await fetch(`${baseUrl}/api/v1/intelligence/provider`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer token-admin-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        providerKind: 'ollama_local',
        displayName: 'Local Ollama Llama',
        modelName: 'llama3.2:3b',
        endpointUrl: 'http://127.0.0.1:11434',
        apiKey: 'secret-never-echoed-1234',
        isEnabled: true,
        useDeterministicFallback: true,
      }),
    });
    expect(providerPutRes.status).toBe(200);
    const providerPutText = await providerPutRes.text();
    expect(providerPutText).not.toContain('secret-never-echoed-1234');
  });

  it('enforces Phase 9 Platform Owner isolation, configurable SaaS plans, subscription quotas, and explicit support grants', async () => {
    // Non-platform company admin must be blocked from platform owner routes
    const adminPlatformHealthDenied = await fetch(`${baseUrl}/api/v1/platform/health`, {
      headers: { Authorization: 'Bearer token-admin-a' },
    });
    expect(adminPlatformHealthDenied.status).toBe(403);

    const adminPlatformOrgsDenied = await fetch(`${baseUrl}/api/v1/platform/organizations`, {
      headers: { Authorization: 'Bearer token-admin-a' },
    });
    expect(adminPlatformOrgsDenied.status).toBe(403);

    // Company admin can view current subscription quotas and register a pending tenant
    const subOverviewRes = await fetch(`${baseUrl}/api/v1/organizations/current/subscription`, {
      headers: { Authorization: 'Bearer token-admin-a' },
    });
    expect(subOverviewRes.status).toBe(200);
    const subOverview = (await subOverviewRes.json()) as {
      planCode: string;
      quotas: { employees: { limit: number } };
    };
    expect(subOverview.planCode).toBe('trial');
    expect(subOverview.quotas.employees.limit).toBe(25);

    const grantCreateRes = await fetch(`${baseUrl}/api/v1/organizations/current/support-access`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        reason: 'Support ticket #901 timezone verification',
        scope: 'config_read',
        durationHours: 12,
      }),
    });
    expect(grantCreateRes.status).toBe(201);

    // Platform owner accesses health & tenant lists cleanly without unrestricted PII access
    const platformHealthRes = await fetch(`${baseUrl}/api/v1/platform/health`, {
      headers: { Authorization: 'Bearer token-platform-owner' },
    });
    expect(platformHealthRes.status).toBe(200);
    const healthJson = (await platformHealthRes.json()) as { privacyNotice: string };
    expect(healthJson.privacyNotice).toContain(
      'never receive unrestricted access to customer biometric records or employee PII',
    );

    const platformPlansRes = await fetch(`${baseUrl}/api/v1/platform/plans`, {
      headers: { Authorization: 'Bearer token-platform-owner' },
    });
    expect(platformPlansRes.status).toBe(200);

    const platformOrgsRes = await fetch(`${baseUrl}/api/v1/platform/organizations`, {
      headers: { Authorization: 'Bearer token-platform-owner' },
    });
    expect(platformOrgsRes.status).toBe(200);

    // Without an active support grant in store, platform owner cannot inspect customer settings
    const supportDenied = await fetch(
      `${baseUrl}/api/v1/platform/organizations/${ORG_A_ID}/support-view`,
      {
        headers: { Authorization: 'Bearer token-platform-owner' },
      },
    );
    expect(supportDenied.status).toBe(403);

    // Non-platform company admin CANNOT self-register organizations anymore
    for (const [endpoint, bodyPayload] of [
      ['/api/v1/organizations', { name: 'Rogue Org', slug: 'rogue-org', timezone: 'UTC' }],
      [
        '/api/v1/organizations/register',
        { name: 'Rogue Pending', slug: 'rogue-pending', timezone: 'UTC', planCode: 'trial' },
      ],
    ] as const) {
      const denied = await fetch(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-admin-a',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bodyPayload),
      });
      expect(denied.status).toBe(403);
    }

    // Platform owner CAN register new clients with subscription time periods and upload/view compliance PDFs
    const regClientRes = await fetch(`${baseUrl}/api/v1/platform/organizations`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-platform-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Al-Noor Transport',
        slug: 'al-noor-transport',
        timezone: 'Asia/Riyadh',
        adminEmail: 'ceo@alnoor.example',
        planCode: 'trial',
        subscriptionStatus: 'active',
        durationDays: 365,
      }),
    });
    expect(regClientRes.status).toBe(201);
    const regClientJson = (await regClientRes.json()) as { slug: string; adminEmail: string };
    expect(regClientJson.slug).toBe('al-noor-transport');

    const badDocRes = await fetch(
      `${baseUrl}/api/v1/platform/organizations/${ORG_A_ID}/documents`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-platform-owner',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          documentType: 'cr',
          fileName: 'cr-doc.pdf',
          mimeType: 'application/pdf',
          contentBase64: Buffer.from('not-a-pdf').toString('base64'),
        }),
      },
    );
    expect(badDocRes.status).toBe(400);

    const pdfSample = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF', 'utf8');
    const uploadDocRes = await fetch(
      `${baseUrl}/api/v1/platform/organizations/${ORG_A_ID}/documents`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-platform-owner',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          documentType: 'cr',
          fileName: 'company-cr.pdf',
          mimeType: 'application/pdf',
          contentBase64: pdfSample.toString('base64'),
        }),
      },
    );
    expect(uploadDocRes.status).toBe(201);
    const uploadedDoc = (await uploadDocRes.json()) as { id: string };

    const viewDocRes = await fetch(
      `${baseUrl}/api/v1/platform/organizations/${ORG_A_ID}/documents/${uploadedDoc.id}/file`,
      {
        headers: { Authorization: 'Bearer token-platform-owner' },
      },
    );
    expect(viewDocRes.status).toBe(200);
    expect(viewDocRes.headers.get('content-type')).toContain('application/pdf');

    const usersRes = await fetch(`${baseUrl}/api/v1/platform/users`, {
      headers: { Authorization: 'Bearer token-platform-owner' },
    });
    expect(usersRes.status).toBe(200);
    const usersText = await usersRes.text();
    expect(usersText).not.toContain('password');
  });

  it('uploads, updates, removes client company logos and serves public login branding securely (e2e)', async () => {
    fakePlatformStore.adminEnabled = true;
    try {
      const pngBytes = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
        0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      ]);

      // Employee role without organizations.manage cannot change logo
      const empDenied = await fetch(`${baseUrl}/api/v1/organizations/current/logo`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-employee-a',
          'x-organization-id': ORG_A_ID,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'logo.png',
          mimeType: 'image/png',
          contentBase64: pngBytes.toString('base64'),
        }),
      });
      expect(empDenied.status).toBe(403);

      // Script/SVG disguised as PNG is rejected
      const fakePngDenied = await fetch(`${baseUrl}/api/v1/organizations/current/logo`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-admin-a',
          'x-organization-id': ORG_A_ID,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'xss.png',
          mimeType: 'image/png',
          contentBase64: Buffer.from('<svg onload="alert(1)"/>').toString('base64'),
        }),
      });
      expect(fakePngDenied.status).toBe(400);

      // Platform admin uploads logo for Org Alpha
      const platformUploadRes = await fetch(
        `${baseUrl}/api/v1/platform/organizations/${ORG_A_ID}/logo`,
        {
          method: 'POST',
          headers: {
            Authorization: 'Bearer token-platform-owner',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            fileName: 'org-alpha-logo.png',
            mimeType: 'image/png',
            contentBase64: pngBytes.toString('base64'),
          }),
        },
      );
      expect(platformUploadRes.status).toBe(201);
      const uploadedJson = (await platformUploadRes.json()) as { logoUrl: string };
      expect(uploadedJson.logoUrl).toContain('/api/v1/auth/branding/logo/org-alpha');

      // Unauthenticated public login lookup returns company name & logo without PII
      const publicBrandRes = await fetch(`${baseUrl}/api/v1/auth/branding?slug=org-alpha`);
      expect(publicBrandRes.status).toBe(200);
      const brandBody = (await publicBrandRes.json()) as {
        found: boolean;
        branding: { name: string; slug: string; logoUrl: string | null } | null;
      };
      expect(brandBody.found).toBe(true);
      expect(brandBody.branding?.name).toBe('Org Alpha');
      expect(brandBody.branding?.logoUrl).toBe(uploadedJson.logoUrl);

      // Raw image endpoint returns cross-origin safe headers
      const rawLogoRes = await fetch(`${baseUrl}${uploadedJson.logoUrl}`);
      expect(rawLogoRes.status).toBe(200);
      expect(rawLogoRes.headers.get('content-type')).toContain('image/png');
      expect(rawLogoRes.headers.get('cross-origin-resource-policy')).toBe('cross-origin');

      // Unknown slug returns clean 200 found:false
      const unknownBrandRes = await fetch(`${baseUrl}/api/v1/auth/branding?slug=unknown-tenant`);
      expect(unknownBrandRes.status).toBe(200);
      expect(((await unknownBrandRes.json()) as { found: boolean }).found).toBe(false);

      // Authenticated /auth/me includes organizationLogoUrl on membership
      const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
        headers: { Authorization: 'Bearer token-admin-a' },
      });
      expect(meRes.status).toBe(200);
      const meJson = (await meRes.json()) as {
        activeMembership: { organizationLogoUrl?: string | null };
      };
      expect(meJson.activeMembership.organizationLogoUrl).toBe(uploadedJson.logoUrl);

      // Company admin updates logo via Settings endpoint, then removes it
      const jpgBytes = Buffer.from([
        0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
      ]);
      const orgEditRes = await fetch(`${baseUrl}/api/v1/organizations/current/logo`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-admin-a',
          'x-organization-id': ORG_A_ID,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'updated-logo.jpg',
          mimeType: 'image/jpeg',
          contentBase64: jpgBytes.toString('base64'),
        }),
      });
      expect(orgEditRes.status).toBe(201);

      const deleteLogoRes = await fetch(`${baseUrl}/api/v1/organizations/current/logo`, {
        method: 'DELETE',
        headers: {
          Authorization: 'Bearer token-admin-a',
          'x-organization-id': ORG_A_ID,
        },
      });
      expect(deleteLogoRes.status).toBe(200);
      expect(((await deleteLogoRes.json()) as { logoUrl: string | null }).logoUrl).toBeNull();
    } finally {
      fakePlatformStore.adminEnabled = false;
    }
  });

  it(
    'verifies live Supabase invalid-token rejection over HTTPS when configured',
    async () => {
      if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
        return;
      }

      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      const liveApp = moduleRef.createNestApplication();
      liveApp.useGlobalFilters(new AppExceptionFilter());
      liveApp.setGlobalPrefix('api/v1');
      await liveApp.listen(0, '127.0.0.1');

      try {
        const liveUrl = await liveApp.getUrl();
        const res = await fetch(`${liveUrl}/api/v1/auth/me`, {
          headers: {
            Authorization: 'Bearer invalid.forged.jwt',
          },
        });
        expect(res.status).toBe(401);
      } finally {
        await liveApp.close();
      }
    },
    15000,
  );
});
