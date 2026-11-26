# Changelog

All notable changes to TimeOS are documented here.

## [1.0.0] - 2026-11-25

### Added & Hardened (Phase 10 — Production-Readiness Audit, Security Hardening & Hybrid Cloud Deliverables)
- Consolidated encryption secret resolution into `apps/api/src/common/security/encryption-key.helper.ts` (`resolveServerEncryptionKey`, `assertProductionRuntimeConfig`), removing hardcoded dev fallback key paths from `AiProviderService`, `WebhookDispatcherService`, `IntegrationsService`, and `NotificationsService`, and added fail-closed `NODE_ENV=production` startup guards across `apps/api`, `apps/adms-gateway`, and `apps/worker`
- Added shared `SlidingWindowRateLimiter` in `@timeos/shared`, `createApiRateLimitMiddleware` (`X-RateLimit-*`, `Retry-After`) and explicit payload limits (`4mb` JSON / `1mb` form via native `NestExpressApplication.useBodyParser()`) in `apps/api/src/main.ts`, `x-api-key` CORS header allowlisting, production debug/Swagger disabling, and disabled `"incremental": true` conflict with `deleteOutDir` in `apps/api/tsconfig.json`
- Hardened `apps/api/src/employees/spreadsheet-parser.ts` XLSX ZIP entry/byte caps (`MAX_ZIP_ENTRIES = 64`, `MAX_TOTAL_XML_BYTES = 16 MiB`), disabled production JS source maps in `apps/web/vite.config.ts`, and added Hostinger SPA rewrite + security/cache headers in `apps/web/public/.htaccess`
- Added multi-stage non-root Dockerfiles (`docker/api.Dockerfile`, `docker/adms-gateway.Dockerfile`, `docker/worker.Dockerfile`), production TLS 1.2/1.3 Nginx config (`docker/nginx/adms-gateway.prod.conf`), `docker/docker-compose.prod.yml`, non-secret `.env.example` / `docker/.env.prod.example` templates, and operational scripts (`scripts/backup-supabase.sh`, `restore-supabase.sh`, `migrate-supabase.sh`, `rollback-release.sh`, `smoke-test-deployed.mjs`)
- Added Phase 10 test suites (`apps/api/src/common/security/encryption-key.helper.spec.ts`, `rate-limit.middleware.spec.ts`, `production-audit.spec.ts`, `apps/adms-gateway/src/load.spec.ts`) and published final [PRODUCTION_READINESS_REPORT.md](./PRODUCTION_READINESS_REPORT.md); verified **111** unit tests, **14** API HTTP E2E tests, **3** Playwright E2E tests, fail-closed prod checks, and local compiled-dist smoke verification

## [0.10.0] - 2026-11-25

### Added (Phase 9 Complete — Commercial Multi-Tenant SaaS Administration & Platform Owner Console)
- Created 2 Supabase PostgreSQL migrations (`202611250020`–`202611250021`) adding `organization_usage_snapshots`, immutable `platform_audit_logs` (`platform_audit_logs_immutable_guard`), and `platform_support_access_grants` (`76` total RLS-enabled `public` tables), extending `organizations`, `subscription_plans`, and `organization_subscriptions`, adding `register_organization_pending` RPC, and removing unrestricted `is_platform_admin()` read bypasses from customer employee/biometric/attendance tables
- Added Phase 9 SaaS lifecycle, quota, module entitlement, explicit support grant, and privacy-preserving health types plus `evaluateSubscriptionStatus`, `checkResourceQuota`, `normalizeOrganizationModules`, and `isPlatformModuleEnabled` helpers in `@timeos/shared`, and Zod schemas in `@timeos/validation`
- Built `PlatformAdminGuard`, global `SubscriptionEnforcementService` (`SubscriptionsModule`), and `PlatformModule` (`PlatformController` & `PlatformService` under `/api/v1/platform/*`), enforcing suspended/expired/pending-approval blocks across `OrganizationGuard` & `ApiKeyAuthGuard` (`x-api-key`), enforcing employee/device/branch quotas and module feature access on the backend, and requiring active customer support grants (`platform_support_access_grants`) before inspecting or updating customer settings
- Added pending registration, customer subscription quota & support grant endpoints in `OrganizationsModule`, built `/platform` (`PlatformConsolePage`) and `Subscription & Support` controls on `SettingsPage` plus `Submit for Approval` on `OnboardingPage`, and verified across `99` unit tests, `14` API HTTP E2E tests, and `3` Playwright E2E tests

