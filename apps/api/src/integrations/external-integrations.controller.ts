import { Body, Controller, Get, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { bulkImportEmployeesSchema, type BulkImportEmployeesInput } from '@timeos/validation';
import type { Response } from 'express';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import {
  ApiKeyAuthGuard,
  RequireApiKeyScopes,
  type IntegrationApiKeyRequest,
} from './api-key-auth.guard';
import { IntegrationsService } from './integrations.service';

@ApiTags('External Integration REST API (x-api-key)')
@ApiHeader({ name: 'x-api-key', required: true, description: 'Organization-scoped integration API key' })
@Controller('integrations/external')
@UseGuards(ApiKeyAuthGuard)
export class ExternalIntegrationsController {
  constructor(private readonly integrationsService: IntegrationsService) {}

  @Get('employees')
  @RequireApiKeyScopes('employees:read')
  @ApiOperation({ summary: 'List organization employees via integration API key' })
  listEmployees(@Req() req: IntegrationApiKeyRequest) {
    return this.integrationsService.listExternalEmployees(
      req.integrationSupabase,
      req.integrationOrgId,
      req.integrationApiKeyId,
      req.integrationApiKeyScopes,
    );
  }

  @Post('employees/import')
  @RequireApiKeyScopes('employees:write')
  @ApiOperation({ summary: 'Bulk import external employee roster via JSON, CSV, or XLSX' })
  importEmployees(
    @Req() req: IntegrationApiKeyRequest,
    @Body(new ZodValidationPipe(bulkImportEmployeesSchema)) body: BulkImportEmployeesInput,
  ) {
    return this.integrationsService.importExternalEmployees(
      req.integrationSupabase,
      req.integrationOrgId,
      req.integrationApiKeyId,
      req.integrationApiKeyScopes,
      body,
    );
  }

  @Get('attendance')
  @RequireApiKeyScopes('attendance:read')
  @ApiOperation({ summary: 'Fetch calculated daily attendance summaries via integration API key' })
  listAttendance(
    @Req() req: IntegrationApiKeyRequest,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.integrationsService.listExternalAttendance(
      req.integrationSupabase,
      req.integrationOrgId,
      req.integrationApiKeyId,
      startDate,
      endDate,
    );
  }

  @Get('payroll/export')
  @RequireApiKeyScopes('payroll:export')
  @ApiOperation({ summary: 'Export payroll preparation summary in JSON, XLSX, PDF, or CSV via API key' })
  async exportPayroll(
    @Req() req: IntegrationApiKeyRequest,
    @Query('payrollPeriodId') payrollPeriodId: string | undefined,
    @Query('format') format: 'json' | 'xlsx' | 'pdf' | 'csv' = 'json',
    @Res() res: Response,
  ) {
    const exported = await this.integrationsService.exportExternalPayroll(
      req.integrationSupabase,
      req.integrationOrgId,
      req.integrationApiKeyId,
      req.integrationApiKeyScopes,
      payrollPeriodId,
      format,
    );

    if (format === 'json') {
      res.json(exported.dataset);
      return;
    }

    res.setHeader('Content-Type', exported.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.fileName}"`);
    res.setHeader('X-Report-Sha256', exported.fileSha256);
    res.send(exported.buffer);
  }
}
