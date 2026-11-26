import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { TypedSupabaseClient } from '@timeos/database';
import { decryptDeviceSecret, encryptDeviceSecret } from '@timeos/device-adapters';
import {
  ForbiddenError,
  ValidationError,
  type AiProviderConfigRecord,
  type AiProviderKind,
  type AuthContext,
} from '@timeos/shared';
import type { UpdateAiProviderConfigInput } from '@timeos/validation';
import { AuditService } from '../audit/audit.service';
import { SupabaseService } from '../supabase/supabase.service';
import { hasHrAdminPermission } from '../workforce/workforce-scope.helper';

export interface AiCompletionRequest {
  systemInstruction: string;
  userPrompt: string;
  fallbackText: string;
}

export interface AiCompletionResult {
  text: string;
  providerUsed: string;
  usedFallback: boolean;
}

export interface AiModelProviderAdapter {
  readonly kind: AiProviderKind;
  complete(
    config: AiProviderConfigRecord,
    secret: string | null,
    request: AiCompletionRequest,
  ): Promise<string>;
}

class DeterministicFallbackAiAdapter implements AiModelProviderAdapter {
  readonly kind: AiProviderKind = 'deterministic_fallback';

  async complete(
    _config: AiProviderConfigRecord,
    _secret: string | null,
    request: AiCompletionRequest,
  ): Promise<string> {
    return request.fallbackText;
  }
}

class OllamaLocalAiAdapter implements AiModelProviderAdapter {
  readonly kind: AiProviderKind = 'ollama_local';

  async complete(
    config: AiProviderConfigRecord,
    _secret: string | null,
    request: AiCompletionRequest,
  ): Promise<string> {
    const baseUrl = (config.endpointUrl || 'http://127.0.0.1:11434').replace(/\/$/, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);

    try {
      const response = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: config.modelName || 'llama3.2:3b',
          stream: false,
          options: { temperature: config.temperature },
          messages: [
            { role: 'system', content: request.systemInstruction },
            { role: 'user', content: request.userPrompt },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`Ollama returned HTTP ${response.status}`);
      }

      const payload = (await response.json()) as {
        message?: { content?: string };
        response?: string;
      };
      const content = (payload.message?.content ?? payload.response ?? '').trim();
      if (!content) {
        throw new Error('Ollama returned empty response');
      }
      return content;
    } finally {
      clearTimeout(timer);
    }
  }
}

class OpenAiCompatibleAiAdapter implements AiModelProviderAdapter {
  readonly kind: AiProviderKind = 'openai_compatible';

