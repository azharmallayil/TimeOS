import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { TablesUpdate, TypedSupabaseClient } from '@timeos/database';
import {
  AppError,
  DuplicateError,
  ForbiddenError,
  NotFoundError,
  OrganizationIsolationError,
  ValidationError,
  type AuthContext,
  type OrganizationInvitation,
  type UserProfile,
} from '@timeos/shared';
import {
  uuidSchema,
  type AcceptInvitationInput,
  type CreateInvitationInput,
  type UpdateMembershipInput,
  type UpdateUserProfileInput,
} from '@timeos/validation';
import { AuditService } from '../audit/audit.service';

export interface RoleSummaryDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  hierarchyLevel: number;
  isSystem: boolean;
}

export interface OrganizationMemberDto {
  id: string;
  organizationId: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  displayName: string | null;
  roleId: string;
  roleCode: string;
  roleName: string;
  hierarchyLevel: number;
  branchScopeMode: 'all' | 'assigned';
  branchIds: string[];
  employeeId: string | null;
  status: string;
  isActive: boolean;
  joinedAt: string | null;
}

interface MemberQueryRow {
  id: string;
  organization_id: string;
  user_id: string;
  role_id: string;
  employee_id: string | null;
  branch_scope_mode: string;
  status: string;
  is_active: boolean;
  joined_at: string | null;
  roles: {
    id: string;
    code: string;
    name: string;
    hierarchy_level: number;
  } | null;
  users: {
    id: string;
    email: string;
  } | null;
}

@Injectable()
export class AccessService {
  constructor(private readonly auditService: AuditService) {}

  async updateProfile(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: UpdateUserProfileInput,
  ): Promise<UserProfile> {
    const updates: TablesUpdate<'user_profiles'> = {};
    if (input.firstName !== undefined) updates.first_name = input.firstName;
    if (input.lastName !== undefined) updates.last_name = input.lastName;
    if (input.displayName !== undefined) updates.display_name = input.displayName;
    if (input.phone !== undefined) updates.phone = input.phone;
    if (input.preferredLocale !== undefined) updates.preferred_locale = input.preferredLocale;
    if (input.preferredTimezone !== undefined) {
      updates.preferred_timezone = input.preferredTimezone;
    }

    if (Object.keys(updates).length === 0) {
      return authContext.profile;
    }

    const { data, error } = await supabase
      .from('user_profiles')
      .update(updates)
      .eq('id', authContext.user.id)
      .select(
        'id, first_name, last_name, display_name, phone, avatar_url, preferred_locale, preferred_timezone, default_organization_id',
      )
      .single();

    if (error) {
      throw new ValidationError(error.message);
    }

    if (authContext.activeOrganizationId) {
      await this.auditService.logAction(supabase, {
        organizationId: authContext.activeOrganizationId,
        actorUserId: authContext.user.id,
        action: 'user_profile.updated',
        entityType: 'user_profile',
        entityId: authContext.user.id,
        metadata: { fields: Object.keys(updates) },
      });
    }

    return {
      id: data.id,
      firstName: data.first_name,
      lastName: data.last_name,
      displayName: data.display_name,
      phone: data.phone,
      avatarUrl: data.avatar_url,
      preferredLocale: data.preferred_locale,
      preferredTimezone: data.preferred_timezone,
      defaultOrganizationId: data.default_organization_id,
    };
  }

