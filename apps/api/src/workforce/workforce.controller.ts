import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TypedSupabaseClient } from '@timeos/database';
import type { AuthContext } from '@timeos/shared';
import {
  accrueLeaveSchema,
  bulkAssignRosterSchema,
  createAnnouncementSchema,
  createHolidaySchema,
  createLeaveRequestSchema,
  createLeaveTypeSchema,
  createOvertimeRequestSchema,
  createOvertimeRuleSchema,
  createShiftPatternSchema,
  createShiftSwapSchema,
  createShiftTemplateSchema,
  reviewLeaveRequestSchema,
  reviewOvertimeRequestSchema,
  reviewShiftSwapSchema,
  rosterQuerySchema,
  workforceListQuerySchema,
  type AccrueLeaveInput,
  type BulkAssignRosterInput,
  type CreateAnnouncementInput,
  type CreateHolidayInput,
  type CreateLeaveRequestInput,
  type CreateLeaveTypeInput,
  type CreateOvertimeRequestInput,
  type CreateOvertimeRuleInput,
  type CreateShiftPatternInput,
  type CreateShiftSwapInput,
  type CreateShiftTemplateInput,
  type ReviewLeaveRequestInput,
  type ReviewOvertimeRequestInput,
  type ReviewShiftSwapInput,
  type RosterQueryInput,
  type WorkforceListQueryInput,
} from '@timeos/validation';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { UserSupabase } from '../auth/decorators/user-supabase.decorator';
import { OrganizationGuard } from '../auth/guards/organization.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { LeaveOvertimeService } from './leave-overtime.service';
import { RosterService } from './roster.service';

const comparisonQuerySchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  branchId: z.string().uuid().optional(),
});

@ApiTags('Workforce Management & ESS')
@ApiBearerAuth()
@Controller('workforce')
@UseGuards(SupabaseAuthGuard, OrganizationGuard, PermissionsGuard)
export class WorkforceController {
  constructor(
    private readonly rosterService: RosterService,
    private readonly leaveOvertimeService: LeaveOvertimeService,
  ) {}

  // ─── Shift Templates & Patterns ─────────────────────────────────────────
  @Get('shift-templates')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List organization and accessible branch shift templates' })
  listShiftTemplates(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.rosterService.listShiftTemplates(supabase, authContext);
  }

