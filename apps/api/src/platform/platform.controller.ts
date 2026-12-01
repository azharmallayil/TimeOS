import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TypedSupabaseClient } from '@timeos/database';
import type { AuthContext } from '@timeos/shared';
import {
  approveOrganizationSchema,
  createSubscriptionPlanSchema,
  platformAuditQuerySchema,
  platformRegisterClientSchema,
  suspendOrganizationSchema,
  updateCustomerConfigSchema,
  updateSubscriptionPlanSchema,
  updateTenantSubscriptionSchema,
  uploadClientDocumentSchema,
  uploadOrganizationLogoSchema,
  uuidSchema,
  type ApproveOrganizationInput,
  type CreateSubscriptionPlanInput,
  type PlatformAuditQueryInput,
  type PlatformRegisterClientInput,
  type SuspendOrganizationInput,
  type UpdateCustomerConfigInput,
  type UpdateSubscriptionPlanInput,
  type UpdateTenantSubscriptionInput,
  type UploadClientDocumentInput,
  type UploadOrganizationLogoInput,
} from '@timeos/validation';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UserSupabase } from '../auth/decorators/user-supabase.decorator';
import { PlatformAdminGuard } from '../auth/guards/platform-admin.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { sendPdfResponse } from '../common/storage/pdf-storage.helper';
import { PlatformService } from './platform.service';

@ApiTags('Platform Owner SaaS Console')
@ApiBearerAuth()
@Controller('platform')
@UseGuards(SupabaseAuthGuard, PlatformAdminGuard)
export class PlatformController {
  constructor(private readonly platformService: PlatformService) {}

  @Get('health')
  @ApiOperation({
    summary:
      'Inspect platform system health via aggregate telemetry without unrestricted access to customer biometric/employee PII',
  })
  getSystemHealth(@UserSupabase() supabase: TypedSupabaseClient) {
    return this.platformService.getSystemHealth(supabase);
  }

  @Get('plans')
  @ApiOperation({ summary: 'List configurable SaaS subscription plans (no hard-coded pricing)' })
  listPlans(@UserSupabase() supabase: TypedSupabaseClient) {
    return this.platformService.listPlans(supabase);
  }

