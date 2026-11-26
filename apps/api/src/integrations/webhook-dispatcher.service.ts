import { createHmac, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Json, TypedSupabaseClient } from '@timeos/database';
import { decryptDeviceSecret } from '@timeos/device-adapters';
import type { WebhookEventType } from '@timeos/shared';
import { SupabaseService } from '../supabase/supabase.service';
import { resolveServerEncryptionKey } from '../common/security/encryption-key.helper';

export interface WebhookDispatchResult {
  subscriptionId: string;
  delivered: boolean;
  httpStatus: number | null;
  status: 'delivered' | 'retrying' | 'dead_letter';
  logId: string;
  errorMessage: string | null;
}

@Injectable()
export class WebhookDispatcherService {
  private readonly encryptionKey: string;

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly configService: ConfigService,
  ) {
    this.encryptionKey = resolveServerEncryptionKey(this.configService);
  }

  private getWriter(fallback: TypedSupabaseClient): TypedSupabaseClient {
    return this.supabaseService.hasAdminClient() ? this.supabaseService.getAdminClient() : fallback;
  }

  signPayload(secret: string, bodyText: string): string {
    return `sha256=${createHmac('sha256', secret).update(bodyText, 'utf8').digest('hex')}`;
  }

  async dispatchEvent(
    supabase: TypedSupabaseClient,
    organizationId: string,
    eventType: WebhookEventType,
    payload: Record<string, unknown>,
  ): Promise<WebhookDispatchResult[]> {
    const client = this.getWriter(supabase);
    const { data: subs } = await client
      .from('webhook_subscriptions')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('is_active', true);

    const matching = (subs ?? []).filter((sub) => sub.events.includes(eventType));
    const results: WebhookDispatchResult[] = [];

    for (const sub of matching) {
      let secret = '';
      try {
        secret = decryptDeviceSecret(sub.signing_secret_encrypted, this.encryptionKey);
      } catch {
        secret = sub.secret_prefix;
      }

      const deliveryId = randomUUID();
      const bodyText = JSON.stringify({
        id: deliveryId,
        event: eventType,
        organizationId,
        timestamp: new Date().toISOString(),
        data: payload,
      });

      const outcome = await this.deliverOnce({
        targetUrl: sub.target_url,
        secret,
        eventType,
        deliveryId,
        bodyText,
        attemptNumber: 1,
        maxRetries: sub.max_retries,
      });

      const { data: insertedLog } = await client
        .from('integration_logs')
        .insert({
          organization_id: organizationId,
          direction: 'outbound',
          channel: 'webhook',
          event_type: eventType,
          webhook_subscription_id: sub.id,
          status: outcome.status,
          http_status: outcome.httpStatus,
          attempt_count: 1,
          max_attempts: Math.max(1, sub.max_retries + 1),
          next_retry_at: outcome.nextRetryAt,
          request_summary: { deliveryId, targetUrl: sub.target_url, payload } as Json,
          response_summary: outcome.responseSummary as Json,
          error_message: outcome.errorMessage,
          last_attempt_at: new Date().toISOString(),
        })
        .select('id')
        .maybeSingle();

      await client
        .from('webhook_subscriptions')
        .update({
          last_delivery_at: new Date().toISOString(),
          last_delivery_status: outcome.status,
        })
        .eq('id', sub.id)
        .eq('organization_id', organizationId);

      results.push({
        subscriptionId: sub.id,
        delivered: outcome.delivered,
        httpStatus: outcome.httpStatus,
        status: outcome.status,
        logId: insertedLog?.id ?? deliveryId,
        errorMessage: outcome.errorMessage,
      });
    }

    return results;
  }

  async deliverOnce(params: {
    targetUrl: string;
    secret: string;
    eventType: string;
    deliveryId: string;
    bodyText: string;
    attemptNumber: number;
    maxRetries: number;
  }): Promise<{
    delivered: boolean;
    httpStatus: number | null;
    status: 'delivered' | 'retrying' | 'dead_letter';
    nextRetryAt: string | null;
    responseSummary: Record<string, unknown>;
    errorMessage: string | null;
  }> {
    const signature = this.signPayload(params.secret, params.bodyText);

    try {
      const response = await fetch(params.targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-TimeOS-Event': params.eventType,
          'X-TimeOS-Delivery': params.deliveryId,
          'X-TimeOS-Signature': signature,
        },
        body: params.bodyText,
        signal: AbortSignal.timeout(6000),
      });

      const ok = response.status >= 200 && response.status < 300;
      if (ok) {
        return {
          delivered: true,
          httpStatus: response.status,
          status: 'delivered',
          nextRetryAt: null,
          responseSummary: { status: response.status },
          errorMessage: null,
        };
      }

      const maxAttempts = Math.max(1, params.maxRetries + 1);
      const exhausted = params.attemptNumber >= maxAttempts;
      const delaySeconds = Math.min(3600, Math.pow(2, params.attemptNumber) * 30);

      return {
        delivered: false,
        httpStatus: response.status,
        status: exhausted ? 'dead_letter' : 'retrying',
        nextRetryAt: exhausted ? null : new Date(Date.now() + delaySeconds * 1000).toISOString(),
        responseSummary: { status: response.status },
        errorMessage: `Webhook endpoint returned HTTP ${response.status}`,
      };
    } catch (err) {
      const maxAttempts = Math.max(1, params.maxRetries + 1);
      const exhausted = params.attemptNumber >= maxAttempts;
      const delaySeconds = Math.min(3600, Math.pow(2, params.attemptNumber) * 30);

      return {
        delivered: false,
        httpStatus: null,
        status: exhausted ? 'dead_letter' : 'retrying',
        nextRetryAt: exhausted ? null : new Date(Date.now() + delaySeconds * 1000).toISOString(),
        responseSummary: {},
        errorMessage: err instanceof Error ? err.message : 'Webhook network dispatch error',
      };
    }
  }
}
