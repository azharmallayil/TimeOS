import { OrganizationIsolationError, ValidationError, type AuthContext } from '@timeos/shared';
import type { TypedSupabaseClient } from '@timeos/database';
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

  it('uploads, replaces, and deletes the active organization company logo', async () => {
    const orgA = '11111111-1111-4111-8111-111111111111';
    const service = new OrganizationsService(auditService);
    const removedPaths: string[] = [];
    const orgState: Record<string, unknown> = {
      id: orgA,
      name: 'Acme',
      slug: 'acme',
      logo_bucket: null,
      logo_path: null,
      logo_mime_type: null,
      logo_url: null,
      logo_updated_at: null,
    };

    const fakeClient = {
      from: (table: string) => {
        let mode: 'select' | 'update' = 'select';
        let updatePayload: Record<string, unknown> = {};
        const builder = {
          select: () => builder,
          update: (payload: Record<string, unknown>) => {
            mode = 'update';
            updatePayload = payload;
            return builder;
          },
          eq: () => builder,
          maybeSingle: async () => {
            if (table === 'organizations') {
              if (mode === 'update') {
                Object.assign(orgState, updatePayload);
              }
              return { data: { ...orgState }, error: null };
            }
            return { data: null, error: null };
          },
        };
        return builder;
      },
      storage: {
        from: () => ({
          upload: async () => ({ data: { path: 'ok' }, error: null }),
          remove: async (paths: string[]) => {
            removedPaths.push(...paths);
            return { data: [], error: null };
          },
          getPublicUrl: (path: string) => ({
            data: { publicUrl: `https://cdn.example.test/organization-logos/${path}` },
          }),
        }),
      },
    } as unknown as TypedSupabaseClient;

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
      memberships: [],
      activeOrganizationId: orgA,
      activeMembership: null,
      permissions: ['organizations.manage'],
    };

    await expect(
      service.uploadCurrentLogo(fakeClient, authContext, {
        fileName: 'bad.png',
        mimeType: 'image/png',
        contentBase64: Buffer.from('<svg onload=alert(1)/>').toString('base64'),
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const uploaded = await service.uploadCurrentLogo(fakeClient, authContext, {
      fileName: 'acme-logo.png',
      mimeType: 'image/png',
      contentBase64: pngHeader.toString('base64'),
    });

    expect(uploaded.logoMimeType).toBe('image/png');
    expect(uploaded.logoUrl).toContain('https://cdn.example.test/organization-logos/');

    const firstPath = String(orgState.logo_path);
    await new Promise((r) => setTimeout(r, 5));

    const jpegHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const replaced = await service.uploadCurrentLogo(fakeClient, authContext, {
      fileName: 'acme-new.jpg',
      mimeType: 'image/jpeg',
      contentBase64: jpegHeader.toString('base64'),
    });

    expect(replaced.logoMimeType).toBe('image/jpeg');
    expect(removedPaths).toContain(firstPath);

    const cleared = await service.deleteCurrentLogo(fakeClient, authContext);
    expect(cleared.logoUrl).toBeNull();
    expect(orgState.logo_path).toBeNull();
  });
});
