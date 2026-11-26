import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TypedSupabaseClient } from '@timeos/database';
import type { AuthContext, UserProfile } from '@timeos/shared';
import { updateUserProfileSchema, type UpdateUserProfileInput } from '@timeos/validation';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UserSupabase } from '../auth/decorators/user-supabase.decorator';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AccessService } from './access.service';

@ApiTags('User Profile')
@ApiBearerAuth()
@Controller('profile')
@UseGuards(SupabaseAuthGuard)
export class ProfileController {
  constructor(private readonly accessService: AccessService) {}

  @Get()
  @ApiOperation({ summary: 'Get authenticated user profile' })
  getProfile(@CurrentUser() authContext: AuthContext): UserProfile {
    return authContext.profile;
  }

  @Patch()
  @ApiOperation({ summary: 'Update authenticated user profile' })
  updateProfile(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(updateUserProfileSchema)) body: UpdateUserProfileInput,
  ): Promise<UserProfile> {
    return this.accessService.updateProfile(supabase, authContext, body);
  }
}
