import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ForbiddenError,
  OrganizationIsolationError,
  UnauthorizedError,
  ValidationError,
  type AuthContext,
} from '@timeos/shared';
import { createOrganizationSchema } from '@timeos/validation';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthService } from './auth.service';
import type { AuthenticatedRequest } from './auth.types';
import { OrganizationGuard } from './guards/organization.guard';
import { PermissionsGuard } from './guards/permissions.guard';
import { SupabaseAuthGuard } from './guards/supabase-auth.guard';
import type { SupabaseService } from '../supabase/supabase.service';

function makeExecutionContext(req: Partial<AuthenticatedRequest>): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => req,
    }),
    getHandler: () => (() => undefined) as never,
    getClass: () => class Dummy {} as never,
  } as unknown as ExecutionContext;
}

describe('API Auth, Tenant Isolation Guards & Pipes', () => {
  it('rejects requests without Bearer token in SupabaseAuthGuard', async () => {
    const supabaseService = {
      verifyAccessToken: jest.fn(),
      createUserClient: jest.fn(),
    } as unknown as SupabaseService;
    const authService = new AuthService();
    const guard = new SupabaseAuthGuard(supabaseService, authService);

    await expect(
      guard.canActivate(makeExecutionContext({ headers: {} })),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('rejects requests without active organization in OrganizationGuard', () => {
    const guard = new OrganizationGuard();
    const noOrgCtx: AuthContext = {
      user: { id: 'u-1', email: 'a@acme.com', isActive: true, isPlatformAdmin: false },
      profile: {
        id: 'u-1',
        firstName: 'Ada',
        lastName: 'Lovelace',
        displayName: null,
        phone: null,
        avatarUrl: null,
        preferredLocale: 'en',
        preferredTimezone: null,
        defaultOrganizationId: null,
      },
      memberships: [],
      activeOrganizationId: null,
      activeMembership: null,
      permissions: [],
    };

    expect(() =>
      guard.canActivate(makeExecutionContext({ authContext: noOrgCtx })),
    ).toThrow(ForbiddenError);
  });

  it('enforces @RequirePermissions in PermissionsGuard', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['employees.manage']),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    const readOnlyCtx: AuthContext = {
      user: { id: 'u-1', email: 'a@acme.com', isActive: true, isPlatformAdmin: false },
      profile: {
        id: 'u-1',
        firstName: 'Ada',
        lastName: 'Lovelace',
        displayName: null,
        phone: null,
        avatarUrl: null,
        preferredLocale: 'en',
        preferredTimezone: null,
        defaultOrganizationId: '11111111-1111-4111-8111-111111111111',
      },
      memberships: [
        {
          id: 'm-1',
          organizationId: '11111111-1111-4111-8111-111111111111',
          organizationName: 'Acme',
          organizationSlug: 'acme',
          roleCode: 'employee',
          roleName: 'Employee',
          hierarchyLevel: 10,
          branchScopeMode: 'all',
          branchIds: [],
          employeeId: null,
          status: 'active',
          isActive: true,
          permissions: ['employees.read'],
        },
      ],
      activeOrganizationId: '11111111-1111-4111-8111-111111111111',
      activeMembership: {
        id: 'm-1',
        organizationId: '11111111-1111-4111-8111-111111111111',
        organizationName: 'Acme',
        organizationSlug: 'acme',
        roleCode: 'employee',
        roleName: 'Employee',
        hierarchyLevel: 10,
        branchScopeMode: 'all',
        branchIds: [],
        employeeId: null,
        status: 'active',
        isActive: true,
        permissions: ['employees.read'],
      },
      permissions: ['employees.read'],
    };

    expect(() =>
      guard.canActivate(makeExecutionContext({ authContext: readOnlyCtx })),
    ).toThrow(ForbiddenError);

    readOnlyCtx.permissions.push('employees.manage');
    expect(guard.canActivate(makeExecutionContext({ authContext: readOnlyCtx }))).toBe(true);
  });

  it('rejects x-organization-id for non-member organization in AuthService', async () => {
    const orgA = '11111111-1111-4111-8111-111111111111';
    const orgB = '22222222-2222-4222-8222-222222222222';

    const makeBuilder = (result: { data: unknown; error: null }) => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        maybeSingle: async () => result,
        then: (resolve: (val: { data: unknown; error: null }) => void) => resolve(result),
      };
      return builder;
    };

    const mockSupabase = {
      from: (table: string) => {
        if (table === 'users') {
          return makeBuilder({
            data: { id: 'u-1', email: 'a@acme.com', is_active: true, is_platform_admin: false },
            error: null,
          });
        }
        if (table === 'user_profiles') {
          return makeBuilder({
            data: {
              id: 'u-1',
              first_name: 'Ada',
              last_name: 'Lovelace',
              display_name: null,
              phone: null,
              avatar_url: null,
              preferred_locale: 'en',
              preferred_timezone: null,
              default_organization_id: orgA,
            },
            error: null,
          });
        }
        if (table === 'user_organization_memberships') {
          return makeBuilder({
            data: [
              {
                id: 'm-1',
                organization_id: orgA,
                role_id: 'r-1',
                employee_id: null,
                branch_scope_mode: 'all',
                status: 'active',
                is_active: true,
                organizations: {
                  id: orgA,
                  name: 'Org A',
                  slug: 'org-a',
                  is_active: true,
                  status: 'active',
                },
                roles: {
                  id: 'r-1',
                  code: 'company_admin',
                  name: 'Company Administrator',
                  hierarchy_level: 70,
                  role_permissions: [{ permissions: { code: 'employees.read' } }],
                },
              },
            ],
            error: null,
          });
        }
        return makeBuilder({ data: [], error: null });
      },
    } as never;

    const authService = new AuthService();
    const okCtx = await authService.loadAuthContext(
      mockSupabase,
      { id: 'u-1', email: 'a@acme.com' },
      orgA,
    );
    expect(okCtx.activeOrganizationId).toBe(orgA);
    expect(okCtx.permissions).toEqual(['employees.read']);

    await expect(
      authService.loadAuthContext(mockSupabase, { id: 'u-1', email: 'a@acme.com' }, orgB),
    ).rejects.toBeInstanceOf(OrganizationIsolationError);
  });

  it('validates payloads cleanly with ZodValidationPipe', () => {
    const pipe = new ZodValidationPipe(createOrganizationSchema);
    const parsed = pipe.transform({ name: 'Acme Corp', slug: 'acme-corp' });
    expect(parsed.slug).toBe('acme-corp');
    expect(() => pipe.transform({ name: 'A', slug: 'INVALID SLUG' })).toThrow(ValidationError);
  });
});
