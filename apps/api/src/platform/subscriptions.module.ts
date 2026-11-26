import { Global, Module } from '@nestjs/common';
import { SubscriptionEnforcementService } from './subscription-enforcement.service';

@Global()
@Module({
  providers: [SubscriptionEnforcementService],
  exports: [SubscriptionEnforcementService],
})
export class SubscriptionsModule {}