## [0.9.0] - 2026-11-25

### Added (Phase 8 Complete — Advanced Workforce Intelligence & Permission-Filtered AI Assistant)
- Created 2 Supabase PostgreSQL migrations (`202611250018`–`202611250019`) adding 4 RLS-enabled Phase 8 tables (`ai_provider_configs`, `workforce_insights`, `ai_assistant_sessions`, `ai_assistant_messages` — `73` total RLS tables) and updated `@timeos/database` generated TypeScript types
- Added Phase 8 deterministic workforce analytics & anomaly engine (`detectAttendanceAndPunchAnomalies`, `detectDuplicateIdentities`, `detectSuspiciousLocationPatterns`, `evaluateDocumentExpiryReminders`, `computeWorkforceAnalytics`, `parseWorkforceQuestionIntent`) plus governance notices (`AI_NON_ALTERATION_NOTICE`, `AI_PREDICTION_LABEL`) in `@timeos/shared`, and Zod schemas in `@timeos/validation`
- Built NestJS `IntelligenceModule` (`AiProviderService`, `IntelligenceService`, `IntelligenceController`) supporting replaceable model providers (`deterministic_fallback` default, free local `ollama_local`, and HTTPS `openai_compatible` with AES-256-GCM encrypted secrets), strict permission/branch/self-service server-side scoping (never exposing raw SQL), natural-language Q&A, document expiry notification dispatch, and executive report summarization across all 13 TimeOS reports
- Built Phase 8 Web UI (`/intelligence` `IntelligencePage` with Analytics & Branches, Anomalies & Alerts, Document Expiry, AI Assistant, and AI Provider tabs, plus `AI Summary` report synthesis on `/reports` `ReportsPage`) and verified across unit (`93`), API HTTP E2E (`13`), and Playwright E2E (`3`) test suites

## [0.8.0] - 2026-11-25

### Added (Phase 7 Complete — Payroll Preparation, 13 Reports, Integrations & Notifications)
- Created 2 Supabase PostgreSQL migrations (`202611250016`–`202611250017`) adding 11 RLS-enabled tables (`payroll_policies`, `payroll_periods`, `payroll_summaries`, `report_export_jobs`, `integration_api_keys`, `webhook_subscriptions`, `integration_logs`, `notification_provider_configs`, `notification_templates`, `notification_preferences`, `notification_deliveries` — `69` total RLS tables) and locked-period immutability triggers (`payroll_periods_lock_guard`, `payroll_summaries_lock_guard`)
- Added Phase 7 shared payroll calculator (`computePayrollSummaryForEmployee`), compliance/billing constants (`PAYROLL_COMPLIANCE_DISCLAIMER`, `WHATSAPP_PROVIDER_COST_NOTICE`), types in `@timeos/shared`, and Zod validation schemas in `@timeos/validation`
- Built NestJS `PayrollModule`, `ReportsModule` (all 13 attendance, roster, leave, device health & payroll summary reports plus dependency-free binary OOXML `.xlsx`, multi-page `%PDF-1.4`, and CSV injection-safe exporters), `NotificationsModule` (abstracted In-App, Email, Push, and explicit paid-provider WhatsApp Business adapters, templates, preferences), and `IntegrationsModule` (`x-api-key` external REST surface for employee import/attendance/payroll export, SHA-256 scoped keys, HMAC-SHA256 webhooks with exponential retry tracking & logs)
- Added Phase 7 Web UI views (`/payroll` `PayrollPage`, upgraded `/reports` `ReportsPage` with all 13 reports & Excel/PDF downloads, `/integrations` `IntegrationsPage` for API keys, webhooks, paid WhatsApp disclosure & notification templates/preferences) plus Jest, HTTP E2E, Vitest, and Playwright E2E suites

