import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { UnauthorizedError, type AuthContext } from '@timeos/shared';
import type { AuthenticatedRequest } from '../auth.types';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.authContext) {
      throw new UnauthorizedError('Authentication context unavailable');
    }
    return request.authContext;
  },
);
