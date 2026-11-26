import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AccessModule } from './access/access.module';
import { AttendanceModule } from './attendance/attendance.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { DevicesModule } from './devices/devices.module';
import { EmployeesModule } from './employees/employees.module';
import { HealthModule } from './health/health.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { IntelligenceModule } from './intelligence/intelligence.module';
import { MobileModule } from './mobile/mobile.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { PayrollModule } from './payroll/payroll.module';
import { PlatformModule } from './platform/platform.module';
import { SubscriptionsModule } from './platform/subscriptions.module';
import { ReportsModule } from './reports/reports.module';
import { SupabaseModule } from './supabase/supabase.module';
import { WorkforceModule } from './workforce/workforce.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
    }),
    SupabaseModule,
    SubscriptionsModule,
    AuthModule,
    AuditModule,
    OrganizationsModule,
    AccessModule,
    EmployeesModule,
    DevicesModule,
    AttendanceModule,
    WorkforceModule,
    MobileModule,
    PayrollModule,
    ReportsModule,
    NotificationsModule,
    IntegrationsModule,
    IntelligenceModule,
    PlatformModule,
    HealthModule,
  ],
})
export class AppModule {}
