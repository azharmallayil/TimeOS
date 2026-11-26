import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { LeaveOvertimeService } from './leave-overtime.service';
import { RosterService } from './roster.service';
import { WorkforceController } from './workforce.controller';

@Module({
  imports: [AuthModule, AuditModule],
  controllers: [WorkforceController],
  providers: [RosterService, LeaveOvertimeService],
  exports: [RosterService, LeaveOvertimeService],
})
export class WorkforceModule {}
