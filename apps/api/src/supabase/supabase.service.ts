import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createSupabaseAdmin,
  createSupabaseServerClient,
  type TypedSupabaseClient,
} from '@timeos/database';
import { UnauthorizedError } from '@timeos/shared';

export interface VerifiedTokenUser {
  id: string;
  email: string;
}

@Injectable()
export class SupabaseService {
  private readonly url: string;
  private readonly anonKey: string;
  private readonly serviceRoleKey: string | undefined;

  constructor(private readonly configService: ConfigService) {
    this.url = this.configService.get<string>('SUPABASE_URL') ?? '';
    this.anonKey =
      this.configService.get<string>('SUPABASE_ANON_KEY') ??
      this.configService.get<string>('SUPABASE_PUBLISHABLE_KEY') ??
      '';
    this.serviceRoleKey = this.configService.get<string>('SUPABASE_SERVICE_ROLE_KEY');
  }

  private assertPublicConfig(): { url: string; anonKey: string } {
    if (!this.url || !this.anonKey) {
      throw new Error(
        'Supabase configuration is incomplete: set SUPABASE_URL and SUPABASE_ANON_KEY (or SUPABASE_PUBLISHABLE_KEY).',
      );
    }
    return { url: this.url, anonKey: this.anonKey };
  }

  /**
   * Creates a stateless per-request Supabase client executing under the caller's JWT.
   * Row Level Security policies are enforced automatically on all queries.
   */
  createUserClient(accessToken: string): TypedSupabaseClient {
    const { url, anonKey } = this.assertPublicConfig();
    return createSupabaseServerClient(url, anonKey, accessToken);
  }

  /**
   * Verifies an incoming Supabase Auth JWT against Supabase Auth.
   */
  async verifyAccessToken(accessToken: string): Promise<VerifiedTokenUser> {
    if (!accessToken || accessToken.trim().length === 0) {
      throw new UnauthorizedError('Missing bearer token');
    }

    const client = this.createUserClient(accessToken);
    const { data, error } = await client.auth.getUser(accessToken);

    if (error || !data.user) {
      throw new UnauthorizedError('Invalid or expired authentication token');
    }

    return {
      id: data.user.id,
      email: data.user.email ?? '',
    };
  }

  hasAdminClient(): boolean {
    return Boolean(this.url && this.serviceRoleKey);
  }

  /**
   * Returns a service-role admin client only when explicitly configured on the server.
   */
  getAdminClient(): TypedSupabaseClient {
    if (!this.url || !this.serviceRoleKey) {
      throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured on this server.');
    }
    return createSupabaseAdmin(this.url, this.serviceRoleKey);
  }
}