  async listRoles(
    supabase: TypedSupabaseClient,
    organizationId: string,
  ): Promise<RoleSummaryDto[]> {
    const { data, error } = await supabase
      .from('roles')
      .select('id, code, name, description, hierarchy_level, is_system, organization_id')
      .or(`organization_id.is.null,organization_id.eq.${organizationId}`)
      .not('code', 'in', '("platform_owner","saas_admin")')
      .order('hierarchy_level', { ascending: false });

    if (error) {
      throw new AppError(error.message, 'ROLE_QUERY_ERROR', 500);
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      description: row.description,
      hierarchyLevel: row.hierarchy_level,
      isSystem: row.is_system,
    }));
  }

  async listMemberships(
    supabase: TypedSupabaseClient,
    organizationId: string,
  ): Promise<OrganizationMemberDto[]> {
    const [membersRes, profilesRes, branchesRes] = await Promise.all([
      supabase
        .from('user_organization_memberships')
        .select(
          'id, organization_id, user_id, role_id, employee_id, branch_scope_mode, status, is_active, joined_at, roles!inner(id, code, name, hierarchy_level), users!inner(id, email)',
        )
        .eq('organization_id', organizationId)
        .order('created_at', { ascending: true }),
      supabase
        .from('user_profiles')
        .select('id, first_name, last_name, display_name'),
      supabase
        .from('user_branch_assignments')
        .select('membership_id, branch_id')
        .eq('organization_id', organizationId),
    ]);

    if (membersRes.error) {
      throw new AppError(membersRes.error.message, 'MEMBERSHIP_QUERY_ERROR', 500);
    }
    if (profilesRes.error) {
      throw new AppError(profilesRes.error.message, 'PROFILE_QUERY_ERROR', 500);
    }
    if (branchesRes.error) {
      throw new AppError(branchesRes.error.message, 'BRANCH_ASSIGNMENT_QUERY_ERROR', 500);
    }

    const profileMap = new Map(
      (profilesRes.data ?? []).map((p) => [p.id, p]),
    );
    const branchMap = new Map<string, string[]>();
    for (const assignment of branchesRes.data ?? []) {
      const existing = branchMap.get(assignment.membership_id) ?? [];
      existing.push(assignment.branch_id);
      branchMap.set(assignment.membership_id, existing);
    }

    const rows = (membersRes.data ?? []) as unknown as MemberQueryRow[];
    return rows.map((row) => {
      const profile = profileMap.get(row.user_id);
      return {
        id: row.id,
        organizationId: row.organization_id,
        userId: row.user_id,
        email: row.users?.email ?? '',
        firstName: profile?.first_name ?? '',
        lastName: profile?.last_name ?? '',
        displayName: profile?.display_name ?? null,
        roleId: row.role_id,
        roleCode: row.roles?.code ?? '',
        roleName: row.roles?.name ?? '',
        hierarchyLevel: row.roles?.hierarchy_level ?? 0,
        branchScopeMode: row.branch_scope_mode === 'assigned' ? 'assigned' : 'all',
        branchIds: branchMap.get(row.id) ?? [],
        employeeId: row.employee_id,
        status: row.status,
        isActive: row.is_active,
        joinedAt: row.joined_at,
      };
    });
  }

  private async validateOrgBranches(
    supabase: TypedSupabaseClient,
    organizationId: string,
    branchIds: string[],
  ): Promise<void> {
    if (branchIds.length === 0) {
      return;
    }

    const uniqueIds = Array.from(new Set(branchIds));
    const { data, error } = await supabase
      .from('branches')
      .select('id')
      .eq('organization_id', organizationId)
      .in('id', uniqueIds);

    if (error) {
      throw new AppError(error.message, 'BRANCH_VALIDATION_ERROR', 500);
    }

    if ((data?.length ?? 0) !== uniqueIds.length) {
      throw new OrganizationIsolationError();
    }
  }

  async updateMembership(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    membershipId: string,
    input: UpdateMembershipInput,
  ): Promise<OrganizationMemberDto> {
    if (!uuidSchema.safeParse(membershipId).success) {
      throw new ValidationError('Invalid membership ID');
    }

    const organizationId = authContext.activeOrganizationId as string;
    const callerLevel = authContext.activeMembership?.hierarchyLevel ?? 0;

    const { data: existing, error: fetchErr } = await supabase
      .from('user_organization_memberships')
      .select('id, organization_id, user_id, role_id, branch_scope_mode, status, is_active, roles!inner(code, hierarchy_level)')
      .eq('id', membershipId)
      .eq('organization_id', organizationId)
      .maybeSingle();

    if (fetchErr) {
      throw new AppError(fetchErr.message, 'MEMBERSHIP_QUERY_ERROR', 500);
    }
    if (!existing) {
      throw new NotFoundError('Organization membership', membershipId);
    }

    const existingTyped = existing as unknown as {
      id: string;
      organization_id: string;
      user_id: string;
      role_id: string;
      branch_scope_mode: string;
      status: string;
      is_active: boolean;
      roles: { code: string; hierarchy_level: number } | null;
    };

    if ((existingTyped.roles?.hierarchy_level ?? 0) > callerLevel) {
      throw new ForbiddenError('Cannot modify a member with higher privilege than yourself');
    }

    const updates: TablesUpdate<'user_organization_memberships'> = {};
    if (input.roleCode !== undefined) {
      const { data: role, error: roleErr } = await supabase
        .from('roles')
        .select('id, code, hierarchy_level')
        .eq('code', input.roleCode)
        .or(`organization_id.is.null,organization_id.eq.${organizationId}`)
        .maybeSingle();

      if (roleErr) {
        throw new AppError(roleErr.message, 'ROLE_QUERY_ERROR', 500);
      }
      if (!role || role.code === 'platform_owner' || role.code === 'saas_admin') {
        throw new ForbiddenError('Requested role cannot be assigned within an organization');
      }
      if (role.hierarchy_level > callerLevel) {
        throw new ForbiddenError('Cannot assign a role higher than your own role');
      }
      updates.role_id = role.id;
    }

    if (input.branchScopeMode !== undefined) {
      updates.branch_scope_mode = input.branchScopeMode;
    }
    if (input.status !== undefined) {
      updates.status = input.status;
    }
    if (input.isActive !== undefined) {
      updates.is_active = input.isActive;
    }

    if (
      existing.user_id === authContext.user.id &&
      (input.status === 'suspended' || input.status === 'revoked' || input.isActive === false)
    ) {
      throw new ValidationError('You cannot suspend or revoke your own active membership');
    }

    if (Object.keys(updates).length > 0) {
      const { error: updateErr } = await supabase
        .from('user_organization_memberships')
        .update(updates)
        .eq('id', membershipId)
        .eq('organization_id', organizationId);

      if (updateErr) {
        throw new ValidationError(updateErr.message);
      }
    }

    if (input.branchIds !== undefined) {
      await this.validateOrgBranches(supabase, organizationId, input.branchIds);

      const { error: delErr } = await supabase
        .from('user_branch_assignments')
        .delete()
        .eq('membership_id', membershipId)
        .eq('organization_id', organizationId);

      if (delErr) {
        throw new AppError(delErr.message, 'BRANCH_ASSIGNMENT_ERROR', 500);
      }

      const effectiveScope = input.branchScopeMode ?? existing.branch_scope_mode;
      if (effectiveScope === 'assigned' && input.branchIds.length > 0) {
        const rows = Array.from(new Set(input.branchIds)).map((branchId) => ({
          organization_id: organizationId,
          membership_id: membershipId,
          user_id: existing.user_id,
          branch_id: branchId,
        }));
        const { error: insErr } = await supabase.from('user_branch_assignments').insert(rows);
        if (insErr) {
          throw new ValidationError(insErr.message);
        }
      }
    }

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'membership.updated',
      entityType: 'user_organization_membership',
      entityId: membershipId,
      metadata: {
        roleCode: input.roleCode ?? null,
        branchScopeMode: input.branchScopeMode ?? null,
        status: input.status ?? null,
      },
    });

    const refreshed = await this.listMemberships(supabase, organizationId);
    const updated = refreshed.find((m) => m.id === membershipId);
    if (!updated) {
      throw new NotFoundError('Organization membership', membershipId);
    }
    return updated;
  }

  async listInvitations(
    supabase: TypedSupabaseClient,
    organizationId: string,
  ): Promise<OrganizationInvitation[]> {
    const { data, error } = await supabase
      .from('organization_invitations')
      .select(
        'id, organization_id, email, role_id, branch_ids, status, expires_at, accepted_at, created_at, roles(code, name)',
      )
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new AppError(error.message, 'INVITATION_QUERY_ERROR', 500);
    }

    return (data ?? []).map((row) => {
      const typed = row as unknown as {
        id: string;
        organization_id: string;
        email: string;
        role_id: string;
        branch_ids: string[];
        status: string;
        expires_at: string;
        accepted_at: string | null;
        created_at: string;
        roles: { code: string; name: string } | null;
      };
      return {
        id: typed.id,
        organizationId: typed.organization_id,
        email: typed.email,
        roleId: typed.role_id,
        roleCode: typed.roles?.code,
        roleName: typed.roles?.name,
        branchIds: typed.branch_ids ?? [],
        status: typed.status as OrganizationInvitation['status'],
        expiresAt: new Date(typed.expires_at),
        acceptedAt: typed.accepted_at ? new Date(typed.accepted_at) : null,
        createdAt: new Date(typed.created_at),
      };
    });
  }

  async createInvitation(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateInvitationInput,
  ): Promise<{ invitation: OrganizationInvitation; inviteToken: string }> {
    const organizationId = authContext.activeOrganizationId as string;
    const callerLevel = authContext.activeMembership?.hierarchyLevel ?? 0;

    const { data: role, error: roleErr } = await supabase
      .from('roles')
      .select('id, code, name, hierarchy_level')
      .eq('code', input.roleCode)
      .or(`organization_id.is.null,organization_id.eq.${organizationId}`)
      .maybeSingle();

    if (roleErr) {
      throw new AppError(roleErr.message, 'ROLE_QUERY_ERROR', 500);
    }
    if (!role || role.code === 'platform_owner' || role.code === 'saas_admin') {
      throw new ForbiddenError('Cannot invite users with a platform-level role');
    }
    if (role.hierarchy_level > callerLevel) {
      throw new ForbiddenError('Cannot invite users with a higher role than your own');
    }

    await this.validateOrgBranches(supabase, organizationId, input.branchIds);

    const normalizedEmail = input.email.trim().toLowerCase();
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken, 'utf8').digest('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const { data, error } = await supabase
      .from('organization_invitations')
      .insert({
        organization_id: organizationId,
        email: normalizedEmail,
        role_id: role.id,
        branch_ids: Array.from(new Set(input.branchIds)),
        token_hash: tokenHash,
        status: 'pending',
        invited_by: authContext.user.id,
        expires_at: expiresAt,
      })
      .select(
        'id, organization_id, email, role_id, branch_ids, status, expires_at, accepted_at, created_at',
      )
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new DuplicateError('Pending invitation', 'email');
      }
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'invitation.created',
      entityType: 'organization_invitation',
      entityId: data.id,
      metadata: { email: normalizedEmail, roleCode: role.code },
    });

    return {
      invitation: {
        id: data.id,
        organizationId: data.organization_id,
        email: data.email,
        roleId: data.role_id,
        roleCode: role.code,
        roleName: role.name,
        branchIds: data.branch_ids ?? [],
        status: data.status as OrganizationInvitation['status'],
        expiresAt: new Date(data.expires_at),
        acceptedAt: data.accepted_at ? new Date(data.accepted_at) : null,
        createdAt: new Date(data.created_at),
      },
      inviteToken: rawToken,
    };
  }

  async acceptInvitation(
    supabase: TypedSupabaseClient,
    input: AcceptInvitationInput,
  ): Promise<{ organizationId: string; membershipId: string }> {
    const { data, error } = await supabase.rpc('accept_organization_invitation', {
      p_token: input.token,
    });

    if (error) {
      const msg = error.message;
      if (msg.toLowerCase().includes('does not match')) {
        throw new ForbiddenError(msg);
      }
      throw new ValidationError(msg);
    }

    const payload = (data ?? {}) as Record<string, unknown>;
    return {
      organizationId: String(payload.organization_id),
      membershipId: String(payload.membership_id),
    };
  }
}
