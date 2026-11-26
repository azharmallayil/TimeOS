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
  createApiKeySchema,
  createWebhookSubscriptionSchema,
  integrationLogsQuerySchema,
  updateWebhookSubscriptionSchema,
  type CreateApiKeyInput,
  type CreateWebhookSubscriptionInput,
  type IntegrationLogsQueryInput,
  type UpdateWebhookSubscriptionInput,
} from '@timeos/validation';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { RequireSubscriptionModule } from '../auth/decorators/require-subscription-module.decorator';
import { UserSupabase } from '../auth/decorators/user-supabase.decorator';
import { OrganizationGuard } from '../auth/guards/organization.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { IntegrationsService } from './integrations.service';

@ApiTags('Integrations: API Keys, Webhooks & Delivery Logs')
@ApiBearerAuth()
@Controller('integrations')
@RequireSubscriptionModule('apiAccess')
@UseGuards(SupabaseAuthGuard, OrganizationGuard, PermissionsGuard)
export class IntegrationsController {
  constructor(private readonly integrationsService: IntegrationsService) {}

  @Get('api-keys')
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'List scoped integration API keys (prefixes & scopes only)' })
  listApiKeys(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.integrationsService.listApiKeys(supabase, authContext);
  }

  @Post('api-keys')
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'Generate a scoped SHA-256 hashed integration API key (plaintext shown once)' })
  createApiKey(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createApiKeySchema)) body: CreateApiKeyInput,
  ) {
    return this.integrationsService.createApiKey(supabase, authContext, body);
  }

  @Post('api-keys/:id/revoke')
  @RequirePermissions('organizations.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke an integration API key' })
  revokeApiKey(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.integrationsService.revokeApiKey(supabase, authContext, id);
  }

  @Get('webhooks')
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'List HMAC-signed webhook subscriptions' })
  listWebhooks(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.integrationsService.listWebhooks(supabase, authContext);
  }

  @Post('webhooks')
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'Create HTTPS webhook subscription with HMAC-SHA256 signing secret' })
  createWebhook(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createWebhookSubscriptionSchema))
    body: CreateWebhookSubscriptionInput,
  ) {
    return this.integrationsService.createWebhook(supabase, authContext, body);
  }

  @Patch('webhooks/:id')
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'Update webhook subscription events, retry count, or active status' })
  updateWebhook(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateWebhookSubscriptionSchema))
    body: UpdateWebhookSubscriptionInput,
  ) {
    return this.integrationsService.updateWebhook(supabase, authContext, id, body);
  }

  @Delete('webhooks/:id')
  @RequirePermissions('organizations.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete webhook subscription' })
  deleteWebhook(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.integrationsService.deleteWebhook(supabase, authContext, id);
  }

  @Post('webhooks/:id/test')
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'Dispatch signed webhook connectivity test and record log' })
  testWebhook(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.integrationsService.testWebhook(supabase, authContext, id);
  }

  @Get('logs')
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'List inbound REST/import and outbound webhook/export integration logs' })
  listLogs(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query(new ZodValidationPipe(integrationLogsQuerySchema)) query: IntegrationLogsQueryInput,
  ) {
    return this.integrationsService.listLogs(supabase, authContext, query);
  }

  @Post('logs/:id/retry')
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'Retry a failed or retrying outbound webhook delivery with backoff tracking' })
  retryWebhookDelivery(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.integrationsService.retryWebhookDelivery(supabase, authContext, id);
  }
}
