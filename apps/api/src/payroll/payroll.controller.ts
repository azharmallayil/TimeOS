import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TypedSupabaseClient } from '@timeos/database';
import type { AuthContext } from '@timeos/shared';
import {
  calculatePayrollPeriodSchema,
  createPayrollPeriodSchema,
  lockPayrollPeriodSchema,
  upsertPayrollPolicySchema,
  type CalculatePayrollPeriodInput,
  type CreatePayrollPeriodInput,
  type LockPayrollPeriodInput,
  type UpsertPayrollPolicyInput,
} from '@timeos/validation';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { RequireSubscriptionModule } from '../auth/decorators/require-subscription-module.decorator';
import { UserSupabase } from '../auth/decorators/user-supabase.decorator';
import { OrganizationGuard } from '../auth/guards/organization.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { PayrollService } from './payroll.service';

@ApiTags('Payroll Preparation & Period Locking')
@ApiBearerAuth()
@Controller('payroll')
@RequireSubscriptionModule('payrollPrep')
@UseGuards(SupabaseAuthGuard, OrganizationGuard, PermissionsGuard)
export class PayrollController {
  constructor(private readonly payrollService: PayrollService) {}

  @Get('policy')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Get active configurable payroll preparation policy and non-WPS disclaimer' })
  getPolicy(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.payrollService.getPolicy(supabase, authContext, branchId);
  }

  @Put('policy')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Configure payroll preparation policy multipliers and deduction rules (HR/Admin)' })
  upsertPolicy(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(upsertPayrollPolicySchema)) body: UpsertPayrollPolicyInput,
  ) {
    return this.payrollService.upsertPolicy(supabase, authContext, body);
  }

  @Get('periods')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List payroll preparation periods' })
  listPeriods(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.payrollService.listPeriods(supabase, authContext);
  }

  @Post('periods')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Create a new draft payroll preparation period (HR/Admin)' })
  createPeriod(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createPayrollPeriodSchema)) body: CreatePayrollPeriodInput,
  ) {
    return this.payrollService.createPeriod(supabase, authContext, body);
  }

  @Get('periods/:id')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Get payroll preparation period and calculated employee summaries' })
  getPeriodDetail(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.payrollService.getPeriodDetail(supabase, authContext, id);
  }

  @Post('periods/:id/calculate')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Run deterministic attendance-to-payroll summary calculation for an unlocked period' })
  calculatePeriod(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(calculatePayrollPeriodSchema)) body: CalculatePayrollPeriodInput,
  ) {
    return this.payrollService.calculatePeriod(supabase, authContext, id, body);
  }

  @Post('periods/:id/lock')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Finalize and lock a calculated payroll period against further mutations' })
  lockPeriod(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(lockPayrollPeriodSchema)) body: LockPayrollPeriodInput,
  ) {
    return this.payrollService.lockPeriod(supabase, authContext, id, body);
  }
}
