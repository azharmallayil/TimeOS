import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ForbiddenError } from '@timeos/shared';
import type { AuthenticatedRequest } from '../auth.types';

@Injectable()
export class PlatformAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authContext = request.authContext;

    if (!authContext?.user?.isActive || !authContext.user.isPlatformAdmin) {
      throw new ForbiddenError('Platform owner or SaaS administrator privileges required');
    }

    return true;
  }
}
