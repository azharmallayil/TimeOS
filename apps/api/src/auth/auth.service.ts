import { Injectable } from '@nestjs/common';
import type { TypedSupabaseClient } from '@timeos/database';
import {
  ForbiddenError,
  NotFoundError,
  OrganizationIsolationError,
  UnauthorizedError,
  ValidationError,
  type AuthContext,
  type BranchScopeMode,
  type MembershipStatus,
  type OrganizationMembership,
  type PublicOrganizationBrandingDto,
  type UserProfile,
} from '@timeos/shared';
import { uuidSchema } from '@timeos/validation';
import { downloadLogoFromStorageBucket } from '../common/storage/image-storage.helper';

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
    logo_url: string | null;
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
          'id, organization_id, role_id, employee_id, branch_scope_mode, status, is_active, organizations!inner(id, name, slug, logo_url, is_active, status), roles!inner(id, code, name, hierarchy_level, role_permissions(permissions(code)))',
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
        organizationLogoUrl: row.organizations.logo_url ?? null,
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

  /**
   * Resolves public non-sensitive client branding (company name, slug, logo URL) for `/login`.
   */
  async getPublicBrandingBySlug(
    adminClient: TypedSupabaseClient,
    slug: string,
  ): Promise<PublicOrganizationBrandingDto | null> {
    const cleanSlug = slug.trim().toLowerCase();
    const { data, error } = await adminClient
      .from('organizations')
      .select('name, slug, logo_url, status')
      .eq('slug', cleanSlug)
      .neq('status', 'archived')
      .maybeSingle();

    if (error) {
      throw new ValidationError(error.message);
    }
    if (!data) {
      return null;
    }

    return {
      name: data.name,
      slug: data.slug,
      logoUrl: data.logo_url ?? null,
    };
  }

  /**
   * Streams raw logo image bytes by organization slug (used as cross-origin fallback when direct
   * public bucket URLs are unavailable or proxied behind API).
   */
  async downloadPublicLogoBySlug(
    adminClient: TypedSupabaseClient,
    slug: string,
  ): Promise<{ buffer: Buffer; mimeType: string }> {
    const cleanSlug = slug.trim().toLowerCase();
    const { data, error } = await adminClient
      .from('organizations')
      .select('id, logo_bucket, logo_path, logo_mime_type, status')
      .eq('slug', cleanSlug)
      .neq('status', 'archived')
      .maybeSingle();

    if (error) {
      throw new ValidationError(error.message);
    }
    if (!data || !data.logo_bucket || !data.logo_path) {
      throw new NotFoundError('OrganizationLogo', cleanSlug);
    }

    const buffer = await downloadLogoFromStorageBucket(adminClient, {
      bucket: data.logo_bucket,
      path: data.logo_path,
      resourceId: data.id,
    });

    return {
      buffer,
      mimeType: data.logo_mime_type ?? 'image/png',
    };
  }
}
