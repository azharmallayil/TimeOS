import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Json, TypedSupabaseClient } from '@timeos/database';
import {
  decryptDeviceSecret,
  encryptDeviceSecret,
  hashCredentialSecret,
} from '@timeos/device-adapters';
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
  type AuthContext,
  type IntegrationApiKeyRecord,
  type IntegrationApiKeyScope,
  type IntegrationLogRecord,
  type WebhookEventType,
  type WebhookSubscriptionRecord,
} from '@timeos/shared';
import type {
  BulkImportEmployeesInput,
  CreateApiKeyInput,
  CreateWebhookSubscriptionInput,
  IntegrationLogsQueryInput,
  UpdateWebhookSubscriptionInput,
} from '@timeos/validation';
import { AuditService } from '../audit/audit.service';
import { EmployeesService } from '../employees/employees.service';
import { ReportsService } from '../reports/reports.service';
import { SupabaseService } from '../supabase/supabase.service';
import { WebhookDispatcherService } from './webhook-dispatcher.service';
import { resolveServerEncryptionKey } from '../common/security/encryption-key.helper';

@Injectable()
export class IntegrationsService {
  private readonly encryptionKey: string;

  constructor(
    private readonly auditService: AuditService,
    private readonly supabaseService: SupabaseService,
    private readonly configService: ConfigService,
    private readonly webhookDispatcher: WebhookDispatcherService,
    private readonly employeesService: EmployeesService,
    private readonly reportsService: ReportsService,
  ) {
    this.encryptionKey = resolveServerEncryptionKey(this.configService);
  }

  private getWriter(fallback: TypedSupabaseClient): TypedSupabaseClient {
    return this.supabaseService.hasAdminClient() ? this.supabaseService.getAdminClient() : fallback;
  }

  private buildApiKeyAuthContext(
    orgId: string,
    actorUserId: string,
    scopes: IntegrationApiKeyScope[],
  ): AuthContext {
    const permissions = ['organizations.read'];
    if (scopes.includes('employees:read')) permissions.push('employees.read');
    if (scopes.includes('employees:write')) permissions.push('employees.read', 'employees.manage');
    if (scopes.includes('attendance:read')) permissions.push('attendance.read');
    if (scopes.includes('payroll:export')) permissions.push('reports.read', 'attendance.read');

    return {
      user: {
        id: actorUserId,
        email: `api-key@${orgId.slice(0, 8)}.integration`,
        isActive: true,
        isPlatformAdmin: false,
      },
      profile: {
        id: actorUserId,
        firstName: 'Integration',
        lastName: 'API Key',
        displayName: 'REST Integration Key',
        phone: null,
        avatarUrl: null,
        preferredLocale: 'en',
        preferredTimezone: 'UTC',
        defaultOrganizationId: orgId,
      },
      activeOrganizationId: orgId,
      activeMembership: {
        id: actorUserId,
        organizationId: orgId,
        organizationName: 'API Integration Context',
        organizationSlug: 'api-integration',
        roleCode: 'company_admin',
        roleName: 'Integration Client',
        hierarchyLevel: 70,
        branchScopeMode: 'all',
        branchIds: [],
        employeeId: null,
        status: 'active',
        isActive: true,
        permissions,
      },
      memberships: [],
      permissions,
    };
  }