  @Post('plans')
  @ApiOperation({ summary: 'Create configurable subscription plan with limits & module flags' })
  createPlan(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createSubscriptionPlanSchema)) body: CreateSubscriptionPlanInput,
  ) {
    return this.platformService.createPlan(supabase, authContext, body);
  }

  @Patch('plans/:planId')
  @ApiOperation({ summary: 'Update configurable subscription plan limits or enabled modules' })
  updatePlan(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('planId') planId: string,
    @Body(new ZodValidationPipe(updateSubscriptionPlanSchema)) body: UpdateSubscriptionPlanInput,
  ) {
    uuidSchema.parse(planId);
    return this.platformService.updatePlan(supabase, authContext, planId, body);
  }

  @Get('organizations')
  @ApiOperation({ summary: 'Monitor tenant organizations, plans, aggregate usage vs quotas, and activity' })
  listOrganizations(@UserSupabase() supabase: TypedSupabaseClient) {
    return this.platformService.listTenants(supabase);
  }

  @Post('organizations')
  @ApiOperation({ summary: 'Register and provision a new client organization and its primary administrator' })
  registerClient(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(platformRegisterClientSchema)) body: PlatformRegisterClientInput,
  ) {
    return this.platformService.registerClient(supabase, authContext, body);
  }

  @Post('organizations/:organizationId/documents')
  @ApiOperation({ summary: 'Upload or replace client compliance PDF (CR, VAT, National Address)' })
  uploadClientDocument(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(uploadClientDocumentSchema)) body: UploadClientDocumentInput,
  ) {
    uuidSchema.parse(organizationId);
    return this.platformService.uploadClientDocument(supabase, authContext, organizationId, body);
  }

  @Get('organizations/:organizationId/documents/:documentId/file')
  @ApiOperation({ summary: 'View or download a client compliance PDF stored in the admin vault' })
  async downloadClientDocument(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('organizationId') organizationId: string,
    @Param('documentId') documentId: string,
    @Query('download') download: string | undefined,
    @Res() res: Response,
  ) {
    uuidSchema.parse(organizationId);
    uuidSchema.parse(documentId);
    const file = await this.platformService.downloadClientDocument(
      supabase,
      authContext,
      organizationId,
      documentId,
    );
    sendPdfResponse(res, file, download);
  }

  @Post('organizations/:organizationId/logo')
  @ApiOperation({ summary: 'Upload or replace a client organization company logo (PNG, JPEG, WebP)' })
  uploadClientLogo(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(uploadOrganizationLogoSchema)) body: UploadOrganizationLogoInput,
  ) {
    uuidSchema.parse(organizationId);
    return this.platformService.uploadClientLogo(supabase, authContext, organizationId, body);
  }

  @Delete('organizations/:organizationId/logo')
  @ApiOperation({ summary: 'Remove a client organization company logo' })
  deleteClientLogo(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('organizationId') organizationId: string,
  ) {
    uuidSchema.parse(organizationId);
    return this.platformService.deleteClientLogo(supabase, authContext, organizationId);
  }

  @Get('users')
  @ApiOperation({ summary: 'List registered platform and client users without exposing credentials' })
  listUsers(@UserSupabase() supabase: TypedSupabaseClient) {
    return this.platformService.listUsers(supabase);
  }

  @Post('users/:userId/password-reset')
  @ApiOperation({ summary: 'Trigger a password reset email for a registered user' })
  triggerUserPasswordReset(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('userId') userId: string,
  ) {
    uuidSchema.parse(userId);
    return this.platformService.triggerUserPasswordReset(supabase, authContext, userId);
  }

  @Post('organizations/:organizationId/approve')
  @ApiOperation({ summary: 'Approve pending organization registration and activate subscription window' })
  approveOrganization(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(approveOrganizationSchema)) body: ApproveOrganizationInput,
  ) {
    uuidSchema.parse(organizationId);
    return this.platformService.approveOrganization(supabase, authContext, organizationId, body);
  }

  @Post('organizations/:organizationId/suspend')
  @ApiOperation({ summary: 'Suspend tenant organization & block API/external access' })
  suspendOrganization(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(suspendOrganizationSchema)) body: SuspendOrganizationInput,
  ) {
    uuidSchema.parse(organizationId);
    return this.platformService.suspendOrganization(supabase, authContext, organizationId, body);
  }

  @Post('organizations/:organizationId/reactivate')
  @ApiOperation({ summary: 'Reactivate suspended tenant organization' })
  reactivateOrganization(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('organizationId') organizationId: string,
  ) {
    uuidSchema.parse(organizationId);
    return this.platformService.reactivateOrganization(supabase, authContext, organizationId);
  }

  @Patch('organizations/:organizationId/subscription')
  @ApiOperation({ summary: 'Assign plan, trial/expiry dates, status, and employee/device/branch quota overrides' })
  updateSubscription(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(updateTenantSubscriptionSchema)) body: UpdateTenantSubscriptionInput,
  ) {
    uuidSchema.parse(organizationId);
    return this.platformService.updateTenantSubscription(supabase, authContext, organizationId, body);
  }

  @Post('organizations/:organizationId/usage-snapshot')
  @ApiOperation({ summary: 'Record aggregate usage snapshot for tenant activity tracking' })
  recordUsageSnapshot(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('organizationId') organizationId: string,
  ) {
    uuidSchema.parse(organizationId);
    return this.platformService.captureUsageSnapshot(supabase, authContext, organizationId);
  }

  @Get('audit-logs')
  @ApiOperation({ summary: 'Inspect immutable platform-level audit logs' })
  listAuditLogs(
    @UserSupabase() supabase: TypedSupabaseClient,
    @Query(new ZodValidationPipe(platformAuditQuerySchema)) query: PlatformAuditQueryInput,
  ) {
    return this.platformService.listPlatformAuditLogs(supabase, query);
  }

  @Get('support-grants')
  @ApiOperation({ summary: 'List explicit customer-authorized support access grants' })
  listSupportGrants(@UserSupabase() supabase: TypedSupabaseClient) {
    return this.platformService.listSupportGrants(supabase);
  }

  @Get('organizations/:organizationId/support-view')
  @ApiOperation({
    summary: 'Inspect non-PII tenant configuration ONLY when explicit customer support grant is active',
  })
  getSupportView(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('organizationId') organizationId: string,
  ) {
    uuidSchema.parse(organizationId);
    return this.platformService.getCustomerSupportConfig(supabase, authContext, organizationId);
  }

  @Patch('organizations/:organizationId/customer-config')
  @ApiOperation({
    summary: 'Update customer organization settings ONLY when explicit config_write support grant is active',
  })
  updateCustomerConfig(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(updateCustomerConfigSchema)) body: UpdateCustomerConfigInput,
  ) {
    uuidSchema.parse(organizationId);
    return this.platformService.updateCustomerConfigWithGrant(
      supabase,
      authContext,
      organizationId,
      body,
    );
  }
}
