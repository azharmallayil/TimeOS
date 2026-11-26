import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { UnauthorizedError } from '@timeos/shared';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthService } from '../auth.service';
import type { AuthenticatedRequest } from '../auth.types';

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing or invalid Authorization header');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedError('Missing bearer token');
    }

    const verifiedUser = await this.supabaseService.verifyAccessToken(token);
    const supabase = this.supabaseService.createUserClient(token);

    const orgHeaderRaw = request.headers['x-organization-id'];
    const requestedOrgId =
      typeof orgHeaderRaw === 'string' && orgHeaderRaw.trim().length > 0
        ? orgHeaderRaw.trim()
        : undefined;

    const authContext = await this.authService.loadAuthContext(
      supabase,
      verifiedUser,
      requestedOrgId,
    );

    request.accessToken = token;
    request.supabase = supabase;
    request.authContext = authContext;

    return true;
  }
}
