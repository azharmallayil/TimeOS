import type { ConfigService } from '@nestjs/config';
import type { TypedSupabaseClient } from '@timeos/database';
import {
  ForbiddenError,
  ValidationError,
  WHATSAPP_PROVIDER_COST_NOTICE,
  type AuthContext,
} from '@timeos/shared';
import type { AuditService } from '../audit/audit.service';
import type { EmployeesService } from '../employees/employees.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { ReportsService } from '../reports/reports.service';
import type { SupabaseService } from '../supabase/supabase.service';
import { IntegrationsService } from './integrations.service';
import { WebhookDispatcherService } from './webhook-dispatcher.service';

const ORG_ID = '11111111-1111-4111-8111-111111111111';

function makeAdminAuth(): AuthContext {
  return {
    user: {
      id: '10000000-0000-4000-8000-000000000001',
      email: 'admin@acme.test',
      isActive: true,
      isPlatformAdmin: false,
    },
    profile: {
      id: '10000000-0000-4000-8000-000000000001',
      firstName: 'Admin',
      lastName: 'User',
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
      roleCode: 'company_admin',
      roleName: 'Company Admin',
      hierarchyLevel: 70,
      branchScopeMode: 'all',
      branchIds: [],
      employeeId: null,
      status: 'active',
      isActive: true,
      permissions: ['organizations.manage', 'employees.manage', 'attendance.approve'],
    },
    memberships: [],
    permissions: ['organizations.manage', 'employees.manage', 'attendance.approve'],
  };
}

