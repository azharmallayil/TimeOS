import type { ConfigService } from '@nestjs/config';
import { BiometricTemplateBlockedError } from '@timeos/device-adapters';
import { ForbiddenError, OrganizationIsolationError, type AuthContext } from '@timeos/shared';
import type { AuditService } from '../audit/audit.service';
import { DevicesService } from './devices.service';

function makeAuthCtx(branchScopeMode: 'all' | 'assigned', branchIds: string[]): AuthContext {
  const orgId = '11111111-1111-4111-8111-111111111111';
  return {
    user: { id: 'u-1', email: 'admin@acme.com', isActive: true, isPlatformAdmin: false },
    profile: {
      id: 'u-1',
      firstName: 'Ada',
      lastName: 'Lovelace',
      displayName: null,
      phone: null,
      avatarUrl: null,
      preferredLocale: 'en',
      preferredTimezone: 'UTC',
      defaultOrganizationId: orgId,
    },
    memberships: [],
    activeOrganizationId: orgId,
    activeMembership: {
      id: 'm-1',
      organizationId: orgId,
      organizationName: 'Acme',
      organizationSlug: 'acme',
      roleCode: 'branch_admin',
      roleName: 'Branch Administrator',
      hierarchyLevel: 60,
      branchScopeMode,
      branchIds,
      employeeId: null,
      status: 'active',
      isActive: true,
      permissions: ['devices.read', 'devices.manage', 'attendance.read'],
    },
    permissions: ['devices.read', 'devices.manage', 'attendance.read'],
  };
}

describe('DevicesService', () => {
  const auditService = { logAction: jest.fn() } as unknown as AuditService;
  const configService = { get: jest.fn().mockReturnValue('test-enc-key') } as unknown as ConfigService;

  it('prevents branch-scoped admins from registering devices outside assigned branches', async () => {
    const allowedBranch = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const otherBranch = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const service = new DevicesService(auditService, configService);

    await expect(
      service.registerDevice({} as never, makeAuthCtx('assigned', [allowedBranch]), {
        serialNumber: 'ZK-001',
        name: 'Gate Terminal',
        type: 'multi_biometric',
        protocol: 'adms_push',
        model: 'SpeedFace-V5L',
        branchId: otherBranch,
        timezone: 'UTC',
        heartbeatIntervalSeconds: 60,
        offlineThresholdSeconds: 300,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('blocks biometric template commands when queueing device commands', async () => {
    const deviceId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const mockSupabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: deviceId,
                  organization_id: '11111111-1111-4111-8111-111111111111',
                  branch_id: null,
                  location_id: null,
                  device_model_id: null,
                  device_serial_number: 'ZK-001',
                  device_name: 'Gate',
                  model: 'SpeedFace-V5L',
                  device_type: 'multi_biometric',
                  firmware_version: null,
                  protocol: 'adms_push',
                  connection_type: 'https_push',
                  last_seen_at: null,
                  last_sync_at: null,
                  last_heartbeat_at: null,
                  last_ip_address: null,
                  connection_status: 'pending_registration',
                  capabilities: {},
                  timezone: 'UTC',
                  active_status: 'active',
                  is_active: true,
                  created_at: new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                },
                error: null,
              }),
              order: () => ({ data: [], error: null }),
            }),
          }),
        }),
      }),
    } as never;

    const service = new DevicesService(auditService, configService);
    await expect(
      service.queueCommand(mockSupabase, makeAuthCtx('all', []), deviceId, {
        commandType: 'UPDATE_USERINFO',
        commandPayload: 'BIODATA Pin=1\tTmp=ABC',
      }),
    ).rejects.toBeInstanceOf(BiometricTemplateBlockedError);
  });

  it('rejects syncing employees belonging to a foreign organization', async () => {
    const deviceId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const foreignEmpId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const mockSupabase = {
      from: (table: string) => {
        if (table === 'devices') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: deviceId,
                      organization_id: '11111111-1111-4111-8111-111111111111',
                      branch_id: null,
                      location_id: null,
                      device_model_id: null,
                      device_serial_number: 'ZK-001',
                      device_name: 'Gate',
                      model: 'SpeedFace-V5L',
                      device_type: 'multi_biometric',
                      firmware_version: null,
                      protocol: 'adms_push',
                      connection_type: 'https_push',
                      last_seen_at: null,
                      last_sync_at: null,
                      last_heartbeat_at: null,
                      last_ip_address: null,
                      connection_status: 'online',
                      capabilities: {},
                      timezone: 'UTC',
                      active_status: 'active',
                      is_active: true,
                      created_at: new Date().toISOString(),
                      updated_at: new Date().toISOString(),
                    },
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'device_credentials') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({ data: [], error: null }),
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              in: async () => ({ data: [], error: null }),
            }),
          }),
        };
      },
    } as never;

    const service = new DevicesService(auditService, configService);
    await expect(
      service.syncEmployeesToDevice(mockSupabase, makeAuthCtx('all', []), deviceId, {
        employeeIds: [foreignEmpId],
      }),
    ).rejects.toBeInstanceOf(OrganizationIsolationError);
  });
});
