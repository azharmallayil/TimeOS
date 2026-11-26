import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TypedSupabaseClient } from '@timeos/database';
import type { AuthContext } from '@timeos/shared';
import {
  acceptInvitationSchema,
  createInvitationSchema,
  updateMembershipSchema,
  type AcceptInvitationInput,
  type CreateInvitationInput,
  type UpdateMembershipInput,
} from '@timeos/validation';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { UserSupabase } from '../auth/decorators/user-supabase.decorator';
import { OrganizationGuard } from '../auth/guards/organization.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AccessService } from './access.service';

@ApiTags('Access Control & Invitations')
@ApiBearerAuth()
@Controller()
@UseGuards(SupabaseAuthGuard)
export class AccessController {
  constructor(private readonly accessService: AccessService) {}

  @Get('roles')
  @UseGuards(OrganizationGuard)
  @ApiOperation({ summary: 'List assignable roles within active organization' })
  listRoles(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.accessService.listRoles(supabase, authContext.activeOrganizationId as string);
  }

  @Get('memberships')
  @UseGuards(OrganizationGuard, PermissionsGuard)
  @RequirePermissions('memberships.read')
  @ApiOperation({ summary: 'List organization members and branch assignments' })
  listMemberships(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.accessService.listMemberships(
      supabase,
      authContext.activeOrganizationId as string,
    );
  }

  @Patch('memberships/:id')
  @UseGuards(OrganizationGuard, PermissionsGuard)
  @RequirePermissions('memberships.manage')
  @ApiOperation({ summary: 'Update member role, status, or branch assignments' })
  updateMembership(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') membershipId: string,
    @Body(new ZodValidationPipe(updateMembershipSchema)) body: UpdateMembershipInput,
  ) {
    return this.accessService.updateMembership(supabase, authContext, membershipId, body);
  }

  @Get('invitations')
  @UseGuards(OrganizationGuard, PermissionsGuard)
  @RequirePermissions('memberships.read')
  @ApiOperation({ summary: 'List invitations for the active organization' })
  listInvitations(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
  ) {
    return this.accessService.listInvitations(
      supabase,
      authContext.activeOrganizationId as string,
    );
  }

  @Post('invitations')
  @UseGuards(OrganizationGuard, PermissionsGuard)
  @RequirePermissions('memberships.manage')
  @ApiOperation({ summary: 'Create a single-use organization onboarding invitation' })
  createInvitation(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(createInvitationSchema)) body: CreateInvitationInput,
  ) {
    return this.accessService.createInvitation(supabase, authContext, body);
  }

  @Post('invitations/accept')
  @ApiOperation({ summary: 'Accept an organization invitation as the authenticated user' })
  acceptInvitation(
    @UserSupabase() supabase: TypedSupabaseClient,
    @Body(new ZodValidationPipe(acceptInvitationSchema)) body: AcceptInvitationInput,
  ) {
    return this.accessService.acceptInvitation(supabase, body);
  }
}
