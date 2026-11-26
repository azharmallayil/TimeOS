import { CanActivate, ExecutionContext, Injectable, Optional, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { TypedSupabaseClient } from '@timeos/database';
import { hashCredentialSecret, verifyCredentialSecret } from '@timeos/device-adapters';
import { ForbiddenError, UnauthorizedError, type IntegrationApiKeyScope } from '@timeos/shared';
import type { Request } from 'express';
import { SubscriptionEnforcementService } from '../platform/subscription-enforcement.service';
import { SupabaseService } from '../supabase/supabase.service';

export const REQUIRED_API_KEY_SCOPES_KEY = 'timeos_required_api_key_scopes';

export const RequireApiKeyScopes = (...scopes: IntegrationApiKeyScope[]) =>
  SetMetadata(REQUIRED_API_KEY_SCOPES_KEY, scopes);

export interface IntegrationApiKeyRequest extends Request {
  integrationOrgId: string;
  integrationApiKeyId: string;
  integrationApiKeyScopes: IntegrationApiKeyScope[];
  integrationSupabase: TypedSupabaseClient;
}

@Injectable()
export class ApiKeyAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly supabaseService: SupabaseService,
    @Optional() private readonly subscriptionEnforcement?: SubscriptionEnforcementService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<IntegrationApiKeyRequest>();
    const rawHeaderKey = request.headers['x-api-key'];
    const authHeader = request.headers.authorization;

    let rawKey =
      typeof rawHeaderKey === 'string' && rawHeaderKey.trim().length > 0
        ? rawHeaderKey.trim()
        : '';

    if (!rawKey && authHeader?.startsWith('Bearer tos_live_')) {
      rawKey = authHeader.slice('Bearer '.length).trim();
    }

    if (!rawKey) {
      throw new UnauthorizedError('Missing integration API key (provide x-api-key header)');
    }

    if (!this.supabaseService.hasAdminClient()) {
      throw new UnauthorizedError('Integration API key store requires server credentials');
    }

    const adminClient = this.supabaseService.getAdminClient();
    const candidateHash = hashCredentialSecret(rawKey);

    const { data: keyRow } = await adminClient
      .from('integration_api_keys')
      .select('id, organization_id, key_hash, scopes, is_active, revoked_at, expires_at')
      .eq('key_hash', candidateHash)
      .maybeSingle();

    if (!keyRow || !verifyCredentialSecret(rawKey, keyRow.key_hash)) {
      throw new UnauthorizedError('Invalid integration API key');
    }

    if (!keyRow.is_active || keyRow.revoked_at) {
      throw new ForbiddenError('Integration API key has been revoked or deactivated');
    }

    if (keyRow.expires_at && new Date(keyRow.expires_at).getTime() <= Date.now()) {
      throw new ForbiddenError('Integration API key has expired');
    }

    if (this.subscriptionEnforcement) {
      await this.subscriptionEnforcement.assertModuleAccess(
        adminClient,
        keyRow.organization_id,
        'apiAccess',
      );
    }

    const requiredScopes =
      this.reflector.getAllAndOverride<IntegrationApiKeyScope[]>(REQUIRED_API_KEY_SCOPES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    const granted = new Set(keyRow.scopes ?? []);
    const missing = requiredScopes.filter((s) => !granted.has(s));
    if (missing.length > 0) {
      throw new ForbiddenError(`API key lacks required scopes: ${missing.join(', ')}`);
    }

    await adminClient
      .from('integration_api_keys')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', keyRow.id);

    request.integrationOrgId = keyRow.organization_id;
    request.integrationApiKeyId = keyRow.id;
    request.integrationApiKeyScopes = (keyRow.scopes ?? []) as IntegrationApiKeyScope[];
    request.integrationSupabase = adminClient;

    return true;
  }
}