## [0.7.0] - 2026-11-25

### Added (Phase 6 Complete — Mobile Attendance & Location Intelligence)
- Created 2 Supabase PostgreSQL migrations (`202611250014`–`202611250015`) extending `locations` for circular geofences & project sites and adding 6 RLS-enabled Phase 6 tables (`employee_authorized_locations`, `mobile_devices`, `mobile_sessions`, `mobile_attendance_events`, `mobile_privacy_settings`, `mobile_notifications`) plus `mobile_att_events_immutable_guard` timestamp-tamper trigger (`58` total RLS tables)
- Added Phase 6 types, `GPS_IDENTITY_DISCLAIMER`, Haversine distance calculator, and `evaluateCircularGeofence` engine (`verified`, `outside-geofence`, `inaccurate-location`, `unverified`) in `@timeos/shared`, plus Zod schemas in `@timeos/validation`
- Built NestJS `MobileModule` (`MobileController`, `MobileService`) exposing 15 endpoints under `/api/v1/mobile/*` for circular geofencing, multi-site authorization, device/session registration & revocation, online/offline idempotent batch punch sync integrated into `attendance_events`, role-based coordinate masking, retention purge, and notifications
- Built mobile-first PWA (`apps/web` `/mobile`, `manifest.webmanifest`, `sw.js`, `icon.svg`, `offline-queue.ts` IndexedDB queue with client UUIDs & immutable capture timestamps, `MobilePage.tsx`, `MobileAdminTab.tsx`, `MobileRequestsTab.tsx`, `MobileAlertsTab.tsx`, `MobileDeviceTab.tsx`) with on-demand GPS only, optional photo verification, offline/background sync, leave/OT requests, alerts, and admin geofence/privacy controls

## [0.6.0] - 2026-11-25

### Added (Phase 5 Complete — HR & Workforce Management)
- Applied 2 Supabase PostgreSQL migrations (`202611250012`–`202611250013`) creating all 13 Phase 5 workforce tables (`shift_templates`, `shift_patterns`, `roster_entries`, `roster_history`, `shift_swap_requests`, `leave_types`, `leave_balances`, `leave_accrual_logs`, `leave_requests`, `overtime_rules`, `overtime_requests`, `holidays`, `announcements`), covering FK indexes, and least-privilege RLS policies (`52` RLS-enabled `public` tables total)
- Added zero-dependency OOXML `.xlsx` + CSV parser (`node:zlib`) in `apps/api/src/employees/spreadsheet-parser.ts`, CSV import template download (`GET /api/v1/employees/import/template`), dry-run bulk import (`POST /api/v1/employees/import`), and employee document CRUD with automatic expiry status (`valid` / `expiring_soon` / `expired`)
- Built NestJS `WorkforceModule` (`RosterService`, `LeaveOvertimeService`, `WorkforceController`) covering shift templates, rotational patterns, bulk assignment with conflict detection (`insufficient_rest`, `leave_conflict`, `understaffed`), append-only roster history, peer+manager shift swaps, leave balances/accruals/multi-step approvals, overtime variance reports, multi-scope holidays, announcements, and ESS overview
- Added Phase 5 HR & ESS UI (`EmployeesPage` manager/timezone/documents/bulk-import, `ShiftsPage` roster & swap workflows, `/leave-overtime` `WorkforceLeavePage`, and `/self-service` `SelfServicePage`) plus HTTP tenant-isolation E2E, Vitest, and Playwright coverage

## [0.5.0] - 2026-11-25

