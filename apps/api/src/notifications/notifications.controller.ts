import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TypedSupabaseClient } from '@timeos/database';
import type { AuthContext, NotificationChannel } from '@timeos/shared';
import {
  sendNotificationSchema,
  updateNotificationPreferenceSchema,
  updateNotificationProviderSchema,
  upsertNotificationTemplateSchema,
  type SendNotificationInput,
  type UpdateNotificationPreferenceInput,
  type UpdateNotificationProviderInput,
  type UpsertNotificationTemplateInput,
} from '@timeos/validation';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { UserSupabase } from '../auth/decorators/user-supabase.decorator';
import { OrganizationGuard } from '../auth/guards/organization.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { NotificationsService } from './notifications.service';

@ApiTags('Notification Providers, Templates & Preferences')
@ApiBearerAuth()
@Controller('notifications')
@UseGuards(SupabaseAuthGuard, OrganizationGuard, PermissionsGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('providers')
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'List notification providers (in-app, email, push, provider-configurable paid WhatsApp)' })
  listProviders(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.notificationsService.listProviders(supabase, authContext);
  }

  @Patch('providers/:channel')
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'Configure a notification channel provider (requires paid acknowledgement for WhatsApp)' })
  updateProvider(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('channel') channel: NotificationChannel,
    @Body(new ZodValidationPipe(updateNotificationProviderSchema))
    body: UpdateNotificationProviderInput,
  ) {
    return this.notificationsService.updateProvider(supabase, authContext, channel, body);
  }

  @Get('templates')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'List notification templates across channels' })
  listTemplates(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.notificationsService.listTemplates(supabase, authContext);
  }

  @Post('templates')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Create or update a notification template (HR/Org Admin)' })
  upsertTemplate(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(upsertNotificationTemplateSchema))
    body: UpsertNotificationTemplateInput,
  ) {
    return this.notificationsService.upsertTemplate(supabase, authContext, body);
  }

  @Get('preferences')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'List user and org-default notification channel preferences' })
  listPreferences(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.notificationsService.listPreferences(supabase, authContext);
  }

  @Patch('preferences')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Update personal or org-default notification channel opt-ins' })
  updatePreference(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(updateNotificationPreferenceSchema))
    body: UpdateNotificationPreferenceInput,
  ) {
    return this.notificationsService.updatePreference(supabase, authContext, body);
  }

  @Get('deliveries')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'List notification delivery logs across channels' })
  listDeliveries(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.notificationsService.listDeliveries(supabase, authContext);
  }

  @Post('send')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Dispatch notification via abstracted channel providers & templates' })
  sendNotification(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(sendNotificationSchema)) body: SendNotificationInput,
  ) {
    return this.notificationsService.sendNotification(supabase, authContext, body);
  }
}
