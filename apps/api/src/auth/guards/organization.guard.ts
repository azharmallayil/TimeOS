import { CanActivate, ExecutionContext, Injectable, Optional } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ForbiddenError, type PlatformModuleKey } from '@timeos/shared';
import { SubscriptionEnforcementService } from '../../platform/subscription-enforcement.service';
import type { AuthenticatedRequest } from '../auth.types';
import { REQUIRED_SUBSCRIPTION_MODULE_KEY } from '../decorators/require-subscription-module.decorator';

@Injectable()
export class OrganizationGuard implements CanActivate {
  constructor(
    @Optional() private readonly subscriptionEnforcement?: SubscriptionEnforcementService,
    @Optional() private readonly reflector?: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean | Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authContext = request.authContext;

    if (!authContext || !authContext.activeOrganizationId || !authContext.activeMembership) {
      throw new ForbiddenError('An active organization membership is required for this resource');
    }

    if (!this.subscriptionEnforcement || !request.supabase) {
      return true;
    }

    const requiredModule = this.reflector?.getAllAndOverride<PlatformModuleKey>(
      REQUIRED_SUBSCRIPTION_MODULE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (requiredModule) {
      return this.subscriptionEnforcement
        .assertModuleAccess(request.supabase, authContext.activeOrganizationId, requiredModule)
        .then(() => true);
    }

    return this.subscriptionEnforcement.assertOrganizationOperational(
      request.supabase,
      authContext.activeOrganizationId,
      request.method,
      request.path,
    );
  }
}
