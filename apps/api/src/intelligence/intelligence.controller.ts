import { Body, Controller, Get, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TypedSupabaseClient } from '@timeos/database';
import type { AuthContext } from '@timeos/shared';
import {
  askAiAssistantSchema,
  runIntelligenceScanSchema,
  sendDocumentRemindersSchema,
  summarizeReportSchema,
  updateAiProviderConfigSchema,
  updateInsightStatusSchema,
  uuidSchema,
  type AskAiAssistantInput,
  type RunIntelligenceScanInput,
  type SendDocumentRemindersInput,
  type SummarizeReportInput,
  type UpdateAiProviderConfigInput,
  type UpdateInsightStatusInput,
} from '@timeos/validation';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { RequireSubscriptionModule } from '../auth/decorators/require-subscription-module.decorator';
import { UserSupabase } from '../auth/decorators/user-supabase.decorator';
import { OrganizationGuard } from '../auth/guards/organization.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { IntelligenceService } from './intelligence.service';

@ApiTags('Workforce Intelligence & AI Assistant')
@ApiBearerAuth()
@Controller('intelligence')
@RequireSubscriptionModule('workforceIntelligence')
@UseGuards(SupabaseAuthGuard, OrganizationGuard, PermissionsGuard)
export class IntelligenceController {
  constructor(private readonly intelligenceService: IntelligenceService) {}

  @Get('overview')
  @RequirePermissions('attendance.read')
  @ApiOperation({
    summary:
      'Get scoped staffing analytics, branch comparison, trends, shift recommendations, document expiry reminders, and alerts',
  })
  getOverview(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query('branchId') branchId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    if (branchId) uuidSchema.parse(branchId);
    return this.intelligenceService.getOverview(supabase, authContext, {
      branchId,
      startDate,
      endDate,
    });
  }

  @Post('scan')
  @RequirePermissions('attendance.approve')
  @ApiOperation({
    summary:
      'Run deterministic anomaly, unusual overtime, missed punch, duplicate identity, suspicious location, and document expiry scan',
  })
  runScan(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(runIntelligenceScanSchema)) body: RunIntelligenceScanInput,
  ) {
    return this.intelligenceService.runDetectionScan(supabase, authContext, body);
  }

  @Patch('insights/:insightId')
  @RequirePermissions('attendance.approve')
  @ApiOperation({ summary: 'Acknowledge, dismiss, or resolve a detected workforce insight alert' })
  updateInsightStatus(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('insightId') insightId: string,
    @Body(new ZodValidationPipe(updateInsightStatusSchema)) body: UpdateInsightStatusInput,
  ) {
    uuidSchema.parse(insightId);
    return this.intelligenceService.updateInsightStatus(supabase, authContext, insightId, body);
  }

  @Post('documents/send-reminders')
  @RequirePermissions('employees.manage')
  @ApiOperation({ summary: 'Dispatch notifications for expiring or expired employee documents' })
  sendDocumentReminders(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(sendDocumentRemindersSchema)) body: SendDocumentRemindersInput,
  ) {
    return this.intelligenceService.sendDocumentExpiryReminders(supabase, authContext, body);
  }

  @Post('assistant/ask')
  @RequirePermissions('attendance.read')
  @ApiOperation({
    summary:
      'Ask a natural-language workforce query using strictly permission-filtered server-side data and non-AI fallback',
  })
  askAssistant(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(askAiAssistantSchema)) body: AskAiAssistantInput,
  ) {
    return this.intelligenceService.askAssistant(supabase, authContext, body);
  }

  @Get('assistant/history')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List caller private AI workforce assistant conversation history' })
  listAssistantHistory(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.intelligenceService.listAssistantHistory(supabase, authContext);
  }

  @Post('reports/summarize')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'Generate an AI or fallback executive summary for any scoped TimeOS report' })
  summarizeReport(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(summarizeReportSchema)) body: SummarizeReportInput,
  ) {
    return this.intelligenceService.summarizeReport(supabase, authContext, body);
  }

  @Get('provider')
  @RequirePermissions('organizations.read')
  @ApiOperation({ summary: 'Inspect active organization AI provider configuration (secrets masked)' })
  getProviderConfig(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.intelligenceService.getProviderConfig(supabase, authContext);
  }

  @Put('provider')
  @RequirePermissions('organizations.manage')
  @ApiOperation({ summary: 'Configure replaceable AI provider (deterministic fallback, local Ollama, or OpenAI-compatible)' })
  updateProviderConfig(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(updateAiProviderConfigSchema)) body: UpdateAiProviderConfigInput,
  ) {
    return this.intelligenceService.updateProviderConfig(supabase, authContext, body);
  }
}
