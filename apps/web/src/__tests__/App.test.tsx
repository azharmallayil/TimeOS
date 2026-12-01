import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { createMemoryHistory } from '@tanstack/react-router';
import { App } from '../App';
import { createTimeOSRouter } from '../router';
import * as supabaseLib from '../lib/supabase';

const orgAId = '11111111-1111-4111-8111-111111111111';
const orgBId = '22222222-2222-4222-8222-222222222222';
const branchAId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const sampleAuthContext = {
  user: {
    id: 'u-1',
    email: 'admin@acme.com',
    isActive: true,
    isPlatformAdmin: false,
  },
  profile: {
    id: 'u-1',
    firstName: 'Ada',
    lastName: 'Lovelace',
    displayName: 'Ada Lovelace',
    phone: null,
    avatarUrl: null,
    preferredLocale: 'en',
    preferredTimezone: 'UTC',
    defaultOrganizationId: orgAId,
  },
  memberships: [
    {
      id: 'm-1',
      organizationId: orgAId,
      organizationName: 'Acme Corp',
      organizationSlug: 'acme-corp',
      roleCode: 'company_admin',
      roleName: 'Company Administrator',
      hierarchyLevel: 70,
      branchScopeMode: 'all',
      branchIds: [],
      employeeId: null,
      status: 'active',
      isActive: true,
      permissions: [
        'organizations.read',
        'organizations.manage',
        'branches.manage',
        'departments.manage',
        'employees.read',
        'employees.manage',
        'memberships.read',
        'memberships.manage',
        'devices.read',
        'devices.manage',
        'attendance.read',
        'attendance.approve',
        'reports.read',
        'audit_logs.read',
      ],
    },
    {
      id: 'm-2',
      organizationId: orgBId,
      organizationName: 'Beta Logistics',
      organizationSlug: 'beta-logistics',
      roleCode: 'hr_manager',
      roleName: 'HR Manager',
      hierarchyLevel: 50,
      branchScopeMode: 'all',
      branchIds: [],
      employeeId: null,
      status: 'active',
      isActive: true,
      permissions: ['organizations.read', 'employees.read'],
    },
  ],
  activeOrganizationId: orgAId,
  activeMembership: {
    id: 'm-1',
    organizationId: orgAId,
    organizationName: 'Acme Corp',
    organizationSlug: 'acme-corp',
    roleCode: 'company_admin',
    roleName: 'Company Administrator',
    hierarchyLevel: 70,
    branchScopeMode: 'all',
    branchIds: [],
    employeeId: null,
    status: 'active',
    isActive: true,
    permissions: [
      'organizations.read',
      'organizations.manage',
      'branches.manage',
      'departments.manage',
      'employees.read',
      'employees.manage',
      'memberships.read',
      'memberships.manage',
      'devices.read',
      'devices.manage',
      'attendance.read',
      'attendance.approve',
      'reports.read',
      'audit_logs.read',
    ],
  },
  permissions: [
    'organizations.read',
    'organizations.manage',
    'branches.manage',
    'departments.manage',
    'employees.read',
    'employees.manage',
    'memberships.read',
    'memberships.manage',
    'devices.read',
    'devices.manage',
    'attendance.read',
    'attendance.approve',
    'reports.read',
    'audit_logs.read',
  ],
};

