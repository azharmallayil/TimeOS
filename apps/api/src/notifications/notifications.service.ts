import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Json, TypedSupabaseClient } from '@timeos/database';
import { decryptDeviceSecret, encryptDeviceSecret } from '@timeos/device-adapters';
import {
  ForbiddenError,
  ValidationError,
  WHATSAPP_PROVIDER_COST_NOTICE,
  type AuthContext,
  type NotificationChannel,
  type NotificationDeliveryRecord,
  type NotificationPreferenceCategory,
  type NotificationPreferenceRecord,
  type NotificationProviderConfigRecord,
  type NotificationTemplateRecord,
} from '@timeos/shared';
import type {
  SendNotificationInput,
  UpdateNotificationPreferenceInput,
  UpdateNotificationProviderInput,
  UpsertNotificationTemplateInput,
} from '@timeos/validation';
import { AuditService } from '../audit/audit.service';
import { SupabaseService } from '../supabase/supabase.service';
import { hasHrAdminPermission } from '../workforce/workforce-scope.helper';
import { createNotificationProviderRegistry } from './notifications.providers';
import { resolveServerEncryptionKey } from '../common/security/encryption-key.helper';

const DEFAULT_CHANNELS: Array<{
  channel: NotificationChannel;
  providerName: string;
  isEnabled: boolean;
  isPaidExternalProvider: boolean;
  costNotice: string | null;
}> = [
  {
    channel: 'in_app',
    providerName: 'timeos_in_app',
    isEnabled: true,
    isPaidExternalProvider: false,
    costNotice: null,
  },
  {
    channel: 'email',
    providerName: 'webhook_smtp_relay',
    isEnabled: false,
    isPaidExternalProvider: false,
    costNotice: 'Requires configured transactional email relay/webhook endpoint.',
  },
  {
    channel: 'push',
    providerName: 'web_push_relay',
    isEnabled: false,
    isPaidExternalProvider: false,
    costNotice: 'Requires configured VAPID/push relay endpoint.',
  },
  {
    channel: 'whatsapp',
    providerName: 'meta_cloud_api',
    isEnabled: false,
    isPaidExternalProvider: true,
    costNotice: WHATSAPP_PROVIDER_COST_NOTICE,
  },
];

@Injectable()
export class NotificationsService {
  private readonly encryptionKey: string;
  private readonly adapters = createNotificationProviderRegistry();

  constructor(
    private readonly auditService: AuditService,
    private readonly supabaseService: SupabaseService,
    private readonly configService: ConfigService,
  ) {
    this.encryptionKey = resolveServerEncryptionKey(this.configService);
  }

  private getWriter(fallback: TypedSupabaseClient): TypedSupabaseClient {
    return this.supabaseService.hasAdminClient() ? this.supabaseService.getAdminClient() : fallback;
  }

