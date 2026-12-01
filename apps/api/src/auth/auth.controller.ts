import { Controller, Get, Optional, Param, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { NotFoundError, type AuthContext, type PublicOrganizationBrandingDto } from '@timeos/shared';
import { publicBrandingQuerySchema, type PublicBrandingQueryInput } from '@timeos/validation';
import type { Response } from 'express';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { sendImageResponse } from '../common/storage/image-storage.helper';
import { SupabaseService } from '../supabase/supabase.service';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { SupabaseAuthGuard } from './guards/supabase-auth.guard';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    @Optional() private readonly authService?: AuthService,
    @Optional() private readonly supabaseService?: SupabaseService,
  ) {}

  @Get('me')
  @ApiBearerAuth()
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Get authenticated user profile, memberships, and active permissions' })
  @ApiOkResponse({ description: 'Resolved server-side auth context' })
  getMe(@CurrentUser() authContext: AuthContext): AuthContext {
    return authContext;
  }

  @Get('branding')
  @ApiOperation({ summary: 'Public non-PII client company logo & display name lookup for login branding' })
  async getPublicBranding(
    @Query(new ZodValidationPipe(publicBrandingQuerySchema)) query: PublicBrandingQueryInput,
  ): Promise<{ found: boolean; branding: PublicOrganizationBrandingDto | null }> {
    if (!this.authService || !this.supabaseService?.hasAdminClient()) {
      return { found: false, branding: null };
    }
    const branding = await this.authService.getPublicBrandingBySlug(
      this.supabaseService.getAdminClient(),
      query.slug,
    );
    return {
      found: Boolean(branding),
      branding,
    };
  }

  @Get('branding/logo/:slug')
  @ApiOperation({ summary: 'Stream public client company logo image for login pages' })
  async getPublicBrandingLogo(
    @Param('slug') rawSlug: string,
    @Res() res: Response,
  ): Promise<void> {
    const parsed = publicBrandingQuerySchema.parse({ slug: rawSlug });
    if (!this.authService || !this.supabaseService?.hasAdminClient()) {
      throw new NotFoundError('OrganizationLogo', parsed.slug);
    }
    const file = await this.authService.downloadPublicLogoBySlug(
      this.supabaseService.getAdminClient(),
      parsed.slug,
    );
    sendImageResponse(res, file);
  }
}
