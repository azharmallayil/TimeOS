import { SetMetadata } from '@nestjs/common';
import type { PlatformModuleKey } from '@timeos/shared';

export const REQUIRED_SUBSCRIPTION_MODULE_KEY = 'timeos_required_subscription_module';

export const RequireSubscriptionModule = (moduleKey: PlatformModuleKey) =>
  SetMetadata(REQUIRED_SUBSCRIPTION_MODULE_KEY, moduleKey);