  // ─── API Key Management ──────────────────────────────────────────────────
  async listApiKeys(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<IntegrationApiKeyRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('integration_api_keys')
      .select('id, organization_id, name, key_prefix, scopes, is_active, expires_at, last_used_at, revoked_at, created_at')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false });

    if (error) throw new ValidationError(error.message);

    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      name: row.name,
      keyPrefix: row.key_prefix,
      scopes: (row.scopes ?? []) as IntegrationApiKeyScope[],
      isActive: row.is_active,
      expiresAt: row.expires_at ? new Date(row.expires_at) : null,
      lastUsedAt: row.last_used_at ? new Date(row.last_used_at) : null,
      revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
      createdAt: new Date(row.created_at),
    }));
  }

  async createApiKey(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateApiKeyInput,
  ): Promise<{ apiKey: IntegrationApiKeyRecord; plaintextKey: string }> {
    const orgId = authContext.activeOrganizationId as string;
    const plaintextKey = `tos_live_${randomBytes(24).toString('base64url')}`;
    const keyPrefix = plaintextKey.slice(0, 16);
    const keyHash = hashCredentialSecret(plaintextKey);

    const { data, error } = await supabase
      .from('integration_api_keys')
      .insert({
        organization_id: orgId,
        name: input.name,
        key_prefix: keyPrefix,
        key_hash: keyHash,
        scopes: input.scopes,
        expires_at: input.expiresAt ?? null,
        created_by: authContext.user.id,
      })
      .select('id, organization_id, name, key_prefix, scopes, is_active, expires_at, last_used_at, revoked_at, created_at')
      .single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'integration.api_key_created',
      entityType: 'integration_api_key',
      entityId: data.id,
      metadata: { name: data.name, keyPrefix: data.key_prefix, scopes: data.scopes },
    });

    return {
      apiKey: {
        id: data.id,
        organizationId: data.organization_id,
        name: data.name,
        keyPrefix: data.key_prefix,
        scopes: (data.scopes ?? []) as IntegrationApiKeyScope[],
        isActive: data.is_active,
        expiresAt: data.expires_at ? new Date(data.expires_at) : null,
        lastUsedAt: null,
        revokedAt: null,
        createdAt: new Date(data.created_at),
      },
      plaintextKey,
    };
  }

  async revokeApiKey(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    keyId: string,
  ): Promise<void> {
    const orgId = authContext.activeOrganizationId as string;
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('integration_api_keys')
      .update({
        is_active: false,
        revoked_at: nowIso,
        revoked_by: authContext.user.id,
      })
      .eq('id', keyId)
      .eq('organization_id', orgId)
      .select('id')
      .maybeSingle();

    if (error) throw new ValidationError(error.message);
    if (!data) throw new NotFoundError('IntegrationApiKey', keyId);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'integration.api_key_revoked',
      entityType: 'integration_api_key',
      entityId: keyId,
      metadata: {},
    });
  }

  // ─── Webhook Subscriptions & Retries ─────────────────────────────────────
  private mapWebhook(row: {
    id: string;
    organization_id: string;
    name: string;
    target_url: string;
    events: string[];
    secret_prefix: string;
    max_retries: number;
    is_active: boolean;
    last_delivery_at: string | null;
    last_delivery_status: string | null;
    created_at: string;
    updated_at: string;
  }): WebhookSubscriptionRecord {
    return {
      id: row.id,
      organizationId: row.organization_id,
      name: row.name,
      targetUrl: row.target_url,
      events: (row.events ?? []) as WebhookEventType[],
      secretPrefix: row.secret_prefix,
      maxRetries: row.max_retries,
      isActive: row.is_active,
      lastDeliveryAt: row.last_delivery_at ? new Date(row.last_delivery_at) : null,
      lastDeliveryStatus: row.last_delivery_status,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  async listWebhooks(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<WebhookSubscriptionRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('webhook_subscriptions')
      .select('id, organization_id, name, target_url, events, secret_prefix, max_retries, is_active, last_delivery_at, last_delivery_status, created_at, updated_at')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false });

    if (error) throw new ValidationError(error.message);
    return (data ?? []).map((r) => this.mapWebhook(r));
  }

  async createWebhook(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateWebhookSubscriptionInput,
  ): Promise<{ webhook: WebhookSubscriptionRecord; signingSecret: string }> {
    const orgId = authContext.activeOrganizationId as string;
    const signingSecret = `whsec_${randomBytes(24).toString('base64url')}`;
    const secretPrefix = signingSecret.slice(0, 12);
    const encrypted = encryptDeviceSecret(signingSecret, this.encryptionKey);

    const { data, error } = await supabase
      .from('webhook_subscriptions')
      .insert({
        organization_id: orgId,
        name: input.name,
        target_url: input.targetUrl,
        events: input.events,
        signing_secret_encrypted: encrypted,
        secret_prefix: secretPrefix,
        max_retries: input.maxRetries,
        is_active: input.isActive,
        created_by: authContext.user.id,
      })
      .select('id, organization_id, name, target_url, events, secret_prefix, max_retries, is_active, last_delivery_at, last_delivery_status, created_at, updated_at')
      .single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'integration.webhook_created',
      entityType: 'webhook_subscription',
      entityId: data.id,
      metadata: { name: data.name, targetUrl: data.target_url, events: data.events },
    });

    return { webhook: this.mapWebhook(data), signingSecret };
  }

  async updateWebhook(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    webhookId: string,
    input: UpdateWebhookSubscriptionInput,
  ): Promise<WebhookSubscriptionRecord> {
    const orgId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('webhook_subscriptions')
      .update({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.targetUrl !== undefined ? { target_url: input.targetUrl } : {}),
        ...(input.events !== undefined ? { events: input.events } : {}),
        ...(input.maxRetries !== undefined ? { max_retries: input.maxRetries } : {}),
        ...(input.isActive !== undefined ? { is_active: input.isActive } : {}),
      })
      .eq('id', webhookId)
      .eq('organization_id', orgId)
      .select('id, organization_id, name, target_url, events, secret_prefix, max_retries, is_active, last_delivery_at, last_delivery_status, created_at, updated_at')
      .maybeSingle();

    if (error) throw new ValidationError(error.message);
    if (!data) throw new NotFoundError('WebhookSubscription', webhookId);

    return this.mapWebhook(data);
  }

  async deleteWebhook(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    webhookId: string,
  ): Promise<void> {
    const orgId = authContext.activeOrganizationId as string;
    const { error } = await supabase
      .from('webhook_subscriptions')
      .delete()
      .eq('id', webhookId)
      .eq('organization_id', orgId);

    if (error) throw new ValidationError(error.message);
  }

  async testWebhook(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    webhookId: string,
  ) {
    const orgId = authContext.activeOrganizationId as string;
    const { data: sub } = await supabase
      .from('webhook_subscriptions')
      .select('*')
      .eq('id', webhookId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!sub) throw new NotFoundError('WebhookSubscription', webhookId);

    let secret = '';
    try {
      secret = decryptDeviceSecret(sub.signing_secret_encrypted, this.encryptionKey);
    } catch {
      secret = sub.secret_prefix;
    }

    const deliveryId = `test-${Date.now()}`;
    const bodyText = JSON.stringify({
      id: deliveryId,
      event: 'webhook.test',
      organizationId: orgId,
      timestamp: new Date().toISOString(),
      data: { message: 'TimeOS webhook connectivity test' },
    });

    const outcome = await this.webhookDispatcher.deliverOnce({
      targetUrl: sub.target_url,
      secret,
      eventType: 'webhook.test',
      deliveryId,
      bodyText,
      attemptNumber: 1,
      maxRetries: sub.max_retries,
    });

    const writer = this.getWriter(supabase);
    const { data: logRow } = await writer
      .from('integration_logs')
      .insert({
        organization_id: orgId,
        direction: 'outbound',
        channel: 'webhook',
        event_type: 'webhook.test',
        webhook_subscription_id: sub.id,
        status: outcome.status,
        http_status: outcome.httpStatus,
        attempt_count: 1,
        max_attempts: Math.max(1, sub.max_retries + 1),
        next_retry_at: outcome.nextRetryAt,
        request_summary: { deliveryId, targetUrl: sub.target_url } as Json,
        response_summary: outcome.responseSummary as Json,
        error_message: outcome.errorMessage,
        last_attempt_at: new Date().toISOString(),
      })
      .select('*')
      .single();

    return {
      delivered: outcome.delivered,
      status: outcome.status,
      httpStatus: outcome.httpStatus,
      errorMessage: outcome.errorMessage,
      logId: logRow?.id ?? deliveryId,
    };
  }

  async listLogs(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    query: IntegrationLogsQueryInput,
  ): Promise<IntegrationLogRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    let q = supabase
      .from('integration_logs')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .limit(query.limit);

    if (query.direction) q = q.eq('direction', query.direction);
    if (query.channel) q = q.eq('channel', query.channel);
    if (query.status) q = q.eq('status', query.status);

    const { data, error } = await q;
    if (error) throw new ValidationError(error.message);

    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      direction: row.direction as 'inbound' | 'outbound',
      channel: row.channel as IntegrationLogRecord['channel'],
      eventType: row.event_type,
      webhookSubscriptionId: row.webhook_subscription_id,
      apiKeyId: row.api_key_id,
      status: row.status as IntegrationLogRecord['status'],
      httpStatus: row.http_status,
      attemptCount: row.attempt_count,
      maxAttempts: row.max_attempts,
      nextRetryAt: row.next_retry_at ? new Date(row.next_retry_at) : null,
      requestSummary:
        row.request_summary &&
        typeof row.request_summary === 'object' &&
        !Array.isArray(row.request_summary)
          ? (row.request_summary as Record<string, unknown>)
          : {},
      responseSummary:
        row.response_summary &&
        typeof row.response_summary === 'object' &&
        !Array.isArray(row.response_summary)
          ? (row.response_summary as Record<string, unknown>)
          : {},
      errorMessage: row.error_message,
      lastAttemptAt: new Date(row.last_attempt_at),
      createdAt: new Date(row.created_at),
    }));
  }

  async retryWebhookDelivery(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    logId: string,
  ): Promise<IntegrationLogRecord> {
    const orgId = authContext.activeOrganizationId as string;
    const writer = this.getWriter(supabase);

    const { data: logRow } = await writer
      .from('integration_logs')
      .select('*')
      .eq('id', logId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!logRow) throw new NotFoundError('IntegrationLog', logId);
    if (logRow.channel !== 'webhook' || !logRow.webhook_subscription_id) {
      throw new ValidationError('Only outbound webhook deliveries can be retried');
    }
    if (logRow.status === 'delivered') {
      throw new ValidationError('Webhook delivery has already succeeded');
    }

    const { data: sub } = await writer
      .from('webhook_subscriptions')
      .select('*')
      .eq('id', logRow.webhook_subscription_id)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!sub) throw new NotFoundError('WebhookSubscription', logRow.webhook_subscription_id);

    let secret = '';
    try {
      secret = decryptDeviceSecret(sub.signing_secret_encrypted, this.encryptionKey);
    } catch {
      secret = sub.secret_prefix;
    }

    const reqSummary =
      logRow.request_summary &&
      typeof logRow.request_summary === 'object' &&
      !Array.isArray(logRow.request_summary)
        ? (logRow.request_summary as Record<string, unknown>)
        : {};
    const nextAttempt = logRow.attempt_count + 1;
    const bodyText = JSON.stringify({
      id: reqSummary.deliveryId ?? logRow.id,
      event: logRow.event_type,
      organizationId: orgId,
      retryAttempt: nextAttempt,
      timestamp: new Date().toISOString(),
      data: reqSummary.payload ?? {},
    });

    const outcome = await this.webhookDispatcher.deliverOnce({
      targetUrl: sub.target_url,
      secret,
      eventType: logRow.event_type,
      deliveryId: String(reqSummary.deliveryId ?? logRow.id),
      bodyText,
      attemptNumber: nextAttempt,
      maxRetries: Math.max(logRow.max_attempts - 1, sub.max_retries),
    });

    const { data: updated, error } = await writer
      .from('integration_logs')
      .update({
        status: outcome.status,
        http_status: outcome.httpStatus,
        attempt_count: nextAttempt,
        next_retry_at: outcome.nextRetryAt,
        response_summary: outcome.responseSummary as Json,
        error_message: outcome.errorMessage,
        last_attempt_at: new Date().toISOString(),
      })
      .eq('id', logId)
      .eq('organization_id', orgId)
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    return {
      id: updated.id,
      organizationId: updated.organization_id,
      direction: updated.direction as 'inbound' | 'outbound',
      channel: updated.channel as IntegrationLogRecord['channel'],
      eventType: updated.event_type,
      webhookSubscriptionId: updated.webhook_subscription_id,
      apiKeyId: updated.api_key_id,
      status: updated.status as IntegrationLogRecord['status'],
      httpStatus: updated.http_status,
      attemptCount: updated.attempt_count,
      maxAttempts: updated.max_attempts,
      nextRetryAt: updated.next_retry_at ? new Date(updated.next_retry_at) : null,
      requestSummary: reqSummary,
      responseSummary: outcome.responseSummary,
      errorMessage: updated.error_message,
      lastAttemptAt: new Date(updated.last_attempt_at),
      createdAt: new Date(updated.created_at),
    };
  }

  // ─── External API Key Authenticated REST Actions ──────────────────────────
  async listExternalEmployees(
    supabase: TypedSupabaseClient,
    organizationId: string,
    apiKeyId: string,
    scopes: IntegrationApiKeyScope[],
  ) {
    if (!scopes.includes('employees:read') && !scopes.includes('employees:write')) {
      throw new ForbiddenError('Missing employees:read scope');
    }

    const { data: keyMeta } = await supabase
      .from('integration_api_keys')
      .select('created_by')
      .eq('id', apiKeyId)
      .maybeSingle();
    const actorId = keyMeta?.created_by ?? '';
    const authCtx = this.buildApiKeyAuthContext(organizationId, actorId, scopes);

    const res = await this.employeesService.listEmployees(supabase, authCtx, {
      page: 1,
      limit: 200,
      sortOrder: 'asc',
    });

    await supabase.from('integration_logs').insert({
      organization_id: organizationId,
      direction: 'inbound',
      channel: 'rest_api',
      event_type: 'employees.list',
      api_key_id: apiKeyId,
      status: 'completed',
      http_status: 200,
      request_summary: { limit: 200 } as Json,
      response_summary: { returned: res.items.length, total: res.total } as Json,
    });

    return res;
  }

  async importExternalEmployees(
    supabase: TypedSupabaseClient,
    organizationId: string,
    apiKeyId: string,
    scopes: IntegrationApiKeyScope[],
    body: BulkImportEmployeesInput,
  ) {
    const { data: keyMeta } = await supabase
      .from('integration_api_keys')
      .select('created_by')
      .eq('id', apiKeyId)
      .maybeSingle();
    const actorId = keyMeta?.created_by ?? '';
    const authCtx = this.buildApiKeyAuthContext(organizationId, actorId, scopes);

    const result = await this.employeesService.bulkImportEmployees(supabase, authCtx, body);

    await supabase.from('integration_logs').insert({
      organization_id: organizationId,
      direction: 'inbound',
      channel: 'employee_import',
      event_type: 'employee.imported',
      api_key_id: apiKeyId,
      status: result.errorCount > 0 && result.createdCount === 0 ? 'failed' : 'completed',
      http_status: 200,
      request_summary: { dryRun: body.dryRun, fileType: body.fileType } as Json,
      response_summary: {
        totalRows: result.totalRows,
        createdCount: result.createdCount,
        errorCount: result.errorCount,
      } as Json,
    });

    return result;
  }

  async listExternalAttendance(
    supabase: TypedSupabaseClient,
    organizationId: string,
    apiKeyId: string,
    startDate?: string,
    endDate?: string,
  ) {
    const today = new Date().toISOString().slice(0, 10);
    const from = startDate ?? `${today.slice(0, 7)}-01`;
    const to = endDate ?? today;

    const { data, error } = await supabase
      .from('attendance_daily_summaries')
      .select('id, employee_id, branch_id, work_date, status, first_in_utc, last_out_utc, net_work_minutes, overtime_minutes, late_minutes, early_leave_minutes')
      .eq('organization_id', organizationId)
      .gte('work_date', from)
      .lte('work_date', to)
      .order('work_date', { ascending: false })
      .limit(500);

    if (error) throw new ValidationError(error.message);

    await supabase.from('integration_logs').insert({
      organization_id: organizationId,
      direction: 'inbound',
      channel: 'rest_api',
      event_type: 'attendance.query',
      api_key_id: apiKeyId,
      status: 'completed',
      http_status: 200,
      request_summary: { startDate: from, endDate: to } as Json,
      response_summary: { rows: (data ?? []).length } as Json,
    });

    return { items: data ?? [], startDate: from, endDate: to };
  }

  async exportExternalPayroll(
    supabase: TypedSupabaseClient,
    organizationId: string,
    apiKeyId: string,
    scopes: IntegrationApiKeyScope[],
    payrollPeriodId?: string,
    format: 'json' | 'xlsx' | 'pdf' | 'csv' = 'json',
  ) {
    const { data: keyMeta } = await supabase
      .from('integration_api_keys')
      .select('created_by')
      .eq('id', apiKeyId)
      .maybeSingle();
    const actorId = keyMeta?.created_by ?? '';
    const authCtx = this.buildApiKeyAuthContext(organizationId, actorId, scopes);

    const exported = await this.reportsService.exportReport(supabase, authCtx, {
      reportType: 'payroll_summary',
      format,
      payrollPeriodId,
    });

    await supabase.from('integration_logs').insert({
      organization_id: organizationId,
      direction: 'outbound',
      channel: 'payroll_export',
      event_type: 'payroll.exported',
      api_key_id: apiKeyId,
      status: 'completed',
      http_status: 200,
      request_summary: { payrollPeriodId: payrollPeriodId ?? 'latest', format } as Json,
      response_summary: {
        rowCount: exported.dataset.rows.length,
        fileSha256: exported.fileSha256,
      } as Json,
    });

    return exported;
  }
}
