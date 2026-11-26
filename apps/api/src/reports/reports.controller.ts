import { Body, Controller, Get, Post, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TypedSupabaseClient } from '@timeos/database';
import type { AuthContext } from '@timeos/shared';
import { generateReportSchema, type GenerateReportInput } from '@timeos/validation';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { RequireSubscriptionModule } from '../auth/decorators/require-subscription-module.decorator';
import { UserSupabase } from '../auth/decorators/user-supabase.decorator';
import { OrganizationGuard } from '../auth/guards/organization.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { ReportsService } from './reports.service';

@ApiTags('Reports & Excel/PDF Exports')
@ApiBearerAuth()
@Controller('reports')
@RequireSubscriptionModule('reporting')
@UseGuards(SupabaseAuthGuard, OrganizationGuard, PermissionsGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('catalog')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List all 13 supported TimeOS reports and export formats' })
  getCatalog() {
    return this.reportsService.getCatalog();
  }

  @Get('jobs')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List recent report export jobs for active organization' })
  listJobs(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.reportsService.listExportJobs(supabase, authContext);
  }

  @Post('preview')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Generate tabular JSON preview for any of the 13 TimeOS reports' })
  previewReport(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(generateReportSchema)) body: GenerateReportInput,
  ) {
    return this.reportsService.buildDataset(supabase, authContext, body);
  }

  @Post('export')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Export report in native Excel (.xlsx), PDF, CSV, or JSON format' })
  async exportReport(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(generateReportSchema)) body: GenerateReportInput,
    @Res() res: Response,
  ) {
    const exported = await this.reportsService.exportReport(supabase, authContext, body);
    res.setHeader('Content-Type', exported.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.fileName}"`);
    res.setHeader('X-Report-Sha256', exported.fileSha256);
    res.send(exported.buffer);
  }
}