  async complete(
    config: AiProviderConfigRecord,
    secret: string | null,
    request: AiCompletionRequest,
  ): Promise<string> {
    if (!config.endpointUrl) {
      throw new Error('OpenAI-compatible endpoint URL is not configured');
    }

    const endpoint = config.endpointUrl.endsWith('/chat/completions')
      ? config.endpointUrl
      : `${config.endpointUrl.replace(/\/$/, '')}/v1/chat/completions`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (secret) {
      headers.Authorization = `Bearer ${secret}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: config.modelName,
          temperature: config.temperature,
          messages: [
            { role: 'system', content: request.systemInstruction },
            { role: 'user', content: request.userPrompt },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`AI endpoint returned HTTP ${response.status}`);
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = payload.choices?.[0]?.message?.content?.trim() ?? '';
      if (!content) {
        throw new Error('AI endpoint returned empty response');
      }
      return content;
    } finally {
      clearTimeout(timer);
    }
  }
}

import { resolveServerEncryptionKey } from '../common/security/encryption-key.helper';

@Injectable()
export class AiProviderService {
  private readonly encryptionKey: string;
  private readonly adapters = new Map<AiProviderKind, AiModelProviderAdapter>([
    ['deterministic_fallback', new DeterministicFallbackAiAdapter()],
    ['ollama_local', new OllamaLocalAiAdapter()],
    ['openai_compatible', new OpenAiCompatibleAiAdapter()],
  ]);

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

  private defaultConfig(organizationId: string): AiProviderConfigRecord {
    const defaultEndpoint = this.configService.get<string>('AI_OLLAMA_BASE_URL') || null;
    const defaultModel = this.configService.get<string>('AI_DEFAULT_MODEL') || 'llama3.2:3b';
    const defaultKindEnv = this.configService.get<string>('AI_DEFAULT_PROVIDER');
    const providerKind: AiProviderKind =
      defaultKindEnv === 'ollama_local' || defaultKindEnv === 'openai_compatible'
        ? defaultKindEnv
        : 'deterministic_fallback';

    return {
      organizationId,
      providerKind,
      displayName:
        providerKind === 'ollama_local'
          ? 'Local Ollama (Free On-Premise Model)'
          : 'TimeOS Deterministic Non-AI Fallback',
      modelName: defaultModel,
      endpointUrl: defaultEndpoint,
      isEnabled: true,
      useDeterministicFallback: true,
      timeoutMs: 8000,
      temperature: 0.1,
      hasSecretConfigured: false,
    };
  }

  async getProviderConfig(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
  ): Promise<AiProviderConfigRecord> {
    const orgId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('ai_provider_configs')
      .select(
        'organization_id, provider_kind, display_name, model_name, endpoint_url, is_enabled, use_deterministic_fallback, timeout_ms, temperature, secret_ciphertext, updated_at',
      )
      .eq('organization_id', orgId)
      .maybeSingle();

    if (error) throw new ValidationError(error.message);
    if (!data) return this.defaultConfig(orgId);

    return {
      organizationId: data.organization_id,
      providerKind: data.provider_kind as AiProviderKind,
      displayName: data.display_name,
      modelName: data.model_name,
      endpointUrl: data.endpoint_url,
      isEnabled: data.is_enabled,
      useDeterministicFallback: data.use_deterministic_fallback,
      timeoutMs: data.timeout_ms,
      temperature: Number(data.temperature ?? 0.1),
      hasSecretConfigured: Boolean(data.secret_ciphertext),
      updatedAt: new Date(data.updated_at),
    };
  }

  async updateProviderConfig(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: UpdateAiProviderConfigInput,
  ): Promise<AiProviderConfigRecord> {
    if (!authContext.permissions.includes('organizations.manage') && !hasHrAdminPermission(authContext)) {
      throw new ForbiddenError('Only administrators can configure AI model providers');
    }

    const orgId = authContext.activeOrganizationId as string;
    const writer = this.getWriter(supabase);
    const { data: existing } = await writer
      .from('ai_provider_configs')
      .select('id, secret_ciphertext')
      .eq('organization_id', orgId)
      .maybeSingle();

    const secretCiphertext =
      input.apiKey !== undefined
        ? encryptDeviceSecret(input.apiKey, this.encryptionKey)
        : existing?.secret_ciphertext ?? null;

    const payload = {
      organization_id: orgId,
      provider_kind: input.providerKind,
      display_name: input.displayName,
      model_name: input.modelName,
      endpoint_url:
        input.endpointUrl ??
        (input.providerKind === 'ollama_local' ? 'http://127.0.0.1:11434' : null),
      secret_ciphertext: secretCiphertext,
      is_enabled: input.isEnabled,
      use_deterministic_fallback: input.useDeterministicFallback,
      timeout_ms: input.timeoutMs,
      temperature: input.temperature,
      updated_by: authContext.user.id,
    };

    const { data, error } = existing
      ? await writer
          .from('ai_provider_configs')
          .update(payload)
          .eq('id', existing.id)
          .select('*')
          .single()
      : await writer.from('ai_provider_configs').insert(payload).select('*').single();

    if (error) throw new ValidationError(error.message);

    await this.auditService.logAction(writer, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'ai_provider.updated',
      entityType: 'ai_provider_config',
      entityId: data.id,
      metadata: {
        providerKind: input.providerKind,
        modelName: input.modelName,
        isEnabled: input.isEnabled,
        useDeterministicFallback: input.useDeterministicFallback,
      },
    });

    return {
      organizationId: data.organization_id,
      providerKind: data.provider_kind as AiProviderKind,
      displayName: data.display_name,
      modelName: data.model_name,
      endpointUrl: data.endpoint_url,
      isEnabled: data.is_enabled,
      useDeterministicFallback: data.use_deterministic_fallback,
      timeoutMs: data.timeout_ms,
      temperature: Number(data.temperature ?? 0.1),
      hasSecretConfigured: Boolean(data.secret_ciphertext),
      updatedAt: new Date(data.updated_at),
    };
  }

  async completeWithFallback(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    request: AiCompletionRequest,
  ): Promise<AiCompletionResult> {
    const orgId = authContext.activeOrganizationId as string;
    const config = await this.getProviderConfig(supabase, authContext);

    if (!config.isEnabled || config.providerKind === 'deterministic_fallback') {
      return {
        text: request.fallbackText,
        providerUsed: 'deterministic_fallback',
        usedFallback: true,
      };
    }

    let decryptedSecret: string | null = null;
    if (config.hasSecretConfigured) {
      const writer = this.getWriter(supabase);
      const { data: secretRow } = await writer
        .from('ai_provider_configs')
        .select('secret_ciphertext')
        .eq('organization_id', orgId)
        .maybeSingle();
      if (secretRow?.secret_ciphertext) {
        try {
          decryptedSecret = decryptDeviceSecret(secretRow.secret_ciphertext, this.encryptionKey);
        } catch {
          decryptedSecret = null;
        }
      }
    }

    const adapter =
      this.adapters.get(config.providerKind) ?? this.adapters.get('deterministic_fallback')!;

    try {
      const text = await adapter.complete(config, decryptedSecret, request);
      return {
        text,
        providerUsed: `${config.providerKind}:${config.modelName}`,
        usedFallback: false,
      };
    } catch {
      if (!config.useDeterministicFallback) {
        throw new ValidationError(
          `AI provider ${config.providerKind} is unreachable and deterministic fallback is disabled`,
        );
      }
      return {
        text: request.fallbackText,
        providerUsed: `deterministic_fallback (from ${config.providerKind})`,
        usedFallback: true,
      };
    }
  }
}
