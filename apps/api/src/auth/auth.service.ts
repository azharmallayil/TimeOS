import { Injectable } from '@nestjs/common';
import type { TypedSupabaseClient } from '@timeos/database';
import {
  ForbiddenError,
  OrganizationIsolationError,
  UnauthorizedError,
  ValidationError,
  type AuthContext,
  type BranchScopeMode,
  type MembershipStatus,
  type OrganizationMembership,
  type UserProfile,
} from '@timeos/shared';
import { uuidSchema } from '@timeos/validation';

interface MembershipQueryRow {
  id: string;
  organization_id: string;
  role_id: string;
  employee_id: string | null;
  branch_scope_mode: string;
  status: string;
  is_active: boolean;
  organizations: {
    id: string;
    name: string;
    slug: string;
    is_active: boolean;
    status: string;
  } | null;
  roles: {
    id: string;
    code: string;
    name: string;
    hierarchy_level: number;
    role_permissions: Array<{
      permissions: {
        code: string;
      } | null;
    }>;
  } | null;
}

@Injectable()
export class AuthService {
  /**
   * Resolves server-verified user identity, profile, active organization memberships,
   * permissions, and requested active organization strictly from trusted database tables.
   */
  async loadAuthContext(
    supabase: TypedSupabaseClient,
    authUser: { id: string; email: string },
    requestedOrgId?: string,
  ): Promise<AuthContext> {
    if (requestedOrgId !== undefined) {
      const parsed = uuidSchema.safeParse(requestedOrgId);
      if (!parsed.success) {
        throw new ValidationError('Invalid x-organization-id header format');
      }
    }

    const [userRes, profileRes, membershipsRes, branchAssignmentsRes] = await Promise.all([
      supabase
        .from('users')
        .select('id, email, is_active, is_platform_admin')
        .eq('id', authUser.id)
        .maybeSingle(),
      supabase
        .from('user_profiles')
        .select(
          'id, first_name, last_name, display_name, phone, avatar_url, preferred_locale, preferred_timezone, default_organization_id',
        )
        .eq('id', authUser.id)
        .maybeSingle(),
      supabase
        .from('user_organization_memberships')
        .select(
          'id, organization_id, role_id, employee_id, branch_scope_mode, status, is_active, organizations!inner(id, name, slug, is_active, status), roles!inner(id, code, name, hierarchy_level, role_permissions(permissions(code)))',
        )
        .eq('user_id', authUser.id)
        .eq('status', 'active')
        .eq('is_active', true),
      supabase
        .from('user_branch_assignments')
        .select('membership_id, branch_id')
        .eq('user_id', authUser.id),
    ]);

    if (userRes.error) {
      throw new UnauthorizedError(`Failed to load user record: ${userRes.error.message}`);
    }
    if (profileRes.error) {
      throw new UnauthorizedError(`Failed to load user profile: ${profileRes.error.message}`);
    }
    if (membershipsRes.error) {
      throw new UnauthorizedError(
        `Failed to load organization memberships: ${membershipsRes.error.message}`,
      );
    }
    if (branchAssignmentsRes.error) {
      throw new UnauthorizedError(
        `Failed to load branch assignments: ${branchAssignmentsRes.error.message}`,
      );
    }

    const userRow = userRes.data;
    if (userRow && !userRow.is_active) {
      throw new ForbiddenError('User account is suspended');
    }

    const branchMap = new Map<string, string[]>();
    for (const assignment of branchAssignmentsRes.data ?? []) {
      const existing = branchMap.get(assignment.membership_id) ?? [];
      existing.push(assignment.branch_id);
      branchMap.set(assignment.membership_id, existing);
    }

    const rawMemberships = (membershipsRes.data ?? []) as unknown as MembershipQueryRow[];
    const memberships: OrganizationMembership[] = [];

    for (const row of rawMemberships) {
      if (!row.organizations || !row.roles) {
        continue;
      }
      if (
        !row.organizations.is_active ||
        (row.organizations.status !== 'active' && row.organizations.status !== 'pending_approval')
      ) {
        continue;
      }

      const permSet = new Set<string>();
      for (const rp of row.roles.role_permissions ?? []) {
        if (rp.permissions?.code) {
          permSet.add(rp.permissions.code);
        }
      }

      memberships.push({
        id: row.id,
        organizationId: row.organization_id,
        organizationName: row.organizations.name,
        organizationSlug: row.organizations.slug,
        roleCode: row.roles.code,
        roleName: row.roles.name,
        hierarchyLevel: row.roles.hierarchy_level,
        branchScopeMode: (row.branch_scope_mode === 'assigned'
          ? 'assigned'
          : 'all') as BranchScopeMode,
        branchIds: branchMap.get(row.id) ?? [],
        employeeId: row.employee_id,
        status: row.status as MembershipStatus,
        isActive: row.is_active,
        permissions: Array.from(permSet).sort(),
      });
    }

    memberships.sort((a, b) => a.organizationName.localeCompare(b.organizationName));

    const profileRow = profileRes.data;
    const profile: UserProfile = {
      id: authUser.id,
      firstName: profileRow?.first_name ?? '',
      lastName: profileRow?.last_name ?? '',
      displayName: profileRow?.display_name ?? null,
      phone: profileRow?.phone ?? null,
      avatarUrl: profileRow?.avatar_url ?? null,
      preferredLocale: profileRow?.preferred_locale ?? 'en',
      preferredTimezone: profileRow?.preferred_timezone ?? null,
      defaultOrganizationId: profileRow?.default_organization_id ?? null,
    };

    let activeMembership: OrganizationMembership | null = null;
    if (requestedOrgId) {
      activeMembership =
        memberships.find((m) => m.organizationId === requestedOrgId) ?? null;
      if (!activeMembership) {
        throw new OrganizationIsolationError();
      }
    } else if (profile.defaultOrganizationId) {
      activeMembership =
        memberships.find((m) => m.organizationId === profile.defaultOrganizationId) ??
        memberships[0] ??
        null;
    } else {
      activeMembership = memberships[0] ?? null;
    }

    return {
      user: {
        id: authUser.id,
        email: userRow?.email ?? authUser.email,
        isActive: userRow?.is_active ?? true,
        isPlatformAdmin: userRow?.is_platform_admin ?? false,
      },
      profile,
      memberships,
      activeOrganizationId: activeMembership?.organizationId ?? null,
      activeMembership,
      permissions: activeMembership?.permissions ?? [],
    };
  }
}
