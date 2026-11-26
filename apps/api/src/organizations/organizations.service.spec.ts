import { OrganizationIsolationError, type AuthContext } from '@timeos/shared';
import type { AuditService } from '../audit/audit.service';
import { OrganizationsService } from './organizations.service';

describe('OrganizationsService', () => {
  const auditService = { logAction: jest.fn() } as unknown as AuditService;

  it('rejects switching to an organization without active membership', async () => {
    const orgA = '11111111-1111-4111-8111-111111111111';
    const orgB = '22222222-2222-4222-8222-222222222222';
    const service = new OrganizationsService(auditService);

    const authContext: AuthContext = {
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
        defaultOrganizationId: orgA,
      },
      memberships: [
        {
          id: 'm-1',
          organizationId: orgA,
          organizationName: 'Acme',
          organizationSlug: 'acme',
          roleCode: 'company_admin',
          roleName: 'Company Administrator',
          hierarchyLevel: 70,
          branchScopeMode: 'all',
          branchIds: [],
          employeeId: null,
          status: 'active',
          isActive: true,
          permissions: ['organizations.read'],
        },
      ],
      activeOrganizationId: orgA,
      activeMembership: null,
      permissions: [],
    };

    await expect(
      service.switchOrganization({} as never, authContext, orgB),
    ).rejects.toBeInstanceOf(OrganizationIsolationError);
  });
});
