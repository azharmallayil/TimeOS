import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { TypedSupabaseClient } from '@timeos/database';
import { UnauthorizedError } from '@timeos/shared';
import type { AuthenticatedRequest } from '../auth.types';

export const UserSupabase = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): TypedSupabaseClient => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.supabase) {
      throw new UnauthorizedError('Authenticated database client unavailable');
    }
    return request.supabase;
  },
);