function installAuthenticatedMocks(options?: {
  isPlatformAdmin?: boolean;
  organizationLogoUrl?: string | null;
}) {
  vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);
  vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue({
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: 'test-jwt-token' } },
      }),
      onAuthStateChange: vi.fn().mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
  } as never);

  const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url.includes('/api/v1/mobile/punches') && method === 'POST') {
      return new Response(
        JSON.stringify({
          clientEventId: '11112222-3333-4444-8555-666677778888',
          status: 'accepted',
          message: 'Within circular geofence "HQ Riyadh Tower" (12m <= 150m).',
          event: {
            id: 'mob-evt-1',
            organizationId: orgAId,
            branchId: branchAId,
            employeeId: 'emp-1',
            locationId: 'loc-hq',
            locationName: 'HQ Riyadh Tower',
            mobileDeviceId: null,
            mobileSessionId: null,
            attendanceEventId: null,
            clientEventId: '11112222-3333-4444-8555-666677778888',
            punchType: 'clock_in',
            occurredAtUtc: '2026-11-25T06:00:00Z',
            syncedAtUtc: null,
            serverReceivedAtUtc: '2026-11-25T06:00:01Z',
            isOfflineQueued: false,
            latitude: null,
            longitude: null,
            coordinatesMasked: true,
            gpsAccuracyMeters: 15,
            distanceMeters: 12,
            geofenceRadiusMeters: 150,
            locationVerificationStatus: 'verified',
            verificationReason: 'Within circular geofence "HQ Riyadh Tower" (12m <= 150m).',
            identityDisclaimer:
              'GPS verification confirms coordinate proximity only and does not prove employee identity.',
            photoCaptured: false,
            photoDataUrl: null,
            photoSha256: null,
            coordinatesPurgedAt: null,
            createdAt: '2026-11-25T06:00:01Z',
          },
        }),
        { status: 201 },
      );
    }
    if (url.includes('/api/v1/mobile/punches')) {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'mob-evt-1',
              organizationId: orgAId,
              branchId: branchAId,
              employeeId: 'emp-1',
              employeeName: 'Ada Lovelace',
              locationId: 'loc-hq',
              locationName: 'HQ Riyadh Tower',
              mobileDeviceId: null,
              mobileSessionId: null,
              attendanceEventId: null,
              clientEventId: '11112222-3333-4444-8555-666677778888',
              punchType: 'clock_in',
              occurredAtUtc: '2026-11-25T06:00:00Z',
              syncedAtUtc: null,
              serverReceivedAtUtc: '2026-11-25T06:00:01Z',
              isOfflineQueued: false,
              latitude: null,
              longitude: null,
              coordinatesMasked: true,
              gpsAccuracyMeters: 15,
              distanceMeters: 12,
              geofenceRadiusMeters: 150,
              locationVerificationStatus: 'verified',
              verificationReason: 'Within circular geofence "HQ Riyadh Tower" (12m <= 150m).',
              identityDisclaimer:
                'GPS verification confirms coordinate proximity only and does not prove employee identity.',
              photoCaptured: false,
              photoDataUrl: null,
              photoSha256: null,
              coordinatesPurgedAt: null,
              createdAt: '2026-11-25T06:00:01Z',
            },
          ],
          coordinatesMaskedForRole: true,
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/auth/me')) {
      return new Response(
        JSON.stringify({
          ...sampleAuthContext,
          user: {
            ...sampleAuthContext.user,
            isPlatformAdmin: Boolean(options?.isPlatformAdmin),
          },
          memberships: sampleAuthContext.memberships.map((m, idx) =>
            idx === 0 && options?.organizationLogoUrl !== undefined
              ? { ...m, organizationLogoUrl: options.organizationLogoUrl }
              : m,
          ),
          activeMembership:
            options?.organizationLogoUrl !== undefined
              ? {
                  ...sampleAuthContext.activeMembership,
                  organizationLogoUrl: options.organizationLogoUrl,
                }
              : sampleAuthContext.activeMembership,
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/organizations/current/branches')) {
      return new Response(
        JSON.stringify([
          {
            id: branchAId,
            organizationId: orgAId,
            name: 'Headquarters',
            code: 'HQ',
            timezone: 'UTC',
            isHeadquarters: true,
            isActive: true,
          },
        ]),
        { status: 200 },
      );
    }
    if (url.includes('/api/v1/employees/emp-1/documents')) {
      return new Response(
        JSON.stringify([
          {
            id: 'emp-doc-1',
            organizationId: orgAId,
            employeeId: 'emp-1',
            documentType: 'National ID / Passport',
            title: 'National ID Copy',
            documentNumber: '1092837465',
            storagePath: `${orgAId}/emp-1/national-id.pdf`,
            storageBucket: 'employee-documents',
            fileName: 'national-id.pdf',
            mimeType: 'application/pdf',
            fileSizeBytes: 4096,
            issuedOn: '2026-01-01',
            expiresOn: '2030-01-01',
            status: 'valid',
            uploadedBy: 'u-1',
            createdAt: '2026-11-25T10:00:00Z',
            updatedAt: '2026-11-25T10:00:00Z',
          },
        ]),
        { status: 200 },
      );
    }
    if (url.includes('/api/v1/employees?') || url.endsWith('/api/v1/employees')) {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'emp-1',
              organizationId: orgAId,
              employeeCode: 'E1001',
              firstName: 'Ada',
              lastName: 'Lovelace',
              email: 'ada@acme.test',
              phone: '+966500000001',
              status: 'active',
              departmentId: null,
              branchId: branchAId,
              locationId: null,
              costCenterId: null,
              positionTitle: 'Lead Engineer',
              managerId: null,
              timezone: 'Asia/Riyadh',
              hireDate: '2026-01-01',
              terminationDate: null,
              userId: 'u-1',
              isActive: true,
              createdAt: '2026-01-01T00:00:00Z',
              updatedAt: '2026-01-01T00:00:00Z',
            },
          ],
          total: 1,
          page: 1,
          limit: 50,
        }),
        { status: 200 },
      );
    }
    if (
      url.includes('/api/v1/employees') ||
      url.includes('/api/v1/audit-logs') ||
      url.endsWith('/api/v1/devices') ||
      url.includes('/api/v1/devices?') ||
      url.includes('/api/v1/attendance/raw-transactions') ||
      url.includes('/api/v1/attendance/exceptions') ||
      url.includes('/api/v1/attendance/adjustments') ||
      url.includes('/api/v1/attendance/runs')
    ) {
      return new Response(JSON.stringify({ items: [], total: 0, page: 1, limit: 25 }), {
        status: 200,
      });
    }
    if (url.includes('/api/v1/attendance/daily')) {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'sum-1',
              organizationId: orgAId,
              branchId: branchAId,
              employeeId: 'emp-1',
              employeeCode: 'E1001',
              employeeName: 'Ada Lovelace',
              workDate: '2026-11-24',
              employeeTimezone: 'Asia/Riyadh',
              ruleSetId: 'rule-1',
              calculationRunId: 'run-1',
              shiftType: 'fixed',
              shiftLabel: 'Standard Fixed Day',
              scheduledStartUtc: '2026-11-24T06:00:00Z',
              scheduledEndUtc: '2026-11-24T14:00:00Z',
              scheduledMinutes: 480,
              firstInUtc: '2026-11-24T06:00:00Z',
              firstInLocal: '2026-11-24 09:00:00',
              firstInOffset: '+03:00',
              lastOutUtc: '2026-11-24T14:15:00Z',
              lastOutLocal: '2026-11-24 17:15:00',
              lastOutOffset: '+03:00',
              grossWorkMinutes: 495,
              breakMinutes: 0,
              netWorkMinutes: 495,
              overtimeMinutes: 15,
              lateMinutes: 0,
              earlyLeaveMinutes: 0,
              punchCount: 2,
              duplicatePunchCount: 0,
              status: 'present',
              isHoliday: false,
              holidayName: null,
              isWeeklyOff: false,
              hasOpenException: false,
              hasAdjustments: false,
              appliedAdjustmentIds: [],
              calculationNotes: [],
              calculatedAt: '2026-11-24T14:20:00Z',
            },
          ],
          total: 1,
          page: 1,
          limit: 50,
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/attendance/rule-sets')) {
      return new Response(
        JSON.stringify([
          {
            id: 'rule-1',
            organizationId: orgAId,
            name: 'HQ Standard Day',
            code: 'HQ-DAY',
            description: null,
            scopeType: 'organization',
            branchId: null,
            departmentId: null,
            employeeId: null,
            shiftType: 'fixed',
            priority: 100,
            isDefault: true,
            isActive: true,
            effectiveFrom: null,
            effectiveTo: null,
            timezone: null,
            punchClassificationMode: 'hybrid',
            dedupWindowSeconds: 60,
            delayedSyncThresholdSeconds: 300,
            lateGraceMinutes: 15,
            earlyLeaveGraceMinutes: 10,
            graceDeductionMode: 'excess_only',
            roundingMode: 'none',
            roundingIntervalMinutes: 15,
            roundPunches: false,
            roundWorkMinutes: false,
            roundOvertimeMinutes: true,
            breakMode: 'unpaid_punched',
            autoDeductBreakMinutes: 0,
            autoDeductAfterMinutes: 360,
            halfDayThresholdMinutes: 240,
            minPresentMinutes: 60,
            overtimeEnabled: true,
            overtimeThresholdMinutes: 480,
            overtimeGraceMinutes: 15,
            holidayWorkAsOvertime: true,
            weeklyOffWorkAsOvertime: true,
            weeklyOffDays: [5, 6],
            scheduleBlocks: [
              {
                label: 'Day Block',
                startTime: '09:00',
                endTime: '17:00',
                isOvernight: false,
              },
            ],
            rotationAnchorDate: null,
            rotationCycle: [],
            holidays: [],
            createdBy: null,
            createdAt: '2026-11-24T00:00:00Z',
            updatedAt: '2026-11-24T00:00:00Z',
          },
        ]),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/devices/models')) {
      return new Response(
        JSON.stringify([
          {
            id: 'mod-1',
            vendor: 'ZKTeco',
            modelCode: 'SpeedFace-V5L',
            displayName: 'ZKTeco SpeedFace V5L',
            deviceType: 'multi_biometric',
            supportedProtocols: ['adms_push'],
            pushVersion: '3.1.2',
            maxUsers: 6000,
            maxLogs: 200000,
            supportsPhoto: true,
            supportsBiometricSync: false,
            limitations: 'ADMS PUSH primary',
            isActive: true,
          },
        ]),
        { status: 200 },
      );
    }
    if (url.includes('/api/v1/workforce/roster')) {
      return new Response(
        JSON.stringify({
          entries: [
            {
              id: 'ros-1',
              organizationId: orgAId,
              branchId: null,
              employeeId: 'emp-1',
              employeeCode: 'E1001',
              employeeName: 'Amina Al-Harbi',
              rosterDate: '2026-11-24',
              shiftTemplateId: 'tpl-1',
              shiftPatternId: null,
              ruleSetId: null,
              shiftName: 'Morning Crew A',
              startTime: '09:00',
              endTime: '17:00',
              isOvernight: false,
              isOffDay: false,
              status: 'scheduled',
              notes: null,
              createdAt: '2026-11-24T00:00:00Z',
              updatedAt: '2026-11-24T00:00:00Z',
            },
          ],
          conflicts: [],
          history: [],
        }),
        { status: 200 },
      );
    }
    if (url.includes('/api/v1/workforce/shift-templates')) {
      return new Response(
        JSON.stringify([
          {
            id: 'tpl-1',
            organizationId: orgAId,
            branchId: null,
            ruleSetId: null,
            name: 'Morning Crew A',
            code: 'MORN-A',
            shiftType: 'fixed',
            colorHex: '#10b981',
            startTime: '09:00',
            endTime: '17:00',
            isOvernight: false,
            breakMinutes: 0,
            paidBreak: false,
            graceLateMinutes: 15,
            graceEarlyMinutes: 10,
            scheduleBlocks: [],
            minStaffCount: 1,
            minRestHoursBefore: 8,
            isActive: true,
            createdAt: '2026-11-24T00:00:00Z',
            updatedAt: '2026-11-24T00:00:00Z',
          },
        ]),
        { status: 200 },
      );
    }
    if (url.includes('/api/v1/workforce/leave/types')) {
      return new Response(
        JSON.stringify([
          {
            id: 'lt-1',
            organizationId: orgAId,
            name: 'Annual Leave',
            code: 'ANNUAL',
            category: 'annual',
            isPaid: true,
            defaultAnnualDays: 21,
            monthlyAccrualDays: 1.75,
            maxCarryoverDays: 5,
            requiresApproval: true,
            requiresDocument: false,
            allowNegativeBalance: false,
            minNoticeDays: 0,
            colorHex: '#0d9488',
            isActive: true,
            createdAt: '2026-11-24T00:00:00Z',
          },
        ]),
        { status: 200 },
      );
    }
    if (url.includes('/api/v1/workforce/holidays')) {
      return new Response(
        JSON.stringify([
          {
            id: 'hol-1',
            organizationId: orgAId,
            scope: 'national',
            branchId: null,
            employeeId: null,
            countryCode: 'SA',
            holidayDate: '2026-09-23',
            holidayYear: 2026,
            name: 'National Day',
            isPaid: true,
            overtimeMultiplier: 2,
            isRecurring: true,
            description: null,
            createdAt: '2026-11-24T00:00:00Z',
          },
        ]),
        { status: 200 },
      );
    }
    if (url.includes('/api/v1/workforce/announcements')) {
      return new Response(
        JSON.stringify([
          {
            id: 'ann-1',
            organizationId: orgAId,
            branchId: null,
            title: 'Q4 Compliance Reminder',
            body: 'Submit annual leave plans.',
            priority: 'important',
            publishedAt: '2026-11-24T00:00:00Z',
            expiresAt: null,
            isActive: true,
            createdBy: null,
            createdAt: '2026-11-24T00:00:00Z',
          },
        ]),
        { status: 200 },
      );
    }
    if (url.includes('/api/v1/workforce/self-service/overview')) {
      return new Response(
        JSON.stringify({
          linkedEmployeeId: 'emp-1',
          month: '2026-11',
          timesheetSummary: {
            totalDays: 20,
            presentDays: 19,
            lateDays: 1,
            absentDays: 0,
            totalNetMinutes: 9120,
            totalOvertimeMinutes: 120,
          },
          announcements: [
            {
              id: 'ann-1',
              organizationId: orgAId,
              branchId: null,
              title: 'Q4 Compliance Reminder',
              body: 'Submit annual leave plans.',
              priority: 'important',
              publishedAt: '2026-11-24T00:00:00Z',
              expiresAt: null,
              isActive: true,
              createdBy: null,
              createdAt: '2026-11-24T00:00:00Z',
            },
          ],
          holidays: [
            {
              id: 'hol-1',
              organizationId: orgAId,
              scope: 'national',
              branchId: null,
              employeeId: null,
              countryCode: 'SA',
              holidayDate: '2026-09-23',
              holidayYear: 2026,
              name: 'National Day',
              isPaid: true,
              overtimeMultiplier: 2,
              isRecurring: true,
              description: null,
              createdAt: '2026-11-24T00:00:00Z',
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/mobile/locations')) {
      return new Response(
        JSON.stringify({
          locations: [
            {
              id: 'loc-hq',
              organizationId: orgAId,
              branchId: branchAId,
              name: 'HQ Riyadh Tower',
              code: 'HQ-1',
              address: null,
              latitude: 24.7136,
              longitude: 46.6753,
              geofenceRadiusMeters: 150,
              isProjectSite: false,
              projectCode: null,
              requirePhotoVerification: false,
              maxAccuracyMeters: 100,
              allowOutsideGeofence: true,
              isActive: true,
              createdAt: '2026-11-25T00:00:00Z',
              updatedAt: '2026-11-25T00:00:00Z',
            },
          ],
          authorizedLocations: [],
          privacyPolicy: {
            id: 'priv-1',
            organizationId: orgAId,
            locationRetentionDays: 90,
            photoRetentionDays: 30,
            maxAcceptableGpsAccuracyMeters: 100,
            allowManualSiteSelection: true,
            requirePhotoVerification: false,
            maskCoordinatesForNonManagers: true,
            continuousTrackingProhibited: true,
          },
          identityDisclaimer:
            'GPS verification confirms coordinate proximity only and does not prove employee identity.',
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/mobile/devices')) {
      return new Response(JSON.stringify({ devices: [], sessions: [] }), { status: 200 });
    }
    if (url.endsWith('/api/v1/mobile/notifications')) {
      return new Response(
        JSON.stringify([
          {
            id: 'notif-1',
            organizationId: orgAId,
            userId: 'u-1',
            employeeId: 'emp-1',
            category: 'geofence',
            title: 'Mobile Clock IN Recorded',
            body: 'Within circular geofence "HQ Riyadh Tower" (18m <= 150m).',
            isRead: false,
            readAt: null,
            metadata: {},
            createdAt: '2026-11-25T06:00:00Z',
          },
        ]),
        { status: 200 },
      );
    }
    if (url.includes('/api/v1/payroll/policy')) {
      return new Response(
        JSON.stringify({
          organizationId: orgAId,
          branchId: null,
          name: 'Default Payroll Prep Policy',
          standardWorkingDaysPerMonth: 22,
          standardDailyHours: 8,
          lateGraceMinutes: 10,
          lateDeductionMultiplier: 1,
          earlyLeaveGraceMinutes: 5,
          earlyLeaveDeductionMultiplier: 1,
          overtimeMultiplier: 1.5,
          weekendOvertimeMultiplier: 2,
          deductUnpaidLeave: true,
          deductAbsences: true,
          countApprovedAdjustments: true,
          complianceDisclaimer:
            'TimeOS Payroll Preparation outputs attendance-derived preparation metrics only and is not a certified Saudi labor, GOSI, tax, or Wage Protection System (WPS) compliance payroll engine.',
          isDefault: true,
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/payroll/periods')) {
      return new Response(
        JSON.stringify([
          {
            id: 'per-1',
            organizationId: orgAId,
            branchId: null,
            policyId: 'pol-1',
            periodCode: 'PAY-2026-11',
            label: 'November 2026 Prep',
            startDate: '2026-11-01',
            endDate: '2026-11-30',
            status: 'calculated',
            employeeCount: 1,
            totalPayableDays: 22,
            totalOvertimeHours: 4.5,
            digestSha256: 'abc123',
            calculatedAt: '2026-11-25T10:00:00Z',
            calculatedBy: 'u-1',
            lockedAt: null,
            lockedBy: null,
            lockNote: null,
            complianceDisclaimer:
              'TimeOS Payroll Preparation outputs attendance-derived preparation metrics only and is not a certified Saudi labor, GOSI, tax, or Wage Protection System (WPS) compliance payroll engine.',
            createdAt: '2026-11-25T09:00:00Z',
            updatedAt: '2026-11-25T10:00:00Z',
          },
        ]),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/payroll/periods/per-1')) {
      return new Response(
        JSON.stringify({
          period: {
            id: 'per-1',
            organizationId: orgAId,
            branchId: null,
            policyId: 'pol-1',
            periodCode: 'PAY-2026-11',
            label: 'November 2026 Prep',
            startDate: '2026-11-01',
            endDate: '2026-11-30',
            status: 'calculated',
            employeeCount: 1,
            totalPayableDays: 22,
            totalOvertimeHours: 4.5,
            digestSha256: 'abc123',
            calculatedAt: '2026-11-25T10:00:00Z',
            calculatedBy: 'u-1',
            lockedAt: null,
            lockedBy: null,
            lockNote: null,
            complianceDisclaimer:
              'TimeOS Payroll Preparation outputs attendance-derived preparation metrics only and is not a certified Saudi labor, GOSI, tax, or Wage Protection System (WPS) compliance payroll engine.',
            createdAt: '2026-11-25T09:00:00Z',
            updatedAt: '2026-11-25T10:00:00Z',
          },
          summaries: [
            {
              id: 'psum-1',
              organizationId: orgAId,
              payrollPeriodId: 'per-1',
              employeeId: 'emp-1',
              employeeCode: 'E1001',
              employeeName: 'Ada Lovelace',
              branchId: branchAId,
              departmentId: null,
              workingDays: 22,
              presentDays: 21,
              absentDays: 0,
              paidLeaveDays: 1,
              unpaidLeaveDays: 0,
              payableDays: 22,
              regularMinutes: 10080,
              overtimeMinutes: 270,
              overtimeHours: 4.5,
              lateMinutes: 15,
              lateDeductionMinutes: 5,
              earlyLeaveMinutes: 0,
              earlyDeductionMinutes: 0,
              approvedAdjustmentCount: 1,
              adjustmentMinutes: 30,
              notes: [],
              calculatedAt: '2026-11-25T10:00:00Z',
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/reports/catalog')) {
      return new Response(
        JSON.stringify([
          {
            reportType: 'daily_attendance',
            title: 'Daily Attendance Report',
            description: 'Daily employee attendance records.',
            supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
          },
          {
            reportType: 'payroll_summary',
            title: 'Payroll Preparation Summary',
            description: 'Payable days and lock digest.',
            supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
          },
        ]),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/reports/preview')) {
      return new Response(
        JSON.stringify({
          reportType: 'daily_attendance',
          title: 'Daily Attendance Report',
          subtitle: 'Period 2026-11-01 to 2026-11-25',
          generatedAtUtc: '2026-11-25T10:00:00Z',
          disclaimer: null,
          columns: [
            { key: 'employeeCode', label: 'Emp Code' },
            { key: 'status', label: 'Status' },
          ],
          rows: [{ employeeCode: 'E1001', status: 'present' }],
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/integrations/api-keys')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    if (url.endsWith('/api/v1/integrations/webhooks')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    if (url.includes('/api/v1/integrations/logs')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    if (url.endsWith('/api/v1/notifications/providers')) {
      return new Response(
        JSON.stringify([
          {
            organizationId: orgAId,
            channel: 'in_app',
            providerName: 'timeos_in_app',
            isEnabled: true,
            isPaidExternalProvider: false,
            costNotice: null,
            endpointUrl: null,
            senderIdentity: null,
            configMetadata: {},
            hasSecretConfigured: false,
          },
          {
            organizationId: orgAId,
            channel: 'whatsapp',
            providerName: 'meta_cloud_api',
            isEnabled: false,
            isPaidExternalProvider: true,
            costNotice:
              'WhatsApp Business requires a separate paid third-party Business Solution Provider (BSP) or Meta Cloud API billing account; messaging charges are not free or included by default.',
            endpointUrl: null,
            senderIdentity: null,
            configMetadata: {},
            hasSecretConfigured: false,
          },
        ]),
        { status: 200 },
      );
    }
    if (url.includes('/api/v1/intelligence/overview')) {
      return new Response(
        JSON.stringify({
          periodStart: '2026-11-01',
          periodEnd: '2026-11-25',
          dataScopeLabel: 'Organization-Wide (All Authorized Branches)',
          notice:
            'Deterministic business rules remain the sole authority for attendance and payroll calculations. AI insights, predictions, and recommendations are advisory only and never silently alter attendance or payroll records.',
          providerUsed: 'deterministic_fallback',
          staffing: {
            totalActiveEmployees: 24,
            scheduledEmployeeDays: 480,
            coveredEmployeeDays: 440,
            staffingCoveragePct: 91.67,
            totalOvertimeHours: 32,
            totalApprovedOvertimeHours: 24,
            openExceptionsCount: 2,
            expiringDocumentsCount: 1,
            shiftDistribution: { Morning: 400 },
          },
          branchComparisons: [
            {
              branchId: branchAId,
              branchName: 'Jeddah Hub',
              branchCode: 'JED',
              activeEmployees: 12,
              scheduledDays: 200,
              presentDays: 165,
              absentDays: 35,
              lateCount: 8,
              missedPunchCount: 4,
              overtimeHours: 24,
              attendanceRatePct: 82.5,
              absenteeismRatePct: 17.5,
            },
          ],
          trends: [
            {
              date: '2026-11-25',
              presentCount: 21,
              absentCount: 3,
              lateCount: 2,
              missedPunchCount: 1,
              overtimeHours: 4,
              attendanceRatePct: 87.5,
            },
          ],
          shiftRecommendations: [
            {
              branchId: branchAId,
              branchName: 'Jeddah Hub',
              recommendedAction: 'Add rotational stand-by float coverage',
              targetShiftName: 'Morning Shift',
              rationale: 'Jeddah Hub recorded 17.5% absenteeism across evaluated workdays.',
              estimatedGapCount: 2,
              isPrediction: true,
              label: 'Advisory Prediction / Recommendation',
              periodStart: '2026-11-01',
              periodEnd: '2026-11-25',
              dataScopeLabel: 'Organization-Wide (All Authorized Branches)',
            },
          ],
          documentReminders: [
            {
              documentId: 'doc-exp-1',
              employeeId: 'emp-1',
              employeeCode: 'E1001',
              employeeName: 'Ada Lovelace',
              branchId: branchAId,
              branchName: 'Jeddah Hub',
              documentType: 'iqama',
              title: 'Work Permit 2026',
              expiresOn: '2026-12-02',
              daysRemaining: 7,
              urgency: 'critical_7d',
            },
          ],
          insights: [
            {
              id: 'ins-1',
              organizationId: orgAId,
              branchId: branchAId,
              employeeId: 'emp-1',
              category: 'repeated_missed_punch',
              severity: 'medium',
              status: 'open',
              fingerprint: 'missed:emp-1',
              title: 'Repeated missed punches: E1001 (Ada Lovelace)',
              summary: 'Ada Lovelace had 3 unpaired punch days.',
              recommendation: 'Verify terminal check-out.',
              isPrediction: true,
              confidenceScore: 0.9,
              periodStart: '2026-11-01',
              periodEnd: '2026-11-25',
              dataScopeLabel: 'Organization-Wide (All Authorized Branches)',
              evidenceJson: {},
              providerUsed: 'deterministic_rules_engine',
              acknowledgedBy: null,
              acknowledgedAt: null,
              resolutionNote: null,
              createdAt: '2026-11-25T10:00:00Z',
              updatedAt: '2026-11-25T10:00:00Z',
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/intelligence/assistant/history')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    if (url.endsWith('/api/v1/intelligence/assistant/ask')) {
      return new Response(
        JSON.stringify({
          id: 'ai-msg-1',
          sessionId: 'sess-1',
          organizationId: orgAId,
          userId: 'u-1',
          role: 'assistant',
          question: 'Which branch had the highest absenteeism this month?',
          answer:
            'Period: 2026-11-01 to 2026-11-25 | Scope: Organization-Wide. Highest absenteeism branch: Jeddah Hub (JED) at 17.5%.',
          detectedIntent: 'highest_absenteeism_branch',
          periodStart: '2026-11-01',
          periodEnd: '2026-11-25',
          dataScopeLabel: 'Organization-Wide (All Authorized Branches)',
          isPrediction: false,
          providerUsed: 'deterministic_fallback',
          usedFallback: true,
          citations: [
            {
              label: 'Jeddah Hub (JED)',
              value: '17.5% absenteeism (35 absent / 200 scheduled days)',
            },
          ],
          createdAt: '2026-11-25T12:00:00Z',
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/intelligence/provider')) {
      return new Response(
        JSON.stringify({
          organizationId: orgAId,
          providerKind: 'deterministic_fallback',
          displayName: 'TimeOS Deterministic Non-AI Fallback',
          modelName: 'llama3.2:3b',
          endpointUrl: 'http://127.0.0.1:11434',
          isEnabled: true,
          useDeterministicFallback: true,
          timeoutMs: 8000,
          temperature: 0.1,
          hasSecretConfigured: false,
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/intelligence/reports/summarize')) {
      return new Response(
        JSON.stringify({
          reportType: 'daily_attendance',
          title: 'Daily Attendance Report',
          periodStart: '2026-11-01',
          periodEnd: '2026-11-25',
          dataScopeLabel: 'Organization-Wide (All Authorized Branches)',
          isPrediction: true,
          predictionLabel: 'Advisory Prediction / Recommendation',
          summaryText: 'Daily Attendance Report covers 1 scoped row under deterministic fallback.',
          highlights: ['Report evaluated: Daily Attendance Report (1 scoped record).'],
          recommendations: ['Verify outliers prior to payroll locking.'],
          providerUsed: 'deterministic_fallback',
          usedFallback: true,
          generatedAtUtc: '2026-11-25T12:00:00Z',
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/organizations/current/subscription')) {
      return new Response(
        JSON.stringify({
          organizationId: orgAId,
          organizationName: 'Acme Corp',
          organizationSlug: 'acme-corp',
          organizationStatus: 'active',
          subscriptionStatus: 'trial',
          planCode: 'trial',
          planName: 'Trial',
          billingModel: 'free_trial',
          startsAt: '2026-11-01T00:00:00Z',
          trialEndsAt: '2026-12-01T00:00:00Z',
          endsAt: null,
          isOperational: true,
          blockReason: null,
          suspensionReason: null,
          quotas: {
            employees: { used: 4, limit: 25, remaining: 21 },
            devices: { used: 1, limit: 3, remaining: 2 },
            branches: { used: 1, limit: 2, remaining: 1 },
            activeMemberships: 2,
          },
          enabledModules: {
            biometricAttendance: true,
            mobileAttendance: true,
            geofencing: true,
            leaveManagement: true,
            shiftManagement: true,
            overtimeRules: true,
            reporting: true,
            payrollPrep: true,
            apiAccess: true,
            workforceIntelligence: true,
          },
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/organizations/current/support-access')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    if (url.endsWith('/api/v1/platform/health')) {
      return new Response(
        JSON.stringify({
          totalOrganizations: 2,
          activeOrganizations: 1,
          pendingApprovalOrganizations: 1,
          suspendedOrganizations: 0,
          expiredOrPastDueSubscriptions: 0,
          expiringTrialsWithin7Days: 1,
          totalActiveEmployeesCount: 4,
          totalRegisteredDevicesCount: 1,
          onlineDevicesCount: 1,
          activeSupportGrantsCount: 0,
          privacyNotice:
            'System health and tenant activity metrics contain aggregate operational counts only. Platform owners never receive unrestricted access to customer biometric records or employee PII.',
          generatedAtUtc: '2026-11-25T20:00:00Z',
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/platform/plans')) {
      return new Response(
        JSON.stringify([
          {
            id: 'plan-1',
            code: 'trial',
            name: 'Trial',
            description: 'Evaluation plan',
            maxEmployees: 25,
            maxDevices: 3,
            maxBranches: 2,
            trialDays: 14,
            billingModel: 'free_trial',
            enabledModules: {
              biometricAttendance: true,
              mobileAttendance: true,
              geofencing: true,
              leaveManagement: true,
              shiftManagement: true,
              overtimeRules: true,
              reporting: true,
              payrollPrep: true,
              apiAccess: true,
              workforceIntelligence: true,
            },
            sortOrder: 10,
            isActive: true,
            createdAt: '2026-11-01T00:00:00Z',
            updatedAt: '2026-11-01T00:00:00Z',
          },
        ]),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/platform/organizations')) {
      return new Response(
        JSON.stringify([
          {
            id: orgBId,
            name: 'Pending Co',
            slug: 'pending-co',
            status: 'pending_approval',
            isActive: true,
            contactEmail: 'ops@pending.test',
            countryCode: 'SA',
            planCode: 'trial',
            planName: 'Trial',
            subscriptionStatus: 'trial',
            startsAt: '2026-11-25T00:00:00Z',
            trialEndsAt: null,
            endsAt: '2027-01-01T00:00:00Z',
            durationDays: 37,
            autoSuspendOnExpiry: true,
            documents: [
              {
                id: 'doc-cr-1',
                organizationId: orgBId,
                documentType: 'cr',
                fileName: 'pending-cr.pdf',
                mimeType: 'application/pdf',
                fileSizeBytes: 2048,
                uploadedAt: '2026-11-25T01:00:00Z',
              },
            ],
            maxEmployees: 25,
            maxDevices: 3,
            maxBranches: 2,
            usage: { activeEmployees: 0, activeDevices: 0, activeBranches: 1, activeMemberships: 1 },
            enabledModules: {
              biometricAttendance: true,
              mobileAttendance: true,
              geofencing: true,
              leaveManagement: true,
              shiftManagement: true,
              overtimeRules: true,
              reporting: true,
              payrollPrep: true,
              apiAccess: true,
              workforceIntelligence: true,
            },
            hasActiveSupportGrant: false,
            lastActivityAt: null,
            approvedAt: null,
            suspendedAt: null,
            suspensionReason: null,
            createdAt: '2026-11-25T00:00:00Z',
          },
        ]),
        { status: 200 },
      );
    }
    if (url.includes('/api/v1/platform/audit-logs')) {
      return new Response(JSON.stringify({ items: [], total: 0, page: 1, limit: 30 }), {
        status: 200,
      });
    }
    if (url.endsWith('/api/v1/platform/support-grants')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    if (url.endsWith('/api/v1/platform/users')) {
      return new Response(
        JSON.stringify([
          {
            id: 'user-client-1',
            email: 'ops@pending.test',
            fullName: 'Pending Admin',
            isPlatformAdmin: false,
            isActive: true,
            createdAt: '2026-11-25T00:00:00Z',
            lastSignInAt: null,
            memberships: [
              {
                organizationId: orgBId,
                organizationName: 'Pending Co',
                organizationSlug: 'pending-co',
                roleCode: 'company_admin',
                roleName: 'Company Admin',
                status: 'active',
              },
            ],
          },
        ]),
        { status: 200 },
      );
    }
    if (url.endsWith('/api/v1/organizations/current')) {
      return new Response(
        JSON.stringify({
          id: orgAId,
          name: 'Acme Corp',
          slug: 'acme-corp',
          logoUrl: options?.organizationLogoUrl ?? null,
          logoUpdatedAt: options?.organizationLogoUrl ? '2026-12-01T00:00:00Z' : null,
          status: 'active',
          isActive: true,
          plan: 'trial',
          settings: {
            timezone: 'UTC',
            dateFormat: 'YYYY-MM-DD',
            timeFormat: '24h',
            weekStartDay: 1,
            retentionDays: 365,
            maxEmployees: 25,
            maxDevices: 2,
            maxBranches: 2,
          },
        }),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify([]), { status: 200 });
  });

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('TimeOS Phase 2 Auth, RBAC & Multi-Tenant App Shell', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('light', 'dark');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('redirects unauthenticated requests from /dashboard to /login', async () => {
    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(null);
    const testRouter = createTimeOSRouter(
      createMemoryHistory({ initialEntries: ['/dashboard'] }),
    );
    render(<App routerInstance={testRouter} />);

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('renders authenticated Dashboard shell with Company selector and navigates cleanly', async () => {
    installAuthenticatedMocks();
    const testRouter = createTimeOSRouter(
      createMemoryHistory({ initialEntries: ['/dashboard'] }),
    );
    render(<App routerInstance={testRouter} />);

    expect(
      await screen.findByRole('heading', { name: 'Operations Dashboard' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Company selector' })).toHaveTextContent(
      'Acme Corp',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Employees' }));
    expect(await screen.findByRole('heading', { name: 'Employees' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Employee' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Devices' }));
    expect(
      await screen.findByRole('heading', { name: 'Biometric Devices & ADMS Gateway' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('ZKTeco SpeedFace V5L')).toBeInTheDocument();
  });

  it('switches themes on Settings page and persists preference', async () => {
    installAuthenticatedMocks();
    const testRouter = createTimeOSRouter(
      createMemoryHistory({ initialEntries: ['/settings'] }),
    );
    render(<App routerInstance={testRouter} />);

    await screen.findByRole('heading', { name: 'Settings' });

    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });
    expect(localStorage.getItem('timeos-theme')).toBe('dark');

    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    await waitFor(() => {
      expect(document.documentElement.classList.contains('light')).toBe(true);
    });
    expect(localStorage.getItem('timeos-theme')).toBe('light');
  });

  it('validates Sign In and restricts self-signup on LoginPage (Reset & Invite available)', async () => {
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(null);
    const testRouter = createTimeOSRouter(createMemoryHistory({ initialEntries: ['/login'] }));
    render(<App routerInstance={testRouter} />);

    await screen.findByRole('heading', { name: 'Sign in' });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByText('Invalid email address')).toBeInTheDocument();

    expect(screen.queryByRole('tab', { name: 'Register' })).not.toBeInTheDocument();
    expect(
      screen.getByText(/provisioned solely through the TimeOS Platform Admin Console/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Reset' }));
    expect(await screen.findByRole('heading', { name: 'Recover password' })).toBeInTheDocument();
  });

  it('renders calculated Attendance Records and Shift Rule Policies pages', async () => {
    installAuthenticatedMocks();
    const testRouter = createTimeOSRouter(
      createMemoryHistory({ initialEntries: ['/attendance-records'] }),
    );
    render(<App routerInstance={testRouter} />);

    expect(
      await screen.findByRole('heading', { name: 'Attendance Records' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Standard Fixed Day')).toBeInTheDocument();
    expect(await screen.findByText('E1001')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recalculate Period' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Shifts' }));
    expect(
      await screen.findByRole('heading', { name: 'Shifts & Workforce Roster' }),
    ).toBeInTheDocument();
    expect((await screen.findAllByText(/Morning Crew A/)).length).toBeGreaterThan(0);
    const rulesTab = screen.getByRole('tab', { name: /Rule Engine Policies/i });
    fireEvent.mouseDown(rulesTab);
    fireEvent.click(rulesTab);
    expect(await screen.findByText('HQ Standard Day')).toBeInTheDocument();
  });

  it('renders Phase 5 Leave, Holidays, Bulk Import and Self-Service pages', async () => {
    installAuthenticatedMocks();
    const testRouter = createTimeOSRouter(
      createMemoryHistory({ initialEntries: ['/employees'] }),
    );
    render(<App routerInstance={testRouter} />);

    expect(await screen.findByRole('heading', { name: 'Employees' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bulk Import' })).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: 'Add Employee' }));
    expect(await screen.findByLabelText(/Attach Worker ID PDF/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Docs' }));
    expect(await screen.findByText('National ID Copy')).toBeInTheDocument();
    expect(screen.getByText(/PDF: national-id\.pdf \(4 KB\)/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /View PDF for National ID Copy/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Attach PDF Document/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close modal' }));

    fireEvent.click(screen.getByRole('button', { name: 'Leave & Overtime' }));
    expect(
      await screen.findByRole('heading', { name: 'Leave, Overtime & Holidays' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Annual Leave/)).toBeInTheDocument();
    const holidaysTab = screen.getByRole('tab', { name: /Holidays & Notices/i });
    fireEvent.mouseDown(holidaysTab);
    fireEvent.click(holidaysTab);
    expect(await screen.findByText('National Day')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Self-Service' }));
    expect(
      await screen.findByRole('heading', { name: 'Employee Self-Service Portal' }),
    ).toBeInTheDocument();
    const myDocsTab = await screen.findByRole('tab', { name: /My IDs & Docs/i });
    fireEvent.mouseDown(myDocsTab);
    fireEvent.click(myDocsTab);
    expect(await screen.findByText('National ID Copy')).toBeInTheDocument();
    const noticesTab = await screen.findByRole('tab', { name: /Notices & Holidays/i });
    fireEvent.mouseDown(noticesTab);
    fireEvent.click(noticesTab);
    expect(await screen.findByText('Q4 Compliance Reminder')).toBeInTheDocument();
  });

  it('renders Phase 6 Mobile PWA Clock, geofencing disclaimer, history, alerts, and admin privacy controls', async () => {
    installAuthenticatedMocks();
    const testRouter = createTimeOSRouter(
      createMemoryHistory({ initialEntries: ['/dashboard'] }),
    );
    render(<App routerInstance={testRouter} />);

    await screen.findByRole('heading', { name: 'Operations Dashboard' });
    fireEvent.click(screen.getByRole('button', { name: 'Mobile PWA' }));

    expect(
      await screen.findByRole('heading', { name: 'Mobile Attendance & Geofencing PWA' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /GPS verification confirms coordinate proximity only and does not prove employee identity/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/On-Demand Location Only/i)).toBeInTheDocument();
    expect(screen.getByText(/HQ Riyadh Tower \(HQ-1\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clock IN' }));
    expect(await screen.findByText(/Clock IN Recorded/i)).toBeInTheDocument();

    const historyTab = await screen.findByRole('tab', { name: /Attendance History/i });
    fireEvent.mouseDown(historyTab);
    fireEvent.click(historyTab);
    expect(await screen.findByText(/Coordinates Masked/i)).toBeInTheDocument();

    const alertsTab = await screen.findByRole('tab', { name: /Alerts & Notices/i });
    fireEvent.mouseDown(alertsTab);
    fireEvent.click(alertsTab);
    expect(await screen.findByText(/Mobile Clock IN Recorded/i)).toBeInTheDocument();
    expect(await screen.findByText(/Q4 Compliance Reminder/i)).toBeInTheDocument();

    const adminTab = await screen.findByRole('tab', { name: /Sites & Privacy/i });
    fireEvent.mouseDown(adminTab);
    fireEvent.click(adminTab);
    expect(
      await screen.findByText(/Continuous Background Tracking: Prohibited \(Enforced\)/i),
    ).toBeInTheDocument();
  });

  it('renders Phase 7 Payroll Prep, Reports catalog/preview, Integrations, and Paid WhatsApp notice', async () => {
    installAuthenticatedMocks();
    const testRouter = createTimeOSRouter(
      createMemoryHistory({ initialEntries: ['/payroll'] }),
    );
    render(<App routerInstance={testRouter} />);

    expect(
      await screen.findByRole('heading', { name: 'Payroll Preparation' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/not a certified Saudi labor, GOSI, tax, or Wage Protection System/i),
    ).toBeInTheDocument();
    expect(await screen.findByText(/E1001 · Ada Lovelace/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lock Period' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reports' }));
    expect(
      await screen.findByRole('heading', { name: 'Reports & Exports' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Daily Attendance Report')).toBeInTheDocument();
    expect(screen.getByText('Payroll Preparation Summary')).toBeInTheDocument();
    const previewBtns = screen.getAllByRole('button', { name: 'Preview' });
    fireEvent.click(previewBtns[0]!);
    expect(await screen.findByText(/Preview: Daily Attendance Report/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Integrations' }));
    expect(
      await screen.findByRole('heading', { name: 'Integrations, Webhooks & Notifications' }),
    ).toBeInTheDocument();
    const providersTab = await screen.findByRole('tab', { name: /Providers & WhatsApp/i });
    fireEvent.mouseDown(providersTab);
    fireEvent.click(providersTab);
    const whatsappNotices = await screen.findAllByText(
      /WhatsApp Business requires a separate paid third-party/i,
    );
    expect(whatsappNotices.length).toBeGreaterThan(0);
    expect(screen.getByText('Paid External Provider')).toBeInTheDocument();
  });

  it('renders Phase 8 Workforce Intelligence, analytics, anomalies, doc expiry, AI assistant, and Reports AI Summary', async () => {
    installAuthenticatedMocks();
    const testRouter = createTimeOSRouter(
      createMemoryHistory({ initialEntries: ['/intelligence'] }),
    );
    render(<App routerInstance={testRouter} />);

    expect(
      await screen.findByRole('heading', { name: 'Workforce Intelligence & AI Assistant' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/Deterministic business rules remain the sole authority/i),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Jeddah Hub \(JED\)/)).toBeInTheDocument();
    expect(await screen.findByText(/Advisory Prediction \/ Recommendation/i)).toBeInTheDocument();

    const anomaliesTab = await screen.findByRole('tab', { name: /Anomalies & Alerts/i });
    fireEvent.mouseDown(anomaliesTab);
    fireEvent.click(anomaliesTab);
    expect(
      await screen.findByText(/Repeated missed punches: E1001 \(Ada Lovelace\)/),
    ).toBeInTheDocument();

    const docsTab = await screen.findByRole('tab', { name: /Document Expiry/i });
    fireEvent.mouseDown(docsTab);
    fireEvent.click(docsTab);
    expect(await screen.findByText(/Work Permit 2026/)).toBeInTheDocument();

    const assistantTab = await screen.findByRole('tab', { name: /AI Assistant/i });
    fireEvent.mouseDown(assistantTab);
    fireEvent.click(assistantTab);
    fireEvent.click(
      await screen.findByRole('button', {
        name: /Which branch had the highest absenteeism this month\?/i,
      }),
    );
    expect(
      await screen.findByText(/Highest absenteeism branch: Jeddah Hub \(JED\) at 17\.5%/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reports' }));
    expect(await screen.findByRole('heading', { name: 'Reports & Exports' })).toBeInTheDocument();
    const aiSummaryBtns = await screen.findAllByRole('button', { name: /AI Summary/i });
    fireEvent.click(aiSummaryBtns[0]!);
    expect(
      await screen.findByText(/Daily Attendance Report covers 1 scoped row under deterministic fallback/i),
    ).toBeInTheDocument();
  });

  it('renders Phase 9 customer Subscription & Support tab and Platform Owner SaaS Console', async () => {
    installAuthenticatedMocks({ isPlatformAdmin: true });
    const testRouter = createTimeOSRouter(
      createMemoryHistory({ initialEntries: ['/settings'] }),
    );
    render(<App routerInstance={testRouter} />);

    expect(
      await screen.findByRole('heading', { name: 'Settings' }),
    ).toBeInTheDocument();
    const subTab = await screen.findByRole('tab', { name: /Subscription & Support/i });
    fireEvent.mouseDown(subTab);
    fireEvent.click(subTab);
    expect(await screen.findByText(/Plan: Trial \(trial\)/i)).toBeInTheDocument();
    expect(await screen.findByText('4 / 25')).toBeInTheDocument();
    expect(
      screen.getByText(/Platform owners cannot view or modify organization settings/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Platform Console' }));
    expect(
      await screen.findByRole('heading', { name: 'Platform Owner SaaS Console' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/Platform owners never receive unrestricted access to customer biometric records/i),
    ).toBeInTheDocument();
    expect(await screen.findByText('Pending Co')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Manage Period' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy Login Link' })).toBeInTheDocument();
    expect(screen.getByText('pending-cr.pdf (2 KB)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Register New Client/i }));
    expect(
      await screen.findByRole('heading', {
        name: /Register New Client Organization & Compliance Vault/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Company Logo \(PNG, JPG, WebP/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Commercial Registration \(CR\) \(PDF\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/VAT Certificate \(PDF\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/National Address \(PDF\)/i)).toBeInTheDocument();

    const usersTab = await screen.findByRole('tab', { name: /Registered Users/i });
    fireEvent.mouseDown(usersTab);
    fireEvent.click(usersTab);
    expect(await screen.findByText('ops@pending.test')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send Password Reset/i })).toBeInTheDocument();

    const plansTab = await screen.findByRole('tab', { name: /Subscription Plans/i });
    fireEvent.mouseDown(plansTab);
    fireEvent.click(plansTab);
    expect(
      await screen.findByRole('heading', { name: 'Create Configurable Subscription Plan' }),
    ).toBeInTheDocument();
  });

  it('displays client company logo on branded login page from ?org slug', async () => {
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue({
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        signOut: vi.fn().mockResolvedValue({ error: null }),
      },
    } as never);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/v1/auth/branding?slug=acme-corp')) {
          return new Response(
            JSON.stringify({
              found: true,
              branding: {
                name: 'Acme Corp',
                slug: 'acme-corp',
                logoUrl: 'https://cdn.example.test/acme-logo.png',
              },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ found: false, branding: null }), { status: 200 });
      }),
    );

    const loginRouter = createTimeOSRouter(
      createMemoryHistory({ initialEntries: ['/login?org=acme-corp'] }),
    );
    render(<App routerInstance={loginRouter} />);

    const loginLogoImgs = await screen.findAllByAltText('Acme Corp logo');
    expect(loginLogoImgs.length).toBeGreaterThan(0);
    expect(loginLogoImgs[0]).toHaveAttribute('src', 'https://cdn.example.test/acme-logo.png');
  });

  it('displays company logo in AppShell and allows logo upload/removal in Settings', async () => {
    installAuthenticatedMocks({
      isPlatformAdmin: true,
      organizationLogoUrl: 'https://cdn.example.test/acme-logo.png',
    });

    const appRouter = createTimeOSRouter(
      createMemoryHistory({ initialEntries: ['/settings'] }),
    );
    render(<App routerInstance={appRouter} />);

    expect((await screen.findAllByAltText('Acme Corp logo')).length).toBeGreaterThan(0);

    const orgTab = await screen.findByRole('tab', { name: /Organization & Structure/i });
    fireEvent.mouseDown(orgTab);
    fireEvent.click(orgTab);
    expect(
      await screen.findByRole('heading', { name: /Company Logo & Login Branding/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Edit \/ Replace Logo/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Remove Logo/i })).toBeInTheDocument();
  });
});
