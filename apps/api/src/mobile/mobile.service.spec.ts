import type { TypedSupabaseClient } from '@timeos/database';
import {
  ForbiddenError,
  GPS_IDENTITY_DISCLAIMER,
  ValidationError,
  type AuthContext,
} from '@timeos/shared';
import type { AuditService } from '../audit/audit.service';
import type { SupabaseService } from '../supabase/supabase.service';
import { MobileService } from './mobile.service';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const EMP_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const OTHER_EMP_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const LOC_HQ_ID = 'aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DEV_REVOKED_ID = 'dddd1111-dddd-4ddd-8ddd-dddddddddddd';

function makeAuth(role: 'employee' | 'admin'): AuthContext {
  return {
    user: { id: '10000000-0000-4000-8000-000000000003', email: `${role}@acme.test` },
    profile: {
      id: '10000000-0000-4000-8000-000000000003',
      firstName: 'Nadia',
      lastName: 'Ali',
      displayName: null,
      phone: null,
      avatarUrl: null,
      preferredLocale: 'en',
      preferredTimezone: 'Asia/Riyadh',
      defaultOrganizationId: ORG_ID,
    },
    activeOrganizationId: ORG_ID,
    activeMembership: {
      id: 'mem-1',
      organizationId: ORG_ID,
      organizationName: 'Acme Corp',
      organizationSlug: 'acme-corp',
      roleId: 'role-1',
      roleCode: role === 'admin' ? 'company_admin' : 'employee',
      roleName: role === 'admin' ? 'Company Administrator' : 'Employee',
      hierarchyLevel: role === 'admin' ? 70 : 10,
      branchScopeMode: 'all',
      branchIds: [],
      employeeId: EMP_ID,
    },
    memberships: [],
    permissions:
      role === 'admin'
        ? ['attendance.read', 'attendance.approve', 'employees.manage', 'organizations.manage']
        : ['organizations.read', 'attendance.read'],
    isPlatformAdmin: false,
  };
}

function makeStatefulSupabaseStub() {
  const mobileEvents: Array<Record<string, unknown>> = [];

  const from = (table: string) => {
    const filters: Record<string, unknown> = {};
    let mode: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
    let payload: Record<string, unknown> = {};

    const exec = () => {
      if (table === 'mobile_privacy_settings') {
        return {
          data: {
            id: 'priv-1',
            organization_id: ORG_ID,
            location_retention_days: 90,
            photo_retention_days: 30,
            max_acceptable_gps_accuracy_meters: 100,
            allow_manual_site_selection: true,
            require_photo_verification: false,
            mask_coordinates_for_non_managers: true,
            continuous_tracking_prohibited: true,
            updated_at: '2026-11-25T10:00:00Z',
          },
          error: null,
        };
      }
      if (table === 'organization_settings') {
        return { data: { timezone: 'Asia/Riyadh' }, error: null };
      }
      if (table === 'employees') {
        return {
          data: {
            id: EMP_ID,
            branch_id: 'bbbb1111-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            timezone: 'Asia/Riyadh',
            first_name: 'Nadia',
            last_name: 'Ali',
            employee_code: 'EMP-101',
          },
          error: null,
        };
      }
      if (table === 'mobile_devices') {
        if (filters.id === DEV_REVOKED_ID) {
          return { data: { id: DEV_REVOKED_ID, is_revoked: true }, error: null };
        }
        return { data: null, error: null };
      }
      if (table === 'employee_authorized_locations') {
        return {
          data: [
            {
              location_id: LOC_HQ_ID,
              effective_from: null,
              effective_to: null,
              locations: {
                id: LOC_HQ_ID,
                organization_id: ORG_ID,
                branch_id: 'bbbb1111-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
                name: 'HQ Riyadh Tower',
                code: 'HQ-1',
                address: null,
                latitude: 24.7136,
                longitude: 46.6753,
                geofence_radius_meters: 150,
                is_project_site: false,
                project_code: null,
                require_photo_verification: false,
                max_accuracy_meters: 100,
                allow_outside_geofence: true,
                is_active: true,
                created_at: '2026-11-25T00:00:00Z',
                updated_at: '2026-11-25T00:00:00Z',
              },
            },
          ],
          error: null,
        };
      }
      if (table === 'mobile_attendance_events') {
        if (mode === 'insert') {
          const row = {
            id: `mob-${mobileEvents.length + 1}`,
            ...payload,
            created_at: new Date().toISOString(),
            employees: { employee_code: 'EMP-101', first_name: 'Nadia', last_name: 'Ali' },
            locations: payload.location_id ? { name: 'HQ Riyadh Tower' } : null,
          };
          mobileEvents.push(row);
          return { data: row, error: null };
        }
        if (mode === 'update') {
          for (const row of mobileEvents) {
            Object.assign(row, payload);
          }
          return { data: mobileEvents.map((r) => ({ id: r.id })), error: null };
        }
        if (filters.client_event_id) {
          const found =
            mobileEvents.find((e) => e.client_event_id === filters.client_event_id) ?? null;
          return { data: found, error: null };
        }
        return { data: [...mobileEvents], error: null };
      }
      if (table === 'mobile_notifications') {
        return { data: mode === 'insert' ? [{ id: 'notif-1' }] : [], error: null };
      }
      return { data: [], error: null };
    };

    const builder = {
      select: () => builder,
      insert: (data: Record<string, unknown>) => {
        mode = 'insert';
        payload = data;
        return builder;
      },
      upsert: (data: Record<string, unknown>) => {
        mode = 'upsert';
        payload = data;
        return builder;
      },
      update: (data: Record<string, unknown>) => {
        mode = 'update';
        payload = data;
        return builder;
      },
      delete: () => {
        mode = 'delete';
        return builder;
      },
      eq: (col: string, val: unknown) => {
        filters[col] = val;
        return builder;
      },
      lt: () => builder,
      gte: () => builder,
      lte: () => builder,
      in: () => builder,
      is: () => builder,
      not: () => builder,
      order: () => builder,
      limit: () => builder,
      maybeSingle: async () => exec(),
      single: async () => exec(),
      then: (resolve: (v: unknown) => void) => resolve(exec()),
    };
    return builder;
  };

  return { from } as unknown as TypedSupabaseClient;
}