### Added (Phase 4 Complete — Deterministic Attendance Calculation Engine)
- Applied 2 Supabase PostgreSQL migrations (`202611250010`–`202611250011`) creating all 7 Phase 4 attendance tables (`attendance_rule_sets`, `attendance_calculation_runs`, `attendance_events`, `attendance_daily_summaries`, `attendance_segments`, `attendance_exceptions`, `attendance_adjustments`), immutability triggers (`attendance_events_immutable_guard`, `device_raw_transactions_immutable_guard`), covering FK indexes, `is_self_employee` self-service helper, and strict RLS/least-privilege grants
- Implemented modular, pure deterministic `@timeos/attendance-engine` covering DST-aware employee timezone math, raw punch normalization & rapid duplicate detection, employee mapping, configurable IN/OUT classification without blind earliest/latest assumptions, overnight cross-midnight shift pairing, fixed/flexible/rotational/split/multiple shifts, grace periods, rounding, break auto-deduction, overtime, public holidays, weekly offs, separate HR adjustments, and SHA-256 input/output reproducibility digests
- Shared `SupabaseAttendanceStore` (`@timeos/attendance-engine`) integrated across `apps/worker` (raw punch sweep + BullMQ queue processor) and NestJS `AttendanceModule` (`apps/api`)
- Added `/api/v1/attendance/*` endpoints for rule set CRUD, daily summary & segment inspection, immutable events, exceptions, calculation runs, auditable adjustment creation/review/revert, and on-demand recalculation
- Wired `AttendanceRecordsPage`, `ShiftsPage` rule policies, and `DashboardPage` open exception metrics in `apps/web`

## [0.4.0] - 2026-11-25

### Added (Phase 3 Complete — ZKTeco Device Integration Infrastructure)
- Applied 3 Supabase PostgreSQL migrations (`202611250007`–`202611250009`) creating all 11 device infrastructure tables (`device_models`, `devices`, `device_capabilities`, `device_credentials`, `device_heartbeats`, `device_sync_jobs`, `device_sync_logs`, `device_employee_mappings`, `device_raw_transactions`, `device_commands`, `device_command_results`), globally unique hardware serials, least-privilege grants, and RLS policies
- Implemented modular `@timeos/device-adapters` with documented `ZktecoAdmsAdapter` (`/iclock/cdata`, `/iclock/registry`, `/iclock/getrequest`, `/iclock/devicecmd`), `TcpSiteConnectorAdapter` (outbound HTTPS bridge keeping TCP 4370 closed publicly), `convertDeviceTimestampToUtc`, SHA-256/MD5/AES-256-GCM credential helpers, compatibility matrix, and Phase 3 biometric template transfer guardrails
- Built persistent `apps/adms-gateway` HTTP receiver (rate limiting, per-device authentication, replay timestamp/nonce protection, idempotent `device_raw_transactions` ingestion preserving legitimate repeated punches, outbound command queue dispatch, and stale offline monitor) backed by `SupabaseGatewayRepository`
- Added NestJS `DevicesModule` (`DevicesController` & `AttendanceFeedController`) in `apps/api` for model compatibility queries, device registration & one-time credential issuance, credential rotation, heartbeat/log telemetry, outbound command queuing, `USERINFO` employee sync, and raw attendance feeds
- Built `apps/device-simulator` (`AdmsDeviceSimulator`) and verified the full 10-scenario ADMS integration test suite + live Supabase SQL RLS & immutability assertions
- Wired `DevicesPage`, `LiveAttendancePage`, and `DashboardPage` telemetry in `apps/web`

## [0.3.0] - 2026-11-25

