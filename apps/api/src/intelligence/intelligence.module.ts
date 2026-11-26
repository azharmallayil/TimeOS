import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReportsModule } from '../reports/reports.module';
import { AiProviderService } from './ai-provider.service';
import { IntelligenceController } from './intelligence.controller';
import { IntelligenceService } from './intelligence.service';

@Module({
  imports: [AuthModule, AuditModule, ReportsModule, NotificationsModule],
  controllers: [IntelligenceController],
  providers: [AiProviderService, IntelligenceService],
  exports: [IntelligenceService, AiProviderService],
})
export class IntelligenceModule {}
