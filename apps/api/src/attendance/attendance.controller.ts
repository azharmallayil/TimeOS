import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TypedSupabaseClient } from '@timeos/database';
import type { AttendanceAdjustmentStatus, AuthContext } from '@timeos/shared';
import {
  attendanceExceptionsQuerySchema,
  createAttendanceAdjustmentSchema,
  createAttendanceRuleSetSchema,
  dailyAttendanceListQuerySchema,
  paginationSchema,
  recalculateAttendanceSchema,
  reviewAttendanceAdjustmentSchema,
  updateAttendanceRuleSetSchema,
  type AttendanceExceptionsQueryInput,
  type CreateAttendanceAdjustmentInput,
  type CreateAttendanceRuleSetInput,
  type DailyAttendanceListQueryInput,
  type PaginationInput,
  type RecalculateAttendanceInput,
  type ReviewAttendanceAdjustmentInput,
  type UpdateAttendanceRuleSetInput,
} from '@timeos/validation';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { UserSupabase } from '../auth/decorators/user-supabase.decorator';
import { OrganizationGuard } from '../auth/guards/organization.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import {
  AttendanceService,
  type AttendanceAdjustmentsQuery,
  type AttendanceEventsQuery,
} from './attendance.service';

const eventsQuerySchema = paginationSchema.extend({
  employeeId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const adjustmentsQuerySchema = paginationSchema.extend({
  employeeId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  status: z.enum(['pending', 'approved', 'rejected', 'reverted']).optional(),
  workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

@ApiTags('Attendance Engine')
@ApiBearerAuth()
@Controller('attendance')
@UseGuards(SupabaseAuthGuard, OrganizationGuard, PermissionsGuard)
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Get('rule-sets')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List shift & attendance calculation rule sets for active organization' })
  listRuleSets(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.attendanceService.listRuleSets(supabase, authContext);
  }

  @Post('rule-sets')
  @RequirePermissions('attendance.approve')
  @ApiOperation({ summary: 'Create attendance rule set (fixed, flexible, rotational, overnight, split, multiple)' })
  createRuleSet(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createAttendanceRuleSetSchema)) body: CreateAttendanceRuleSetInput,
  ) {
    return this.attendanceService.createRuleSet(supabase, authContext, body);
  }

  @Patch('rule-sets/:id')
  @RequirePermissions('attendance.approve')
  @ApiOperation({ summary: 'Update attendance calculation rule set' })
  updateRuleSet(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAttendanceRuleSetSchema)) body: UpdateAttendanceRuleSetInput,
  ) {
    return this.attendanceService.updateRuleSet(supabase, authContext, id, body);
  }

  @Delete('rule-sets/:id')
  @RequirePermissions('attendance.approve')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete attendance calculation rule set' })
  deleteRuleSet(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.attendanceService.deleteRuleSet(supabase, authContext, id);
  }

  @Get('daily')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List calculated daily attendance summaries scoped to org/branch/self' })
  listDailySummaries(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query(new ZodValidationPipe(dailyAttendanceListQuerySchema))
    query: DailyAttendanceListQueryInput,
  ) {
    return this.attendanceService.listDailySummaries(supabase, authContext, query);
  }

  @Get('daily/:id')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Inspect calculated daily summary with segments, exceptions, events, and adjustments' })
  getDailySummaryDetail(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.attendanceService.getDailySummaryDetail(supabase, authContext, id);
  }

  @Get('events')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List normalized immutable attendance events with UTC and preserved local timestamps' })
  listEvents(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query(new ZodValidationPipe(eventsQuerySchema)) query: AttendanceEventsQuery,
  ) {
    return this.attendanceService.listEvents(supabase, authContext, query);
  }

  @Get('exceptions')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List attendance exceptions (missed punches, late arrival, absence, delayed sync)' })
  listExceptions(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query(new ZodValidationPipe(attendanceExceptionsQuerySchema))
    query: AttendanceExceptionsQueryInput,
  ) {
    return this.attendanceService.listExceptions(supabase, authContext, query);
  }

  @Get('runs')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List reproducible calculation runs and cryptographic output digests' })
  listCalculationRuns(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query(new ZodValidationPipe(paginationSchema)) query: PaginationInput,
  ) {
    return this.attendanceService.listCalculationRuns(supabase, authContext, query);
  }

  @Get('adjustments')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List separate auditable HR attendance corrections' })
  listAdjustments(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query(new ZodValidationPipe(adjustmentsQuerySchema))
    query: AttendanceAdjustmentsQuery & { status?: AttendanceAdjustmentStatus },
  ) {
    return this.attendanceService.listAdjustments(supabase, authContext, query);
  }

  @Post('adjustments')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Create auditable HR correction or employee correction request (never mutates raw events)' })
  createAdjustment(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createAttendanceAdjustmentSchema))
    body: CreateAttendanceAdjustmentInput,
  ) {
    return this.attendanceService.createAdjustment(supabase, authContext, body);
  }

  @Post('adjustments/:id/review')
  @RequirePermissions('attendance.approve')
  @ApiOperation({ summary: 'Approve, reject, or revert an attendance adjustment and recalculate affected summary' })
  reviewAdjustment(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewAttendanceAdjustmentSchema))
    body: ReviewAttendanceAdjustmentInput,
  ) {
    return this.attendanceService.reviewAdjustment(supabase, authContext, id, body);
  }

  @Post('recalculate')
  @RequirePermissions('attendance.approve')
  @ApiOperation({ summary: 'Trigger deterministic on-demand attendance calculation over date range' })
  recalculatePeriod(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(recalculateAttendanceSchema)) body: RecalculateAttendanceInput,
  ) {
    return this.attendanceService.recalculatePeriod(supabase, authContext, body);
  }
}