### Added (Phase 2 Complete — Multi-Tenant SaaS Database & Authentication)
- Applied 6 Supabase PostgreSQL migrations (`202611250001`..`202611250006`) implementing all 20 core multi-tenant tables + `organization_invitations`, 9 system roles, 18 permissions, 4 subscription plans, 19 covering FK indexes, and `on_auth_user_created` sync trigger
- Enabled PostgreSQL RLS across all 21 exposed `public` tables backed by `private.is_org_member`, `private.has_org_permission`, `private.can_access_branch`, and `private.is_platform_admin`
- Added atomic onboarding & company-switching RPCs: `create_organization_with_owner`, `accept_organization_invitation`, and `switch_active_organization`
- Generated typed Supabase schema (`packages/database/src/types.ts`), added stateless `createSupabaseServerClient` (`@timeos/database`), expanded `@timeos/shared` & `@timeos/validation` Phase 2 schemas, and implemented local-dev-only `packages/database/src/seed.ts`
- Implemented NestJS `SupabaseModule`, `AuthModule`, `AuditModule`, `OrganizationsModule`, `AccessModule`, and `EmployeesModule` with JWT verification, server-side membership checks, `403 ORGANIZATION_ISOLATION` guardrails, and permission decorators
- Integrated real Supabase Auth, registration, password recovery/reset, invitation acceptance, organization onboarding, live company switcher, branch scope selector, employee directory CRUD, RBAC member management, and audit log viewer in `apps/web`
- Verified live Supabase RLS isolation + branch-scope policies + NestJS HTTP `tenant-isolation.e2e-spec.ts` + Vitest + Playwright Chromium suites

## [0.2.0] - 2026-11-25

### Added (Phase 1 Complete)
- `shadcn/ui` configuration (`apps/web/components.json`), CSS tokens, and `Plus Jakarta Sans` + `JetBrains Mono` typography
- Complete `@timeos/ui` component library: `GlassCard`, `GlassPanel`, `GlassMetricCard`, `GlassModal`, `GlassDropdown`, `GlassSidebar`, `GlassHeader`, `DataTable`, `FilterBar`, `SearchInput`, `StatusIndicator`, `DeviceStatusCard`, `AttendanceTimeline`, `EmptyState`, `LoadingState`, `ErrorState`, `ConfirmationDialog`, plus `Button`, `Badge`, `Input`, `Label`, `Separator`, `Tabs`
- Responsive glassmorphism `AppShell` with collapsible sidebar, mobile drawer, company/branch selectors, `⌘K` global search, notifications popover, theme selector, and profile menu
- 9 initial routes via TanStack Router: `/login`, `/dashboard`, `/employees`, `/devices`, `/live-attendance`, `/attendance-records`, `/shifts`, `/reports`, `/settings`
- Playwright Chromium E2E smoke suite verifying all 9 routes, theme switching, responsive mobile navigation, and zero console/page errors
- Local development `docker/docker-compose.yml` and `docker/nginx/adms-gateway.conf`

## [0.1.1] - 2026-11-25

### Changed
- Redesigned cloud architecture for split deployment: **Hostinger Business** (`apps/web` + `apps/api`), **AWS EC2** (Nginx TLS + `apps/adms-gateway` + `apps/worker` + private Redis), and **Supabase** (PostgreSQL + RLS + Auth)
- Added `apps/adms-gateway` service skeleton for the AWS EC2 ZKTeco ADMS Gateway
- Removed local Redis/BullMQ coupling from `apps/api` (`package.json`, `.env.example`) for Hostinger Business compatibility
- Standardized shared types (`@timeos/shared`), validation schemas (`@timeos/validation`), and `DATABASE_SCHEMA.md` from `tenant_id` to `organization_id` / `organizations` per `docs/timeosplan.txt`
- Aligned `DEVELOPMENT_ROADMAP.md` and `DEVELOPMENT_STATUS.md` with the 10-phase master plan

## [0.1.0] - 2026-11-24

### Added
- Initial monorepo setup with pnpm workspaces
- React 19 + Vite + TailwindCSS frontend scaffold
- NestJS backend with health check endpoint
- Worker and device simulator app stubs
- Shared types package, validation package, UI component library, and database client stub
- Glassmorphism design system with light/dark themes and ThemeProvider
- Initial project documentation suite