function makeStatefulStub() {
  const apiKeys: Array<Record<string, unknown>> = [];
  const webhooks: Array<Record<string, unknown>> = [];
  const logs: Array<Record<string, unknown>> = [];
  const providers: Array<Record<string, unknown>> = [];
  const templates: Array<Record<string, unknown>> = [];
  const preferences: Array<Record<string, unknown>> = [];
  const deliveries: Array<Record<string, unknown>> = [];
  const mobileNotifs: Array<Record<string, unknown>> = [];

  const from = (table: string) => {
    const filters: Record<string, unknown> = {};
    let mode: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
    let payload: Record<string, unknown> = {};

    const exec = () => {
      if (table === 'integration_api_keys') {
        if (mode === 'insert') {
          const row = {
            id: `key-${apiKeys.length + 1}`,
            ...payload,
            is_active: true,
            last_used_at: null,
            revoked_at: null,
            created_at: new Date().toISOString(),
          };
          apiKeys.push(row);
          return { data: row, error: null };
        }
        if (mode === 'update') {
          const found = apiKeys.find((k) => k.id === filters.id);
          if (found) Object.assign(found, payload);
          return { data: found ?? null, error: null };
        }
        return { data: [...apiKeys], error: null };
      }
      if (table === 'webhook_subscriptions') {
        if (mode === 'insert') {
          const row = {
            id: `wh-${webhooks.length + 1}`,
            ...payload,
            last_delivery_at: null,
            last_delivery_status: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          webhooks.push(row);
          return { data: row, error: null };
        }
        if (filters.id) {
          return { data: webhooks.find((w) => w.id === filters.id) ?? null, error: null };
        }
        return { data: [...webhooks], error: null };
      }
      if (table === 'integration_logs') {
        if (mode === 'insert') {
          const row = {
            id: `log-${logs.length + 1}`,
            ...payload,
            created_at: new Date().toISOString(),
          };
          logs.push(row);
          return { data: row, error: null };
        }
        if (mode === 'update') {
          const row = logs.find((l) => l.id === filters.id);
          if (row) Object.assign(row, payload);
          return { data: row ?? null, error: null };
        }
        if (filters.id) {
          return { data: logs.find((l) => l.id === filters.id) ?? null, error: null };
        }
        return { data: [...logs], error: null };
      }
      if (table === 'notification_provider_configs') {
        if (mode === 'upsert') {
          const existing = providers.find((p) => p.channel === payload.channel);
          if (existing) {
            Object.assign(existing, payload, { updated_at: new Date().toISOString() });
            return { data: existing, error: null };
          }
          const row = {
            id: `prov-${providers.length + 1}`,
            ...payload,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          providers.push(row);
          return { data: row, error: null };
        }
        return { data: [...providers], error: null };
      }
      if (table === 'notification_templates') {
        if (mode === 'upsert') {
          const row = {
            id: `tpl-${templates.length + 1}`,
            ...payload,
            updated_at: new Date().toISOString(),
          };
          templates.push(row);
          return { data: row, error: null };
        }
        return { data: [...templates], error: null };
      }
      if (table === 'notification_preferences') {
        if (mode === 'insert') {
          const row = { id: `pref-${preferences.length + 1}`, ...payload, updated_at: new Date().toISOString() };
          preferences.push(row);
          return { data: row, error: null };
        }
        return { data: filters.category ? preferences.filter((p) => p.category === filters.category) : [...preferences], error: null };
      }
      if (table === 'notification_deliveries') {
        if (mode === 'insert') {
          const row = { id: `del-${deliveries.length + 1}`, ...payload, created_at: new Date().toISOString() };
          deliveries.push(row);
          return { data: row, error: null };
        }
        return { data: [...deliveries], error: null };
      }
      if (table === 'mobile_notifications') {
        if (mode === 'insert') mobileNotifs.push(payload);
        return { data: { id: 'mn-1' }, error: null };
      }
      return { data: [], error: null };
    };

    const builder = {
      select: () => builder,
      insert: (data: Record<string, unknown>) => {
        mode = 'insert';
        payload = data;
        return builder;
      },
      upsert: (data: Record<string, unknown>) => {
        mode = 'upsert';
        payload = data;
        return builder;
      },
      update: (data: Record<string, unknown>) => {
        mode = 'update';
        payload = data;
        return builder;
      },
      delete: () => {
        mode = 'delete';
        return builder;
      },
      eq: (col: string, val: unknown) => {
        filters[col] = val;
        return builder;
      },
      or: () => builder,
      is: () => builder,
      order: () => builder,
      limit: () => builder,
      maybeSingle: async () => exec(),
      single: async () => exec(),
      then: (resolve: (v: unknown) => void) => resolve(exec()),
    };
    return builder;
  };

  return { client: { from } as unknown as TypedSupabaseClient, apiKeys, logs, mobileNotifs };
}

describe('Phase 7 Integrations & Notification Provider Abstraction', () => {
  const auditStub = { logAction: jest.fn(async () => undefined) } as unknown as AuditService;
  const supabaseStub = { hasAdminClient: () => false } as unknown as SupabaseService;
  const configStub = {
    get: () => 'unit-test-encryption-secret',
  } as unknown as ConfigService;

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates SHA-256 hashed API keys, verifies HMAC webhook signatures & retries', async () => {
    const { client, apiKeys } = makeStatefulStub();
    const dispatcher = new WebhookDispatcherService(supabaseStub, configStub);
    const service = new IntegrationsService(
      auditStub,
      supabaseStub,
      configStub,
      dispatcher,
      {} as EmployeesService,
      {} as ReportsService,
    );
    const admin = makeAdminAuth();

    const issued = await service.createApiKey(client, admin, {
      name: 'Workday Connector',
      scopes: ['employees:read', 'payroll:export'],
    });
    expect(issued.plaintextKey.startsWith('tos_live_')).toBe(true);
    expect(apiKeys[0]?.key_hash).toBeDefined();
    expect(apiKeys[0]?.key_hash).not.toBe(issued.plaintextKey);

    await service.revokeApiKey(client, admin, issued.apiKey.id);
    expect(apiKeys[0]?.is_active).toBe(false);

    const hook = await service.createWebhook(client, admin, {
      name: 'Payroll Hook',
      targetUrl: 'https://hooks.example.test/payroll',
      events: ['payroll.locked'],
      maxRetries: 1,
      isActive: true,
    });

    expect(hook.signingSecret.startsWith('whsec_')).toBe(true);
    expect(dispatcher.signPayload(hook.signingSecret, '{"ok":true}')).toMatch(/^sha256=[0-9a-f]{64}$/);

    // First attempt returns HTTP 500 -> retrying; second attempt returns HTTP 200 -> delivered
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('Server error', { status: 500 }))
      .mockResolvedValueOnce(new Response('OK', { status: 200 }));

    const testOutcome = await service.testWebhook(client, admin, hook.webhook.id);
    expect(testOutcome.delivered).toBe(false);
    expect(testOutcome.status).toBe('retrying');

    const retried = await service.retryWebhookDelivery(client, admin, testOutcome.logId);
    expect(retried.status).toBe('delivered');
    expect(retried.attemptCount).toBe(2);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('requires paid provider acknowledgement for WhatsApp Business and respects preferences & templates', async () => {
    const { client, mobileNotifs } = makeStatefulStub();
    const notifService = new NotificationsService(auditStub, supabaseStub, configStub);
    const admin = makeAdminAuth();

    const initialProviders = await notifService.listProviders(client, admin);
    const waDefault = initialProviders.find((p) => p.channel === 'whatsapp');
    expect(waDefault?.isEnabled).toBe(false);
    expect(waDefault?.isPaidExternalProvider).toBe(true);
    expect(waDefault?.costNotice).toBe(WHATSAPP_PROVIDER_COST_NOTICE);

    // Reject enabling WhatsApp without acknowledging external paid provider charges
    await expect(
      notifService.updateProvider(client, admin, 'whatsapp', {
        providerName: 'meta_cloud_api',
        isEnabled: true,
        endpointUrl: 'https://graph.facebook.com/v20.0/1/messages',
        acknowledgePaidExternalProvider: false,
      }),
    ).rejects.toThrow(ValidationError);

    // Employee role cannot configure notification templates or providers
    const lowPrivAdmin: AuthContext = {
      ...admin,
      permissions: ['organizations.read'],
    };
    await expect(
      notifService.upsertTemplate(client, lowPrivAdmin, {
        code: 'forbidden',
        name: 'Forbidden',
        channel: 'in_app',
        category: 'system',
        bodyTemplate: 'Hello',
        variables: [],
        isActive: true,
      }),
    ).rejects.toThrow(ForbiddenError);

    await notifService.upsertTemplate(client, admin, {
      code: 'payroll_done',
      name: 'Payroll Ready',
      channel: 'in_app',
      category: 'payroll_locked',
      subjectTemplate: 'Period {{code}} Locked',
      bodyTemplate: 'Payable days prepared for {{code}}.',
      variables: ['code'],
      isActive: true,
    });

    await notifService.updatePreference(client, admin, {
      category: 'payroll_locked',
      inAppEnabled: true,
      emailEnabled: true,
      pushEnabled: false,
      whatsappEnabled: false,
      scope: 'self',
    });

    const sent = await notifService.sendNotification(client, admin, {
      category: 'payroll_locked',
      channels: ['in_app', 'whatsapp'],
      templateCode: 'payroll_done',
      variables: { code: 'PAY-2026-11' },
    });

    expect(sent).toHaveLength(2);
    expect(sent[0]?.status).toBe('sent');
    expect(sent[0]?.subject).toBe('Period PAY-2026-11 Locked');
    expect(sent[0]?.renderedBody).toBe('Payable days prepared for PAY-2026-11.');
    expect(sent[1]?.channel).toBe('whatsapp');
    expect(sent[1]?.status).toBe('skipped');
    expect(mobileNotifs).toHaveLength(1);
  });
});
