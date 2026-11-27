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
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TypedSupabaseClient } from '@timeos/database';
import type { AuthContext } from '@timeos/shared';
import {
  bulkImportEmployeesSchema,
  createEmployeeDocumentSchema,
  createEmployeeSchema,
  paginationSchema,
  updateEmployeeDocumentSchema,
  updateEmployeeSchema,
  uploadEmployeeDocumentPdfSchema,
  uuidSchema,
  type BulkImportEmployeesInput,
  type CreateEmployeeDocumentInput,
  type CreateEmployeeInput,
  type UpdateEmployeeDocumentInput,
  type UpdateEmployeeInput,
  type UploadEmployeeDocumentPdfInput,
} from '@timeos/validation';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { UserSupabase } from '../auth/decorators/user-supabase.decorator';
import { OrganizationGuard } from '../auth/guards/organization.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { sendPdfResponse } from '../common/storage/pdf-storage.helper';
import { type EmployeeListQuery, EmployeesService } from './employees.service';

const employeeQuerySchema = paginationSchema.extend({
  q: z.string().max(100).optional(),
  branchId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  status: z.enum(['active', 'inactive', 'suspended', 'terminated', 'on_probation']).optional(),
});

@ApiTags('Employees')
@ApiBearerAuth()
@Controller('employees')
@UseGuards(SupabaseAuthGuard, OrganizationGuard, PermissionsGuard)
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get()
  @RequirePermissions('employees.read')
  @ApiOperation({ summary: 'List employees scoped to active organization and branch access' })
  listEmployees(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query(new ZodValidationPipe(employeeQuerySchema)) query: EmployeeListQuery,
  ) {
    return this.employeesService.listEmployees(supabase, authContext, query);
  }

  @Get('import/template')
  @RequirePermissions('employees.read')
  @ApiOperation({ summary: 'Download CSV template for bulk employee Excel/CSV onboarding' })
  downloadTemplate(@Res() res: Response) {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="timeos-employee-import-template.csv"');
    res.send(this.employeesService.getImportTemplateCsv());
  }

  @Post('import')
  @RequirePermissions('employees.manage')
  @ApiOperation({ summary: 'Bulk import employees from .xlsx, .csv, or structured JSON with dry-run preview' })
  bulkImportEmployees(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(bulkImportEmployeesSchema)) body: BulkImportEmployeesInput,
  ) {
    return this.employeesService.bulkImportEmployees(supabase, authContext, body);
  }

  @Get(':id')
  @RequirePermissions('employees.read')
  @ApiOperation({ summary: 'Get single employee record within active organization' })
  getEmployee(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.employeesService.getEmployee(supabase, authContext, id);
  }

  @Post()
  @RequirePermissions('employees.manage')
  @ApiOperation({ summary: 'Create an employee in the active organization' })
  createEmployee(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createEmployeeSchema)) body: CreateEmployeeInput,
  ) {
    return this.employeesService.createEmployee(supabase, authContext, body);
  }

  @Patch(':id')
  @RequirePermissions('employees.manage')
  @ApiOperation({ summary: 'Update an employee in the active organization' })
  updateEmployee(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateEmployeeSchema)) body: UpdateEmployeeInput,
  ) {
    return this.employeesService.updateEmployee(supabase, authContext, id, body);
  }

  @Get(':id/documents')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'List employee documents (employees.read or self-service)' })
  listDocuments(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.employeesService.listDocuments(supabase, authContext, id);
  }

  @Post(':id/documents')
  @RequirePermissions('employees.manage')
  @ApiOperation({ summary: 'Attach employee document metadata and automatic expiry classification' })
  createDocument(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createEmployeeDocumentSchema)) body: CreateEmployeeDocumentInput,
  ) {
    return this.employeesService.createDocument(supabase, authContext, id, body);
  }

  @Patch(':id/documents/:docId')
  @RequirePermissions('employees.manage')
  @ApiOperation({ summary: 'Update employee document metadata or status' })
  updateDocument(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Param('docId') docId: string,
    @Body(new ZodValidationPipe(updateEmployeeDocumentSchema)) body: UpdateEmployeeDocumentInput,
  ) {
    return this.employeesService.updateDocument(supabase, authContext, id, docId, body);
  }

  @Delete(':id/documents/:docId')
  @RequirePermissions('employees.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an employee document record and stored PDF' })
  deleteDocument(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Param('docId') docId: string,
  ) {
    uuidSchema.parse(id);
    uuidSchema.parse(docId);
    return this.employeesService.deleteDocument(supabase, authContext, id, docId);
  }

  @Post(':id/documents/:docId/file')
  @RequirePermissions('employees.manage')
  @ApiOperation({ summary: 'Upload or replace the stored PDF file for an employee document' })
  uploadDocumentFile(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Param('docId') docId: string,
    @Body(new ZodValidationPipe(uploadEmployeeDocumentPdfSchema)) body: UploadEmployeeDocumentPdfInput,
  ) {
    uuidSchema.parse(id);
    uuidSchema.parse(docId);
    return this.employeesService.uploadDocumentFile(supabase, authContext, id, docId, body);
  }

  @Get(':id/documents/:docId/file')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'View or download an employee document PDF (HR or self-service)' })
  async downloadDocumentFile(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Param('docId') docId: string,
    @Query('download') download: string | undefined,
    @Res() res: Response,
  ) {
    uuidSchema.parse(id);
    uuidSchema.parse(docId);
    const file = await this.employeesService.downloadDocumentFile(supabase, authContext, id, docId);
    sendPdfResponse(res, file, download);
  }
}
