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
import type { AuthContext } from '@timeos/shared';
import {
  assignAuthorizedLocationSchema,
  createWorkLocationSchema,
  mobileEventsQuerySchema,
  mobileRetentionPurgeSchema,
  registerMobileDeviceSchema,
  submitMobilePunchSchema,
  syncMobilePunchesBatchSchema,
  updateMobilePrivacySchema,
  type AssignAuthorizedLocationInput,
  type CreateWorkLocationInput,
  type MobileEventsQueryInput,
  type MobileRetentionPurgeInput,
  type RegisterMobileDeviceInput,
  type SubmitMobilePunchInput,
  type SyncMobilePunchesBatchInput,
  type UpdateMobilePrivacyInput,
} from '@timeos/validation';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { RequireSubscriptionModule } from '../auth/decorators/require-subscription-module.decorator';
import { UserSupabase } from '../auth/decorators/user-supabase.decorator';
import { OrganizationGuard } from '../auth/guards/organization.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { MobileService } from './mobile.service';

@ApiTags('Mobile Attendance & Location Intelligence')
@ApiBearerAuth()
@Controller('mobile')
@RequireSubscriptionModule('mobileAttendance')
@UseGuards(SupabaseAuthGuard, OrganizationGuard, PermissionsGuard)
export class MobileController {
  constructor(private readonly mobileService: MobileService) {}

  @Get('locations')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List geofenced work sites, project sites, authorized assignments & privacy policy' })
  getMobileContext(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.mobileService.getMobileLocationContext(supabase, authContext);
  }

  @Post('locations')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Create circular geofenced work location or project site (HR/Org Admin)' })
  createWorkLocation(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createWorkLocationSchema)) body: CreateWorkLocationInput,
  ) {
    return this.mobileService.createWorkLocation(supabase, authContext, body);
  }

  @Get('authorized-locations')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List employee-authorized geofence location mappings' })
  listAuthorizedLocations(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query('employeeId') employeeId?: string,
  ) {
    return this.mobileService.listAuthorizedLocations(supabase, authContext, employeeId);
  }

  @Post('authorized-locations')
  @RequirePermissions('employees.manage')
  @ApiOperation({ summary: 'Assign an authorized branch or project site to an employee' })
  assignAuthorizedLocation(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(assignAuthorizedLocationSchema)) body: AssignAuthorizedLocationInput,
  ) {
    return this.mobileService.assignAuthorizedLocation(supabase, authContext, body);
  }

  @Delete('authorized-locations/:id')
  @RequirePermissions('employees.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove an employee-authorized location assignment' })
  removeAuthorizedLocation(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.mobileService.removeAuthorizedLocation(supabase, authContext, id);
  }

  @Get('devices')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List registered mobile PWA devices and active sessions' })
  listMobileDevices(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.mobileService.listMobileDevices(supabase, authContext);
  }

  @Post('devices/register')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Register mobile PWA device and issue/refresh active session' })
  registerMobileDevice(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(registerMobileDeviceSchema)) body: RegisterMobileDeviceInput,
  ) {
    return this.mobileService.registerMobileDevice(supabase, authContext, body);
  }

  @Post('devices/:id/revoke')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Revoke a registered mobile device and terminate its active sessions' })
  revokeMobileDevice(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.mobileService.revokeMobileDevice(supabase, authContext, id);
  }

  @Get('punches')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List mobile attendance events with role-restricted location visibility' })
  listMobilePunches(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query(new ZodValidationPipe(mobileEventsQuerySchema)) query: MobileEventsQueryInput,
  ) {
    return this.mobileService.listMobilePunches(supabase, authContext, query);
  }

  @Post('punches')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Submit online mobile clock IN/OUT with circular geofence verification' })
  submitMobilePunch(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(submitMobilePunchSchema)) body: SubmitMobilePunchInput,
  ) {
    return this.mobileService.submitMobilePunch(supabase, authContext, body);
  }

  @Post('punches/sync')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Synchronize offline IndexedDB queued attendance events idempotently' })
  syncMobilePunches(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(syncMobilePunchesBatchSchema)) body: SyncMobilePunchesBatchInput,
  ) {
    return this.mobileService.syncMobilePunchesBatch(supabase, authContext, body);
  }

  @Get('privacy')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Get organization location privacy and retention configuration' })
  getPrivacyPolicy(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.mobileService.getPrivacyPolicy(supabase, authContext);
  }

  @Patch('privacy')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Configure GPS retention, accuracy threshold, photo policy, and coordinate masking' })
  updatePrivacyPolicy(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(updateMobilePrivacySchema)) body: UpdateMobilePrivacyInput,
  ) {
    return this.mobileService.updatePrivacyPolicy(supabase, authContext, body);
  }

  @Post('retention/purge')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Purge expired GPS coordinates and verification photos per retention policy' })
  purgeExpiredLocationData(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(mobileRetentionPurgeSchema)) body: MobileRetentionPurgeInput,
  ) {
    return this.mobileService.purgeExpiredLocationData(supabase, authContext, body);
  }

  @Get('notifications')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List mobile in-app notifications for caller or accessible team' })
  listNotifications(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.mobileService.listNotifications(supabase, authContext);
  }

  @Post('notifications/:id/read')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Mark a notification read' })
  markNotificationRead(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.mobileService.markNotificationRead(supabase, authContext, id);
  }
}