describe('MobileService Domain Logic, Offline Dedup & Privacy Controls', () => {
  const auditStub = { logAction: jest.fn(async () => undefined) } as unknown as AuditService;
  const supabaseStub = {
    hasAdminClient: () => false,
  } as unknown as SupabaseService;

  it('verifies geofenced clock-in, prevents offline duplicate clientEventId replays, and masks coordinates for non-managers', async () => {
    const client = makeStatefulSupabaseStub();
    const service = new MobileService(auditStub, supabaseStub);
    const empAuth = makeAuth('employee');
    const adminAuth = makeAuth('admin');

    const clientEventId = '11112222-3333-4444-8555-666677778888';
    const originalOccurredAt = '2026-11-25T05:30:00.000Z';
    const syncedAt = '2026-11-25T06:05:00.000Z';

    const firstSync = await service.syncMobilePunchesBatch(client, empAuth, {
      events: [
        {
          clientEventId,
          punchType: 'clock_in',
          occurredAtUtc: originalOccurredAt,
          syncedAtUtc: syncedAt,
          isOfflineQueued: true,
          latitude: 24.7138,
          longitude: 46.6754,
          gpsAccuracyMeters: 16,
        },
      ],
    });

    expect(firstSync.accepted).toBe(1);
    expect(firstSync.duplicatesIgnored).toBe(0);
    expect(firstSync.results[0]?.event?.locationVerificationStatus).toBe('verified');
    expect(firstSync.results[0]?.event?.identityDisclaimer).toBe(GPS_IDENTITY_DISCLAIMER);
    expect(firstSync.results[0]?.event?.coordinatesMasked).toBe(true);
    expect(firstSync.results[0]?.event?.latitude).toBeNull();
    expect(firstSync.results[0]?.event?.occurredAtUtc.toISOString()).toBe(originalOccurredAt);
    expect(firstSync.results[0]?.event?.syncedAtUtc?.toISOString()).toBe(syncedAt);

    // Replay attempt with altered earlier timestamp must be ignored while preserving original timestamp & masking
    const replayBatch = await service.syncMobilePunchesBatch(client, empAuth, {
      events: [
        {
          clientEventId,
          punchType: 'clock_in',
          occurredAtUtc: '2026-11-25T05:00:00.000Z',
          syncedAtUtc: '2026-11-25T06:10:00.000Z',
          isOfflineQueued: true,
          latitude: 24.7138,
          longitude: 46.6754,
          gpsAccuracyMeters: 16,
        },
      ],
    });

    expect(replayBatch.accepted).toBe(0);
    expect(replayBatch.duplicatesIgnored).toBe(1);
    expect(replayBatch.results[0]?.status).toBe('duplicate_ignored');
    expect(replayBatch.results[0]?.event?.occurredAtUtc.toISOString()).toBe(originalOccurredAt);
    expect(replayBatch.results[0]?.event?.coordinatesMasked).toBe(true);
    expect(replayBatch.results[0]?.event?.latitude).toBeNull();

    // Verify inaccurate-location, outside-geofence, and unverified classifications end-to-end
    const inaccurate = await service.submitMobilePunch(client, empAuth, {
      clientEventId: '22223333-4444-4555-8666-777788889999',
      punchType: 'clock_in',
      occurredAtUtc: '2026-11-25T06:00:00.000Z',
      isOfflineQueued: false,
      latitude: 24.7138,
      longitude: 46.6754,
      gpsAccuracyMeters: 350,
    });
    expect(inaccurate.event?.locationVerificationStatus).toBe('inaccurate-location');

    const outside = await service.submitMobilePunch(client, empAuth, {
      clientEventId: '33334444-5555-4666-8777-888899990000',
      punchType: 'clock_out',
      occurredAtUtc: '2026-11-25T07:00:00.000Z',
      isOfflineQueued: false,
      latitude: 24.75,
      longitude: 46.72,
      gpsAccuracyMeters: 14,
    });
    expect(outside.event?.locationVerificationStatus).toBe('outside-geofence');

    const unverified = await service.submitMobilePunch(client, empAuth, {
      clientEventId: '44445555-6666-4777-8888-999900001111',
      punchType: 'clock_out',
      occurredAtUtc: '2026-11-25T08:00:00.000Z',
      isOfflineQueued: false,
      latitude: null,
      longitude: null,
      gpsAccuracyMeters: null,
    });
    expect(unverified.event?.locationVerificationStatus).toBe('unverified');

    // Non-manager query hides raw coordinates while preserving status; Admin sees full coordinates
    const empHistory = await service.listMobilePunches(client, empAuth, { page: 1, limit: 20 });
    expect(empHistory.coordinatesMaskedForRole).toBe(true);
    expect(empHistory.items[0]?.latitude).toBeNull();

    const adminHistory = await service.listMobilePunches(client, adminAuth, { page: 1, limit: 20 });
    expect(adminHistory.coordinatesMaskedForRole).toBe(false);
    expect(adminHistory.items[0]?.latitude).toBeCloseTo(24.7138, 4);
  });

  it('rejects future timestamps, revoked mobile devices, and cross-employee access', async () => {
    const client = makeStatefulSupabaseStub();
    const service = new MobileService(auditStub, supabaseStub);
    const empAuth = makeAuth('employee');

    await expect(
      service.submitMobilePunch(client, empAuth, {
        clientEventId: 'aaaaaaaa-1111-4111-8111-111111111111',
        employeeId: OTHER_EMP_ID,
        punchType: 'clock_in',
        occurredAtUtc: new Date().toISOString(),
        isOfflineQueued: false,
      }),
    ).rejects.toThrow(ForbiddenError);

    const futureIso = new Date(Date.now() + 20 * 60_000).toISOString();
    await expect(
      service.submitMobilePunch(client, empAuth, {
        clientEventId: 'bbbbbbbb-1111-4111-8111-111111111111',
        punchType: 'clock_in',
        occurredAtUtc: futureIso,
        isOfflineQueued: false,
      }),
    ).rejects.toThrow(ValidationError);

    await expect(
      service.submitMobilePunch(client, empAuth, {
        clientEventId: 'cccccccc-1111-4111-8111-111111111111',
        mobileDeviceId: DEV_REVOKED_ID,
        punchType: 'clock_in',
        occurredAtUtc: new Date().toISOString(),
        isOfflineQueued: false,
      }),
    ).rejects.toThrow(ForbiddenError);

    await expect(service.purgeExpiredLocationData(client, empAuth, {})).rejects.toThrow(
      ForbiddenError,
    );
  });
});