  @Post('shift-templates')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Create shift template (requires HR/workflow/org manage)' })
  createShiftTemplate(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createShiftTemplateSchema)) body: CreateShiftTemplateInput,
  ) {
    return this.rosterService.createShiftTemplate(supabase, authContext, body);
  }

  @Delete('shift-templates/:id')
  @RequirePermissions('organizations.read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete shift template' })
  deleteShiftTemplate(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.rosterService.deleteShiftTemplate(supabase, authContext, id);
  }

  @Get('shift-patterns')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List rotating multi-day shift patterns' })
  listShiftPatterns(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.rosterService.listShiftPatterns(supabase, authContext);
  }

  @Post('shift-patterns')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Create rotating shift pattern' })
  createShiftPattern(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createShiftPatternSchema)) body: CreateShiftPatternInput,
  ) {
    return this.rosterService.createShiftPattern(supabase, authContext, body);
  }

  // ─── Roster Calendar, Conflict Detection & Shift Swaps ──────────────────
  @Get('roster')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Load weekly/monthly roster calendar with conflict detection & history' })
  getRosterGrid(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query(new ZodValidationPipe(rosterQuerySchema)) query: RosterQueryInput,
  ) {
    return this.rosterService.getRosterGrid(supabase, authContext, query);
  }

  @Post('roster/bulk-assign')
  @RequirePermissions('employees.manage')
  @ApiOperation({ summary: 'Bulk assign shift templates or rotational patterns over date range' })
  bulkAssignRoster(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(bulkAssignRosterSchema)) body: BulkAssignRosterInput,
  ) {
    return this.rosterService.bulkAssignRoster(supabase, authContext, body);
  }

  @Get('shift-swaps')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List shift swap requests visible to participant or manager' })
  listShiftSwaps(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.rosterService.listShiftSwaps(supabase, authContext);
  }

  @Post('shift-swaps')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Initiate employee shift swap request' })
  createShiftSwap(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createShiftSwapSchema)) body: CreateShiftSwapInput,
  ) {
    return this.rosterService.createShiftSwap(supabase, authContext, body);
  }

  @Post('shift-swaps/:id/review')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Peer accept/reject or manager approve/reject shift swap' })
  reviewShiftSwap(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewShiftSwapSchema)) body: ReviewShiftSwapInput,
  ) {
    return this.rosterService.reviewShiftSwap(supabase, authContext, id, body);
  }

  // ─── Leave Types, Balances, Accruals & Multi-Step Approvals ─────────────
  @Get('leave/types')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List annual, sick, emergency, unpaid, and custom leave types' })
  listLeaveTypes(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.leaveOvertimeService.listLeaveTypes(supabase, authContext);
  }

  @Post('leave/types')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Create custom or standard leave type' })
  createLeaveType(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createLeaveTypeSchema)) body: CreateLeaveTypeInput,
  ) {
    return this.leaveOvertimeService.createLeaveType(supabase, authContext, body);
  }

  @Post('leave/types/seed-defaults')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Initialize standard Annual, Sick, Emergency, and Unpaid leave types' })
  seedDefaultLeaveTypes(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.leaveOvertimeService.seedStandardLeaveTypes(supabase, authContext);
  }

  @Get('leave/balances')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'View annual/accrued/used/available leave balances' })
  listLeaveBalances(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query(new ZodValidationPipe(workforceListQuerySchema)) query: WorkforceListQueryInput,
  ) {
    return this.leaveOvertimeService.listLeaveBalances(supabase, authContext, query);
  }

  @Post('leave/accrue')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Run monthly/annual leave accrual or balance adjustment' })
  accrueLeave(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(accrueLeaveSchema)) body: AccrueLeaveInput,
  ) {
    return this.leaveOvertimeService.accrueLeaveBalances(supabase, authContext, body);
  }

  @Get('leave/requests')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List leave requests and calendar entries' })
  listLeaveRequests(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query(new ZodValidationPipe(workforceListQuerySchema)) query: WorkforceListQueryInput,
  ) {
    return this.leaveOvertimeService.listLeaveRequests(supabase, authContext, query);
  }

  @Post('leave/requests')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Apply for leave with balance validation & multi-level workflow resolution' })
  createLeaveRequest(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createLeaveRequestSchema)) body: CreateLeaveRequestInput,
  ) {
    return this.leaveOvertimeService.createLeaveRequest(supabase, authContext, body);
  }

  @Post('leave/requests/:id/review')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Approve, reject, or cancel leave request (multi-level approval supported)' })
  reviewLeaveRequest(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewLeaveRequestSchema)) body: ReviewLeaveRequestInput,
  ) {
    return this.leaveOvertimeService.reviewLeaveRequest(supabase, authContext, id, body);
  }

  // ─── Overtime Rules, Requests & Comparison ──────────────────────────────
  @Get('overtime/rules')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List configurable overtime rules' })
  listOvertimeRules(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.leaveOvertimeService.listOvertimeRules(supabase, authContext);
  }

  @Post('overtime/rules')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Create configurable overtime rule' })
  createOvertimeRule(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createOvertimeRuleSchema)) body: CreateOvertimeRuleInput,
  ) {
    return this.leaveOvertimeService.createOvertimeRule(supabase, authContext, body);
  }

  @Get('overtime/requests')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List overtime requests' })
  listOvertimeRequests(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query(new ZodValidationPipe(workforceListQuerySchema)) query: WorkforceListQueryInput,
  ) {
    return this.leaveOvertimeService.listOvertimeRequests(supabase, authContext, query);
  }

  @Post('overtime/requests')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Submit overtime request' })
  createOvertimeRequest(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createOvertimeRequestSchema)) body: CreateOvertimeRequestInput,
  ) {
    return this.leaveOvertimeService.createOvertimeRequest(supabase, authContext, body);
  }

  @Post('overtime/requests/:id/review')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Approve, reject, or cancel overtime request' })
  reviewOvertimeRequest(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewOvertimeRequestSchema)) body: ReviewOvertimeRequestInput,
  ) {
    return this.leaveOvertimeService.reviewOvertimeRequest(supabase, authContext, id, body);
  }

  @Get('overtime/comparison')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Compare approved versus calculated overtime across period' })
  getOvertimeComparison(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query(new ZodValidationPipe(comparisonQuerySchema))
    query: { startDate: string; endDate: string; branchId?: string },
  ) {
    return this.leaveOvertimeService.getOvertimeComparison(
      supabase,
      authContext,
      query.startDate,
      query.endDate,
      query.branchId,
    );
  }

  // ─── Holidays, Announcements & Employee Self-Service Overview ───────────
  @Get('holidays')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List national, company, branch, and employee-specific holidays' })
  listHolidays(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query('year') year?: string,
  ) {
    return this.leaveOvertimeService.listHolidays(
      supabase,
      authContext,
      year ? Number(year) : undefined,
    );
  }

  @Post('holidays')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Create national/company/branch/employee holiday' })
  createHoliday(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createHolidaySchema)) body: CreateHolidayInput,
  ) {
    return this.leaveOvertimeService.createHoliday(supabase, authContext, body);
  }

  @Delete('holidays/:id')
  @RequirePermissions('organizations.read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete holiday entry' })
  deleteHoliday(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.leaveOvertimeService.deleteHoliday(supabase, authContext, id);
  }

  @Get('announcements')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'List active workforce announcements' })
  listAnnouncements(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.leaveOvertimeService.listAnnouncements(supabase, authContext);
  }

  @Post('announcements')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Publish HR workforce announcement' })
  createAnnouncement(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createAnnouncementSchema)) body: CreateAnnouncementInput,
  ) {
    return this.leaveOvertimeService.createAnnouncement(supabase, authContext, body);
  }

  @Get('self-service/overview')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Consolidated Employee Self-Service monthly timesheet, announcements & holidays' })
  getSelfServiceOverview(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query('month') month?: string,
  ) {
    return this.leaveOvertimeService.getSelfServiceOverview(supabase, authContext, month);
  }
}
