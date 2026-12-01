import { describe, it, expect } from 'vitest';
import {
  loginSchema,
  registerSchema,
  createOrganizationSchema,
  registerDeviceSchema,
  deviceAttendanceEventSchema,
  attendanceQuerySchema,
} from '../index';

describe('@timeos/validation', () => {
  it('validates login input', () => {
    const valid = loginSchema.safeParse({
      email: 'admin@acme.com',
      password: 'Password123!',
      organizationSlug: 'acme-corp',
    });
    expect(valid.success).toBe(true);

    const invalid = loginSchema.safeParse({
      email: 'not-an-email',
      password: '123',
    });
    expect(invalid.success).toBe(false);
  });

  it('validates strong registration password policy', () => {
    const weak = registerSchema.safeParse({
      email: 'user@acme.com',
      password: 'password123',
      firstName: 'Ada',
      lastName: 'Lovelace',
      organizationName: 'Acme Corp',
    });
    expect(weak.success).toBe(false);

    const strong = registerSchema.safeParse({
      email: 'user@acme.com',
      password: 'Password123!',
      firstName: 'Ada',
      lastName: 'Lovelace',
      organizationName: 'Acme Corp',
    });
    expect(strong.success).toBe(true);
  });

  it('validates organization slug rules', () => {
    expect(
      createOrganizationSchema.safeParse({ name: 'Acme', slug: 'acme-hq' }).success,
    ).toBe(true);
    expect(
      createOrganizationSchema.safeParse({ name: 'Acme', slug: 'Acme_HQ' }).success,
    ).toBe(false);
  });

  it('validates device registration and attendance events', () => {
    expect(
      registerDeviceSchema.safeParse({
        serialNumber: 'ZK-001',
        name: 'Main Gate',
        type: 'multi_biometric',
        protocol: 'adms_push',
        model: 'SpeedFace-V5L',
      }).success,
    ).toBe(true);

    const event = deviceAttendanceEventSchema.parse({
      serialNumber: 'ZK-001',
      employeeCode: 'E1001',
      punchTime: '2026-11-25T08:00:00Z',
    });
    expect(event.direction).toBe('in');
    expect(event.punchTime).toBeInstanceOf(Date);
  });

  it('rejects attendance query where startDate > endDate', () => {
    const res = attendanceQuerySchema.safeParse({
      startDate: '2026-11-10',
      endDate: '2026-11-01',
    });
    expect(res.success).toBe(false);
  });

  it('validates Phase 2 invitation, org switch, profile, and site schemas', async () => {
    const mod = await import('../index');
    expect(
      mod.forgotPasswordSchema.safeParse({ email: 'user@acme.com' }).success,
    ).toBe(true);
    expect(
      mod.resetPasswordSchema.safeParse({
        newPassword: 'Password123!',
        confirmPassword: 'Password123!',
      }).success,
    ).toBe(true);
    expect(
      mod.resetPasswordSchema.safeParse({
        newPassword: 'Password123!',
        confirmPassword: 'Different123!',
      }).success,
    ).toBe(false);
    expect(
      mod.switchOrganizationSchema.safeParse({
        organizationId: '11111111-1111-4111-8111-111111111111',
      }).success,
    ).toBe(true);
    expect(
      mod.createInvitationSchema.safeParse({
        email: 'invitee@acme.com',
        roleCode: 'hr_manager',
        branchIds: ['22222222-2222-4222-8222-222222222222'],
      }).success,
    ).toBe(true);
    expect(
      mod.acceptInvitationSchema.safeParse({
        token: 'abcdef0123456789abcdef0123456789',
      }).success,
    ).toBe(true);
    expect(
      mod.createLocationSchema.safeParse({
        branchId: '22222222-2222-4222-8222-222222222222',
        name: 'North Gate',
        code: 'NG-01',
        geofenceRadiusMeters: 150,
      }).success,
    ).toBe(true);
    expect(
      mod.createCostCenterSchema.safeParse({
        name: 'Engineering Ops',
        code: 'CC-ENG',
      }).success,
    ).toBe(true);
  });

  it('validates Phase 4 rule set, recalculation, and adjustment schemas', async () => {
    const mod = await import('../index');

    expect(
      mod.createAttendanceRuleSetSchema.safeParse({
        name: 'HQ Standard Fixed',
        code: 'HQ-FIXED-9TO5',
        scopeType: 'organization',
        shiftType: 'fixed',
        lateGraceMinutes: 15,
        earlyLeaveGraceMinutes: 10,
        roundingMode: 'nearest',
        roundingIntervalMinutes: 15,
        weeklyOffDays: [5, 6],
        scheduleBlocks: [
          {
            label: 'Day Shift',
            startTime: '09:00',
            endTime: '17:00',
            isOvernight: false,
            targetMinutes: 480,
          },
        ],
      }).success,
    ).toBe(true);

    // Branch scope missing branchId fails
    expect(
      mod.createAttendanceRuleSetSchema.safeParse({
        name: 'Missing Branch',
        code: 'BAD-BRANCH',
        scopeType: 'branch',
        shiftType: 'fixed',
        scheduleBlocks: [{ label: 'Day', startTime: '09:00', endTime: '17:00', isOvernight: false }],
      }).success,
    ).toBe(false);

    expect(
      mod.recalculateAttendanceSchema.safeParse({
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      }).success,
    ).toBe(true);

    expect(
      mod.recalculateAttendanceSchema.safeParse({
        startDate: '2026-11-30',
        endDate: '2026-11-01',
      }).success,
    ).toBe(false);

    expect(
      mod.createAttendanceAdjustmentSchema.safeParse({
        employeeId: '11111111-1111-4111-8111-111111111111',
        workDate: '2026-11-25',
        adjustmentType: 'reclassify_punch',
        reason: 'Employee tapped check-in key instead of check-out at gate',
        adjustmentPayload: { newDirection: 'out' },
      }).success,
    ).toBe(true);
  });

  it('validates Phase 5 employee import, roster swap, leave, overtime, and holiday schemas', async () => {
    const mod = await import('../index');

    expect(
      mod.bulkImportEmployeesSchema.safeParse({
        dryRun: true,
        fileType: 'csv',
        csvText: 'employeeCode,firstName,lastName\nE101,Nadia,Ali',
      }).success,
    ).toBe(true);

    expect(
      mod.createShiftTemplateSchema.safeParse({
        name: 'Morning Control',
        code: 'SHIFT-AM',
        startTime: '08:00',
        endTime: '16:00',
        minStaffCount: 3,
      }).success,
    ).toBe(true);

    expect(
      mod.createLeaveRequestSchema.safeParse({
        leaveTypeId: '11111111-1111-4111-8111-111111111111',
        startDate: '2026-12-01',
        endDate: '2026-12-03',
        reason: 'Family travel',
      }).success,
    ).toBe(true);

    // Half-day leave spanning multiple dates rejected
    expect(
      mod.createLeaveRequestSchema.safeParse({
        leaveTypeId: '11111111-1111-4111-8111-111111111111',
        startDate: '2026-12-01',
        endDate: '2026-12-02',
        isHalfDay: true,
        halfDayPeriod: 'morning',
        reason: 'Half day invalid span',
      }).success,
    ).toBe(false);

    expect(
      mod.createHolidaySchema.safeParse({
        scope: 'branch',
        holidayDate: '2026-12-18',
        name: 'Branch Foundation Holiday',
      }).success,
    ).toBe(false);
  });

  it('validates Phase 6 mobile geofencing, offline batch sync, and privacy schemas', async () => {
    const mod = await import('../index');

    expect(
      mod.createWorkLocationSchema.safeParse({
        branchId: '11111111-1111-4111-8111-111111111111',
        name: 'Metro Project Site A',
        code: 'SITE-METRO-A',
        latitude: 24.7136,
        longitude: 46.6753,
        geofenceRadiusMeters: 200,
        isProjectSite: true,
        projectCode: 'PRJ-2026-01',
      }).success,
    ).toBe(true);

    expect(
      mod.submitMobilePunchSchema.safeParse({
        clientEventId: '22222222-2222-4222-8222-222222222222',
        punchType: 'clock_in',
        occurredAtUtc: '2026-11-25T06:00:00.000Z',
        syncedAtUtc: '2026-11-25T06:12:00.000Z',
        isOfflineQueued: true,
        latitude: 24.7136,
        longitude: 46.6753,
        gpsAccuracyMeters: 15,
      }).success,
    ).toBe(true);

    // Non-image photo URLs must be rejected
    expect(
      mod.submitMobilePunchSchema.safeParse({
        clientEventId: '22222222-2222-4222-8222-222222222222',
        punchType: 'clock_out',
        occurredAtUtc: '2026-11-25T14:00:00.000Z',
        photoDataUrl: 'https://evil.example/payload.svg',
      }).success,
    ).toBe(false);
  });

  it('validates Phase 7 payroll period, 13 report types, webhook HTTPS rule, and notification templates', async () => {
    const mod = await import('../index');

    expect(
      mod.createPayrollPeriodSchema.safeParse({
        periodCode: 'PAY-2026-11',
        label: 'November 2026 Monthly Prep',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      }).success,
    ).toBe(true);

    expect(
      mod.createPayrollPeriodSchema.safeParse({
        periodCode: 'PAY-BAD',
        label: 'Invalid Range',
        startDate: '2026-11-30',
        endDate: '2026-11-01',
      }).success,
    ).toBe(false);

    expect(mod.REPORT_TYPES_ENUM).toHaveLength(13);
    expect(
      mod.generateReportSchema.safeParse({
        reportType: 'payroll_summary',
        format: 'xlsx',
        payrollPeriodId: '11111111-1111-4111-8111-111111111111',
      }).success,
    ).toBe(true);

    expect(
      mod.createWebhookSubscriptionSchema.safeParse({
        name: 'ERP Sync Hook',
        targetUrl: 'https://erp.example.com/webhooks/timeos',
        events: ['payroll.locked', 'attendance.calculated'],
        maxRetries: 5,
      }).success,
    ).toBe(true);

    // Non-HTTPS external webhook rejected
    expect(
      mod.createWebhookSubscriptionSchema.safeParse({
        name: 'Insecure Hook',
        targetUrl: 'http://erp.example.com/hook',
        events: ['payroll.locked'],
      }).success,
    ).toBe(false);

    expect(
      mod.updateNotificationProviderSchema.safeParse({
        providerName: 'meta_cloud_api',
        isEnabled: true,
        endpointUrl: 'https://graph.facebook.com/v20.0/12345/messages',
        acknowledgePaidExternalProvider: true,
      }).success,
    ).toBe(true);
  });

  it('validates Phase 8 replaceable AI provider, scan, reminders, and assistant query schemas', async () => {
    const mod = await import('../index');

    expect(
      mod.updateAiProviderConfigSchema.safeParse({
        providerKind: 'ollama_local',
        displayName: 'Local Free Ollama',
        modelName: 'llama3.2:3b',
        endpointUrl: 'http://127.0.0.1:11434',
        useDeterministicFallback: true,
      }).success,
    ).toBe(true);

    // External OpenAI-compatible provider must use HTTPS
    expect(
      mod.updateAiProviderConfigSchema.safeParse({
        providerKind: 'openai_compatible',
        displayName: 'Remote HTTP Rejected',
        modelName: 'gpt-4o-mini',
        endpointUrl: 'http://api.example.com/v1',
      }).success,
    ).toBe(false);

    expect(
      mod.askAiAssistantSchema.safeParse({
        question: 'Which branch had the highest absenteeism this month?',
      }).success,
    ).toBe(true);

    expect(
      mod.runIntelligenceScanSchema.safeParse({
        startDate: '2026-11-30',
        endDate: '2026-11-01',
      }).success,
    ).toBe(false);

    expect(
      mod.sendDocumentRemindersSchema.safeParse({
        horizonDays: 30,
        channels: ['in_app'],
      }).success,
    ).toBe(true);
  });

  it('validates Phase 9 configurable SaaS plan, org pending registration, support grants, and suspension schemas', async () => {
    const mod = await import('../index');

    expect(
      mod.createSubscriptionPlanSchema.safeParse({
        code: 'growth_plus',
        name: 'Growth Plus',
        maxEmployees: 300,
        maxDevices: 30,
        maxBranches: 10,
        trialDays: 14,
        billingModel: 'per_employee',
        enabledModules: { payrollPrep: true, apiAccess: false },
      }).success,
    ).toBe(true);

    expect(
      mod.registerOrganizationPendingSchema.safeParse({
        name: 'Beta Logistics',
        slug: 'beta-logistics',
        timezone: 'Asia/Riyadh',
        planCode: 'trial',
        contactEmail: 'ops@beta.test',
      }).success,
    ).toBe(true);

    expect(
      mod.createSupportGrantSchema.safeParse({
        reason: 'Inspect timezone mismatch across branches',
        scope: 'config_read',
        durationHours: 24,
      }).success,
    ).toBe(true);

    // Reject duration > 72 hours for time-bounded support access
    expect(
      mod.createSupportGrantSchema.safeParse({
        reason: 'Too long support window',
        scope: 'config_write',
        durationHours: 120,
      }).success,
    ).toBe(false);

    expect(
      mod.suspendOrganizationSchema.safeParse({
        reason: 'Account paused per compliance request',
      }).success,
    ).toBe(true);

    expect(
      mod.platformRegisterClientSchema.safeParse({
        name: 'Crescent Manufacturing',
        slug: 'crescent-mfg',
        timezone: 'Asia/Riyadh',
        contactEmail: 'compliance@crescent.example',
        countryCode: 'SA',
        adminEmail: 'owner@crescent.example',
        adminFullName: 'Amina Al-Harbi',
        planCode: 'professional',
        subscriptionStatus: 'active',
        durationDays: 365,
      }).success,
    ).toBe(true);

    expect(
      mod.platformRegisterClientSchema.safeParse({
        name: 'Bad Dates Client',
        slug: 'bad-dates',
        adminEmail: 'owner@bad.example',
        startsAt: '2026-12-10T00:00:00.000Z',
        endsAt: '2026-12-01T00:00:00.000Z',
      }).success,
    ).toBe(false);

    expect(
      mod.uploadClientDocumentSchema.safeParse({
        documentType: 'cr',
        fileName: 'commercial-registration.pdf',
        mimeType: 'application/pdf',
        contentBase64: 'JVBERi0xLjQKJeLjz9MK',
      }).success,
    ).toBe(true);

    expect(
      mod.uploadClientDocumentSchema.safeParse({
        documentType: 'vat',
        fileName: 'vat-cert.png',
        mimeType: 'application/pdf',
        contentBase64: 'JVBERi0xLjQKJeLjz9MK',
      }).success,
    ).toBe(false);

    expect(
      mod.createEmployeeDocumentSchema.safeParse({
        documentType: 'National ID / Passport',
        title: 'National ID Copy',
        documentNumber: '1092837465',
        pdfFile: {
          fileName: 'worker-national-id.pdf',
          mimeType: 'application/pdf',
          contentBase64: 'JVBERi0xLjQKJeLjz9MK',
        },
      }).success,
    ).toBe(true);

    expect(
      mod.uploadEmployeeDocumentPdfSchema.safeParse({
        fileName: 'worker-id.jpg',
        mimeType: 'application/pdf',
        contentBase64: 'JVBERi0xLjQKJeLjz9MK',
      }).success,
    ).toBe(false);

    expect(
      mod.uploadOrganizationLogoSchema.safeParse({
        fileName: 'company-logo.png',
        mimeType: 'image/png',
        contentBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
      }).success,
    ).toBe(true);

    expect(
      mod.uploadOrganizationLogoSchema.safeParse({
        fileName: 'xss.svg',
        mimeType: 'image/svg+xml',
        contentBase64: 'PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+',
      }).success,
    ).toBe(false);

    expect(mod.publicBrandingQuerySchema.parse({ slug: '  Acme-Logistics  ' }).slug).toBe(
      'acme-logistics',
    );
    expect(mod.publicBrandingQuerySchema.safeParse({ slug: 'bad slug!' }).success).toBe(false);
  });
});
