import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { EmployeesModule } from '../employees/employees.module';
import { PayrollModule } from '../payroll/payroll.module';
import { ReportsModule } from '../reports/reports.module';
import { ApiKeyAuthGuard } from './api-key-auth.guard';
import { ExternalIntegrationsController } from './external-integrations.controller';
import { IntegrationsController } from './integrations.controller';
import { IntegrationsService } from './integrations.service';
import { WebhooksModule } from './webhooks.module';

@Module({
  imports: [
    AuthModule,
    AuditModule,
    EmployeesModule,
    PayrollModule,
    ReportsModule,
    WebhooksModule,
  ],
  controllers: [IntegrationsController, ExternalIntegrationsController],
  providers: [IntegrationsService, ApiKeyAuthGuard],
  exports: [IntegrationsService, WebhooksModule],
})
export class IntegrationsModule {}
