import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TypedSupabaseClient } from '@timeos/database';
import type { AuthContext } from '@timeos/shared';
import {
  createBranchSchema,
  createCostCenterSchema,
  createDepartmentSchema,
  createLocationSchema,
  createOrganizationSchema,
  createSupportGrantSchema,
  registerOrganizationPendingSchema,
  switchOrganizationSchema,
  updateOrganizationSettingsSchema,
  uploadOrganizationLogoSchema,
  uuidSchema,
  type CreateBranchInput,
  type CreateCostCenterInput,
  type CreateDepartmentInput,
  type CreateLocationInput,
  type CreateOrganizationInput,
  type CreateSupportGrantInput,
  type RegisterOrganizationPendingInput,
  type SwitchOrganizationInput,
  type UpdateOrganizationSettingsInput,
  type UploadOrganizationLogoInput,
} from '@timeos/validation';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { UserSupabase } from '../auth/decorators/user-supabase.decorator';
import { OrganizationGuard } from '../auth/guards/organization.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { PlatformAdminGuard } from '../auth/guards/platform-admin.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { OrganizationsService } from './organizations.service';

@ApiTags('Organizations')
@ApiBearerAuth()
@Controller('organizations')
@UseGuards(SupabaseAuthGuard)
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Post()
  @UseGuards(PlatformAdminGuard)
  @ApiOperation({ summary: 'Platform-admin restricted legacy endpoint to create an organization' })
  createOrganization(
    @UserSupabase() supabase: TypedSupabaseClient,
    @Body(new ZodValidationPipe(createOrganizationSchema)) body: CreateOrganizationInput,
  ) {
    return this.organizationsService.createOrganization(supabase, body);
  }

  @Post('register')
  @UseGuards(PlatformAdminGuard)
  @ApiOperation({
    summary: 'Platform-admin restricted endpoint to register a tenant organization in pending_approval status',
  })
  registerOrganizationPending(
    @UserSupabase() supabase: TypedSupabaseClient,
    @Body(new ZodValidationPipe(registerOrganizationPendingSchema))
    body: RegisterOrganizationPendingInput,
  ) {
    return this.organizationsService.registerOrganizationPending(supabase, body);
  }

  @Get('plans')
  @ApiOperation({ summary: 'List active configurable subscription plans (limits & module capabilities)' })
  listPublicPlans(@UserSupabase() supabase: TypedSupabaseClient) {
    return this.organizationsService.listPublicPlans(supabase);
  }

  @Post('switch')
  @ApiOperation({ summary: 'Switch active organization for an existing member' })
  switchOrganization(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(switchOrganizationSchema)) body: SwitchOrganizationInput,
  ) {
    return this.organizationsService.switchOrganization(
      supabase,
      authContext,
      body.organizationId,
    );
  }

  @Get('current')
  @UseGuards(OrganizationGuard)
  @ApiOperation({ summary: 'Get active organization details, settings, and subscription limits' })
  @ApiOkResponse({ description: 'Active organization summary' })
  getCurrentOrganization(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.organizationsService.getCurrentOrganization(
      supabase,
      authContext.activeOrganizationId as string,
    );
  }

  @Patch('current/settings')
  @UseGuards(OrganizationGuard, PermissionsGuard)
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'Update active organization name or settings' })
  updateCurrentSettings(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(updateOrganizationSettingsSchema))
    body: UpdateOrganizationSettingsInput,
  ) {
    return this.organizationsService.updateCurrentSettings(supabase, authContext, body);
  }

  @Post('current/logo')
  @UseGuards(OrganizationGuard, PermissionsGuard)
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'Upload or replace active organization company logo (PNG, JPEG, WebP)' })
  uploadCurrentLogo(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(uploadOrganizationLogoSchema)) body: UploadOrganizationLogoInput,
  ) {
    return this.organizationsService.uploadCurrentLogo(supabase, authContext, body);
  }

  @Delete('current/logo')
  @UseGuards(OrganizationGuard, PermissionsGuard)
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'Remove active organization company logo' })
  deleteCurrentLogo(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.organizationsService.deleteCurrentLogo(supabase, authContext);
  }

  @Get('current/branches')
  @UseGuards(OrganizationGuard)
  @ApiOperation({ summary: 'List branches accessible to the current member' })
  listBranches(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.organizationsService.listBranches(supabase, authContext);
  }

  @Post('current/branches')
  @UseGuards(OrganizationGuard, PermissionsGuard)
  @RequirePermissions('branches.manage')
  @ApiOperation({ summary: 'Create a branch in the active organization' })
  createBranch(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createBranchSchema)) body: CreateBranchInput,
  ) {
    return this.organizationsService.createBranch(supabase, authContext, body);
  }

  @Get('current/locations')
  @UseGuards(OrganizationGuard)
  @ApiOperation({ summary: 'List locations within accessible branches' })
  listLocations(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.organizationsService.listLocations(supabase, authContext);
  }

  @Post('current/locations')
  @UseGuards(OrganizationGuard, PermissionsGuard)
  @RequirePermissions('branches.manage')
  @ApiOperation({ summary: 'Create a location under a branch in the active organization' })
  createLocation(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createLocationSchema)) body: CreateLocationInput,
  ) {
    return this.organizationsService.createLocation(supabase, authContext, body);
  }

  @Get('current/departments')
  @UseGuards(OrganizationGuard)
  @ApiOperation({ summary: 'List departments in the active organization' })
  listDepartments(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.organizationsService.listDepartments(
      supabase,
      authContext.activeOrganizationId as string,
    );
  }

  @Post('current/departments')
  @UseGuards(OrganizationGuard, PermissionsGuard)
  @RequirePermissions('departments.manage')
  @ApiOperation({ summary: 'Create a department in the active organization' })
  createDepartment(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createDepartmentSchema)) body: CreateDepartmentInput,
  ) {
    return this.organizationsService.createDepartment(supabase, authContext, body);
  }

  @Get('current/cost-centers')
  @UseGuards(OrganizationGuard)
  @ApiOperation({ summary: 'List cost centers in the active organization' })
  listCostCenters(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.organizationsService.listCostCenters(
      supabase,
      authContext.activeOrganizationId as string,
    );
  }

  @Post('current/cost-centers')
  @UseGuards(OrganizationGuard, PermissionsGuard)
  @RequirePermissions('departments.manage')
  @ApiOperation({ summary: 'Create a cost center in the active organization' })
  createCostCenter(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createCostCenterSchema)) body: CreateCostCenterInput,
  ) {
    return this.organizationsService.createCostCenter(supabase, authContext, body);
  }

  @Get('current/subscription')
  @UseGuards(OrganizationGuard, PermissionsGuard)
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Inspect active organization subscription plan, usage vs limits, and enabled modules' })
  getCurrentSubscription(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.organizationsService.getCurrentSubscription(
      supabase,
      authContext.activeOrganizationId as string,
    );
  }

  @Get('current/support-access')
  @UseGuards(OrganizationGuard, PermissionsGuard)
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'List explicit SaaS support access authorization grants for this organization' })
  listSupportGrants(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.organizationsService.listSupportGrants(
      supabase,
      authContext.activeOrganizationId as string,
    );
  }

  @Post('current/support-access')
  @UseGuards(OrganizationGuard, PermissionsGuard)
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'Explicitly authorize time-bounded platform support access for configuration assistance' })
  createSupportGrant(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createSupportGrantSchema)) body: CreateSupportGrantInput,
  ) {
    return this.organizationsService.createSupportGrant(supabase, authContext, body);
  }

  @Delete('current/support-access/:grantId')
  @UseGuards(OrganizationGuard, PermissionsGuard)
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'Immediately revoke an active platform support access grant' })
  revokeSupportGrant(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('grantId') grantId: string,
  ) {
    uuidSchema.parse(grantId);
    return this.organizationsService.revokeSupportGrant(supabase, authContext, grantId);
  }
}