  private renderTemplateText(template: string, variables: Record<string, string>): string {
    return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, key: string) => {
      return variables[key] ?? '';
    });
  }

  async listProviders(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<NotificationProviderConfigRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('notification_provider_configs')
      .select('*')
      .eq('organization_id', orgId);

    if (error) throw new ValidationError(error.message);

    const byChannel = new Map((data ?? []).map((row) => [row.channel, row]));
    return DEFAULT_CHANNELS.map((def) => {
      const existing = byChannel.get(def.channel);
      if (!existing) {
        return {
          organizationId: orgId,
          channel: def.channel,
          providerName: def.providerName,
          isEnabled: def.isEnabled,
          isPaidExternalProvider: def.isPaidExternalProvider,
          costNotice: def.costNotice,
          endpointUrl: null,
          senderIdentity: null,
          configMetadata: {},
          hasSecretConfigured: false,
        };
      }
      return {
        id: existing.id,
        organizationId: existing.organization_id,
        channel: existing.channel as NotificationChannel,
        providerName: existing.provider_name,
        isEnabled: existing.is_enabled,
        isPaidExternalProvider:
          existing.channel === 'whatsapp' ? true : existing.is_paid_external_provider,
        costNotice:
          existing.channel === 'whatsapp'
            ? existing.cost_notice || WHATSAPP_PROVIDER_COST_NOTICE
            : existing.cost_notice,
        endpointUrl: existing.endpoint_url,
        senderIdentity: existing.sender_identity,
        configMetadata:
          existing.config_metadata &&
          typeof existing.config_metadata === 'object' &&
          !Array.isArray(existing.config_metadata)
            ? (existing.config_metadata as Record<string, unknown>)
            : {},
        hasSecretConfigured: Boolean(existing.secret_ciphertext),
        updatedAt: new Date(existing.updated_at),
      };
    });
  }

  async updateProvider(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    channel: NotificationChannel,
    input: UpdateNotificationProviderInput,
  ): Promise<NotificationProviderConfigRecord> {
    if (!authContext.permissions.includes('organizations.manage')) {
      throw new ForbiddenError('Only organization admins can configure notification providers');
    }

    if (channel === 'whatsapp' && input.isEnabled) {
      if (!input.acknowledgePaidExternalProvider) {
        throw new ValidationError(
          `WhatsApp Business cannot be enabled without acknowledging paid external provider terms: ${WHATSAPP_PROVIDER_COST_NOTICE}`,
        );
      }
      if (!input.endpointUrl) {
        throw new ValidationError(
          'WhatsApp Business requires a configured BSP or Meta Cloud API endpointUrl',
        );
      }
    }

    const orgId = authContext.activeOrganizationId as string;
    const secretCiphertext =
      input.apiSecret && input.apiSecret.trim().length > 0
        ? encryptDeviceSecret(input.apiSecret.trim(), this.encryptionKey)
        : undefined;

    const { data, error } = await supabase
      .from('notification_provider_configs')
      .upsert(
        {
          organization_id: orgId,
          channel,
          provider_name: input.providerName,
          is_enabled: input.isEnabled,
          is_paid_external_provider: channel === 'whatsapp',
          cost_notice: channel === 'whatsapp' ? WHATSAPP_PROVIDER_COST_NOTICE : null,
          endpoint_url: input.endpointUrl ?? null,
          sender_identity: input.senderIdentity ?? null,
          config_metadata: (input.configMetadata ?? {}) as Json,
          ...(secretCiphertext ? { secret_ciphertext: secretCiphertext } : {}),
          updated_by: authContext.user.id,
        },
        { onConflict: 'organization_id,channel' },
      )
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'notifications.provider_updated',
      entityType: 'notification_provider_config',
      entityId: data.id,
      metadata: {
        channel,
        providerName: data.provider_name,
        isEnabled: data.is_enabled,
        isPaidExternalProvider: data.is_paid_external_provider,
      },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      channel: data.channel as NotificationChannel,
      providerName: data.provider_name,
      isEnabled: data.is_enabled,
      isPaidExternalProvider: data.is_paid_external_provider,
      costNotice: data.cost_notice,
      endpointUrl: data.endpoint_url,
      senderIdentity: data.sender_identity,
      configMetadata:
        data.config_metadata &&
        typeof data.config_metadata === 'object' &&
        !Array.isArray(data.config_metadata)
          ? (data.config_metadata as Record<string, unknown>)
          : {},
      hasSecretConfigured: Boolean(data.secret_ciphertext),
      updatedAt: new Date(data.updated_at),
    };
  }

  async listTemplates(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<NotificationTemplateRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('notification_templates')
      .select('*')
      .eq('organization_id', orgId)
      .order('code', { ascending: true });

    if (error) throw new ValidationError(error.message);

    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      code: row.code,
      name: row.name,
      channel: row.channel as NotificationChannel,
      category: row.category as NotificationPreferenceCategory,
      subjectTemplate: row.subject_template,
      bodyTemplate: row.body_template,
      variables: row.variables ?? [],
      isActive: row.is_active,
      updatedAt: new Date(row.updated_at),
    }));
  }

  async upsertTemplate(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: UpsertNotificationTemplateInput,
  ): Promise<NotificationTemplateRecord> {
    if (!hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Insufficient permissions to configure notification templates');
    }
    const orgId = authContext.activeOrganizationId as string;

    const { data, error } = await supabase
      .from('notification_templates')
      .upsert(
        {
          organization_id: orgId,
          code: input.code,
          name: input.name,
          channel: input.channel,
          category: input.category,
          subject_template: input.subjectTemplate ?? null,
          body_template: input.bodyTemplate,
          variables: input.variables,
          is_active: input.isActive,
          updated_by: authContext.user.id,
        },
        { onConflict: 'organization_id,code,channel' },
      )
      .select('*')
      .single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'notifications.template_upserted',
      entityType: 'notification_template',
      entityId: data.id,
      metadata: { code: data.code, channel: data.channel },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      code: data.code,
      name: data.name,
      channel: data.channel as NotificationChannel,
      category: data.category as NotificationPreferenceCategory,
      subjectTemplate: data.subject_template,
      bodyTemplate: data.body_template,
      variables: data.variables ?? [],
      isActive: data.is_active,
      updatedAt: new Date(data.updated_at),
    };
  }

  async listPreferences(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<NotificationPreferenceRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('notification_preferences')
      .select('*')
      .eq('organization_id', orgId)
      .or(`user_id.eq.${authContext.user.id},user_id.is.null`)
      .order('category', { ascending: true });

    if (error) throw new ValidationError(error.message);

    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      userId: row.user_id,
      category: row.category as NotificationPreferenceCategory,
      inAppEnabled: row.in_app_enabled,
      emailEnabled: row.email_enabled,
      pushEnabled: row.push_enabled,
      whatsappEnabled: row.whatsapp_enabled,
      updatedAt: new Date(row.updated_at),
    }));
  }

  async updatePreference(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: UpdateNotificationPreferenceInput,
  ): Promise<NotificationPreferenceRecord> {
    const orgId = authContext.activeOrganizationId as string;
    if (input.scope === 'org_default' && !authContext.permissions.includes('organizations.manage')) {
      throw new ForbiddenError('Only organization admins can update default notification policies');
    }

    const targetUserId = input.scope === 'org_default' ? null : authContext.user.id;
    let existingQuery = supabase
      .from('notification_preferences')
      .select('id')
      .eq('organization_id', orgId)
      .eq('category', input.category);

    existingQuery = targetUserId
      ? existingQuery.eq('user_id', targetUserId)
      : existingQuery.is('user_id', null);

    const { data: existing } = await existingQuery.maybeSingle();

    const payload = {
      organization_id: orgId,
      user_id: targetUserId,
      category: input.category,
      in_app_enabled: input.inAppEnabled,
      email_enabled: input.emailEnabled,
      push_enabled: input.pushEnabled,
      whatsapp_enabled: input.whatsappEnabled,
    };

    const { data, error } = existing
      ? await supabase
          .from('notification_preferences')
          .update(payload)
          .eq('id', existing.id)
          .select('*')
          .single()
      : await supabase.from('notification_preferences').insert(payload).select('*').single();

    if (error) throw new ValidationError(error.message);

    return {
      id: data.id,
      organizationId: data.organization_id,
      userId: data.user_id,
      category: data.category as NotificationPreferenceCategory,
      inAppEnabled: data.in_app_enabled,
      emailEnabled: data.email_enabled,
      pushEnabled: data.push_enabled,
      whatsappEnabled: data.whatsapp_enabled,
      updatedAt: new Date(data.updated_at),
    };
  }

  async listDeliveries(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<NotificationDeliveryRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    let q = supabase
      .from('notification_deliveries')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (!hasHrAdminPermission(authContext)) {
      q = q.eq('recipient_user_id', authContext.user.id);
    }

    const { data, error } = await q;
    if (error) throw new ValidationError(error.message);

    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      channel: row.channel as NotificationChannel,
      providerName: row.provider_name,
      templateId: row.template_id,
      recipientUserId: row.recipient_user_id,
      recipientAddress: row.recipient_address,
      category: row.category,
      subject: row.subject,
      renderedBody: row.rendered_body,
      status: row.status as NotificationDeliveryRecord['status'],
      providerMessageId: row.provider_message_id,
      errorMessage: row.error_message,
      createdAt: new Date(row.created_at),
    }));
  }

  async sendNotification(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: SendNotificationInput,
  ): Promise<NotificationDeliveryRecord[]> {
    if (!hasHrAdminPermission(authContext) && !authContext.permissions.includes('attendance.approve')) {
      throw new ForbiddenError('Insufficient permissions to dispatch multi-channel notifications');
    }

    const orgId = authContext.activeOrganizationId as string;
    const writer = this.getWriter(supabase);
    const [providers, rawProviderRows, templates, prefs] = await Promise.all([
      this.listProviders(supabase, authContext),
      writer
        .from('notification_provider_configs')
        .select('channel, secret_ciphertext')
        .eq('organization_id', orgId),
      this.listTemplates(supabase, authContext),
      writer
        .from('notification_preferences')
        .select('*')
        .eq('organization_id', orgId)
        .eq('category', input.category),
    ]);

    const secretMap = new Map<string, string | null>();
    for (const row of rawProviderRows.data ?? []) {
      if (row.secret_ciphertext) {
        try {
          secretMap.set(
            row.channel,
            decryptDeviceSecret(row.secret_ciphertext, this.encryptionKey),
          );
        } catch {
          secretMap.set(row.channel, null);
        }
      }
    }

    const recipientUserId = input.recipientUserId ?? authContext.user.id;
    const userPref =
      (prefs.data ?? []).find((p) => p.user_id === recipientUserId) ??
      (prefs.data ?? []).find((p) => p.user_id === null);

    const deliverables: NotificationDeliveryRecord[] = [];

    for (const channel of input.channels) {
      const config = providers.find((p) => p.channel === channel)!;
      const tpl = input.templateCode
        ? templates.find((t) => t.code === input.templateCode && t.channel === channel && t.isActive)
        : undefined;

      const subject = tpl?.subjectTemplate
        ? this.renderTemplateText(tpl.subjectTemplate, input.variables)
        : (input.subject ?? `TimeOS ${input.category.replace('_', ' ')}`);
      const body = tpl
        ? this.renderTemplateText(tpl.bodyTemplate, input.variables)
        : this.renderTemplateText(input.body ?? subject, input.variables);

      const channelOptedOut =
        userPref &&
        ((channel === 'in_app' && !userPref.in_app_enabled) ||
          (channel === 'email' && !userPref.email_enabled) ||
          (channel === 'push' && !userPref.push_enabled) ||
          (channel === 'whatsapp' && !userPref.whatsapp_enabled));

      let outcome;
      if (channelOptedOut) {
        outcome = {
          status: 'skipped' as const,
          providerName: config.providerName,
          providerMessageId: null,
          errorMessage: 'Suppressed by recipient notification preference',
        };
      } else {
        const adapter = this.adapters[channel];
        outcome = await adapter.dispatch(writer, config, secretMap.get(channel) ?? null, {
          organizationId: orgId,
          category: input.category,
          recipientUserId,
          recipientAddress: input.recipientAddress ?? null,
          subject,
          body,
          templateId: tpl?.id ?? null,
          metadata: input.variables,
        });
      }

      const { data: deliveryRow, error: delErr } = await writer
        .from('notification_deliveries')
        .insert({
          organization_id: orgId,
          channel,
          provider_name: outcome.providerName,
          template_id: tpl?.id ?? null,
          recipient_user_id: recipientUserId,
          recipient_address: input.recipientAddress ?? null,
          category: input.category,
          subject,
          rendered_body: body,
          status: outcome.status,
          provider_message_id: outcome.providerMessageId,
          error_message: outcome.errorMessage,
          metadata: input.variables as Json,
          created_by: authContext.user.id,
        })
        .select('*')
        .single();

      if (delErr) throw new ValidationError(delErr.message);

      deliverables.push({
        id: deliveryRow.id,
        organizationId: deliveryRow.organization_id,
        channel: deliveryRow.channel as NotificationChannel,
        providerName: deliveryRow.provider_name,
        templateId: deliveryRow.template_id,
        recipientUserId: deliveryRow.recipient_user_id,
        recipientAddress: deliveryRow.recipient_address,
        category: deliveryRow.category,
        subject: deliveryRow.subject,
        renderedBody: deliveryRow.rendered_body,
        status: deliveryRow.status as NotificationDeliveryRecord['status'],
        providerMessageId: deliveryRow.provider_message_id,
        errorMessage: deliveryRow.error_message,
        createdAt: new Date(deliveryRow.created_at),
      });
    }

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'notifications.dispatched',
      entityType: 'notification_delivery',
      metadata: {
        category: input.category,
        channels: input.channels,
        results: deliverables.map((d) => ({ channel: d.channel, status: d.status })),
      },
    });

    return deliverables;
  }
}
