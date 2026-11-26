import { randomUUID } from 'node:crypto';
import type { Json, TypedSupabaseClient } from '@timeos/database';
import {
  WHATSAPP_PROVIDER_COST_NOTICE,
  type NotificationChannel,
  type NotificationProviderConfigRecord,
} from '@timeos/shared';

export interface NotificationDispatchPayload {
  organizationId: string;
  category: string;
  recipientUserId: string | null;
  recipientAddress: string | null;
  subject: string | null;
  body: string;
  templateId: string | null;
  metadata: Record<string, unknown>;
}

export interface NotificationDispatchResult {
  status: 'sent' | 'queued' | 'skipped' | 'failed';
  providerName: string;
  providerMessageId: string | null;
  errorMessage: string | null;
}

export interface NotificationProviderAdapter {
  readonly channel: NotificationChannel;
  dispatch(
    supabase: TypedSupabaseClient,
    config: NotificationProviderConfigRecord,
    secret: string | null,
    payload: NotificationDispatchPayload,
  ): Promise<NotificationDispatchResult>;
}

export class InAppNotificationProvider implements NotificationProviderAdapter {
  readonly channel: NotificationChannel = 'in_app';

  async dispatch(
    supabase: TypedSupabaseClient,
    config: NotificationProviderConfigRecord,
    _secret: string | null,
    payload: NotificationDispatchPayload,
  ): Promise<NotificationDispatchResult> {
    const messageId = `inapp-${randomUUID()}`;
    const mappedCategory =
      payload.category === 'announcement'
        ? 'announcement'
        : payload.category === 'leave_status'
          ? 'leave'
          : payload.category === 'overtime_status'
            ? 'overtime'
            : payload.category === 'shift_swap'
              ? 'swap'
              : 'system';

    const { error } = await supabase.from('mobile_notifications').insert({
      organization_id: payload.organizationId,
      user_id: payload.recipientUserId,
      employee_id: null,
      category: mappedCategory,
      title: payload.subject || 'TimeOS Notification',
      body: payload.body,
      metadata: payload.metadata as Json,
    });

    if (error) {
      return {
        status: 'failed',
        providerName: config.providerName,
        providerMessageId: null,
        errorMessage: error.message,
      };
    }

    return {
      status: 'sent',
      providerName: config.providerName,
      providerMessageId: messageId,
      errorMessage: null,
    };
  }
}

export class HttpWebhookChannelProvider implements NotificationProviderAdapter {
  constructor(
    public readonly channel: NotificationChannel,
    private readonly defaultDisabledReason: string,
  ) {}

  async dispatch(
    _supabase: TypedSupabaseClient,
    config: NotificationProviderConfigRecord,
    secret: string | null,
    payload: NotificationDispatchPayload,
  ): Promise<NotificationDispatchResult> {
    if (!config.isEnabled) {
      return {
        status: 'skipped',
        providerName: config.providerName,
        providerMessageId: null,
        errorMessage: this.defaultDisabledReason,
      };
    }

    if (this.channel === 'whatsapp' && !config.endpointUrl) {
      return {
        status: 'failed',
        providerName: config.providerName,
        providerMessageId: null,
        errorMessage: `WhatsApp provider endpoint URL is not configured. ${WHATSAPP_PROVIDER_COST_NOTICE}`,
      };
    }

    if (!config.endpointUrl) {
      return {
        status: 'failed',
        providerName: config.providerName,
        providerMessageId: null,
        errorMessage: `${this.channel} provider requires a configured endpoint URL`,
      };
    }

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-TimeOS-Channel': this.channel,
        'X-TimeOS-Provider': config.providerName,
      };
      if (secret) {
        headers.Authorization = `Bearer ${secret}`;
      }

      const res = await fetch(config.endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          to: payload.recipientAddress ?? payload.recipientUserId,
          from: config.senderIdentity,
          category: payload.category,
          subject: payload.subject,
          body: payload.body,
          metadata: payload.metadata,
        }),
        signal: AbortSignal.timeout(6000),
      });

      if (!res.ok) {
        return {
          status: 'failed',
          providerName: config.providerName,
          providerMessageId: null,
          errorMessage: `External ${this.channel} provider HTTP ${res.status}`,
        };
      }

      return {
        status: 'sent',
        providerName: config.providerName,
        providerMessageId: `${this.channel}-${randomUUID()}`,
        errorMessage: null,
      };
    } catch (err) {
      return {
        status: 'failed',
        providerName: config.providerName,
        providerMessageId: null,
        errorMessage:
          err instanceof Error ? err.message : `Failed calling external ${this.channel} provider`,
      };
    }
  }
}

export function createNotificationProviderRegistry(): Record<
  NotificationChannel,
  NotificationProviderAdapter
> {
  return {
    in_app: new InAppNotificationProvider(),
    email: new HttpWebhookChannelProvider('email', 'Email provider is disabled for organization'),
    push: new HttpWebhookChannelProvider('push', 'Push notification provider is disabled'),
    whatsapp: new HttpWebhookChannelProvider(
      'whatsapp',
      `WhatsApp Business channel disabled. ${WHATSAPP_PROVIDER_COST_NOTICE}`,
    ),
  };
}
