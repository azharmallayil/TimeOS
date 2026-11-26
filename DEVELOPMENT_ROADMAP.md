# TimeOS Development Roadmap

Aligned with [docs/timeosplan.txt](./docs/timeosplan.txt) and updated for the hybrid cloud architecture:
- **Hostinger Business**: `apps/web` (React Frontend) + `apps/api` (Main Node.js/NestJS API)
- **AWS EC2**: Nginx TLS Reverse Proxy + `apps/adms-gateway` (Persistent Node.js Service) + `apps/worker` & private Redis
- **Supabase**: PostgreSQL Database + Auth + RLS + Storage

---

## Phase 1: Monorepo Foundation, Design System & Application Shell ✅
- [x] pnpm monorepo (`apps/web`, `apps/api`, `apps/adms-gateway`, `apps/worker`, `apps/device-simulator`, `packages/*`)
- [x] Strict TypeScript, Prettier, ESLint 9 flat configs, Vitest, Jest
- [x] Shared types (`organization_id` alignment) and Zod schemas (`@timeos/shared`, `@timeos/validation`)
- [x] Base Tailwind industrial glassmorphism design tokens & `ThemeProvider` (light/dark/system)
- [x] `shadcn/ui` integration (`components.json`, Radix primitives, CVA, CSS variables)
- [x] Playwright setup & browser smoke tests (`apps/web/e2e/smoke.spec.ts`)
- [x] Local development Docker Compose (`docker/docker-compose.yml`, `docker/nginx/adms-gateway.conf`)
- [x] Complete `@timeos/ui` glassmorphism component library (17+ reusable components)
- [x] Complete application shell (`apps/web`: collapsible sidebar, top nav, company & branch selectors, global search, notifications, user profile menu, theme selector)
- [x] Realistic initial page layouts (honest empty/unconnected states — no fake backend operations):
  - `Login`, `Dashboard`, `Employees`, `Devices`, `Live Attendance`, `Attendance Records`, `Shifts`, `Reports`, `Settings`
- [x] Architecture & deployment documentation aligned for Hostinger Business + AWS ADMS Gateway + Supabase
- [x] Verified lint, typecheck, unit tests, Playwright E2E smoke tests, and production build

---

## Phase 2: Multi-Tenant SaaS Database & Authentication ✅
- [x] Verify installed Supabase CLI and package versions against official documentation
- [x] Database migrations on Supabase (`organization_id` isolation across 20 core tables + `organization_invitations`):
  - `organizations`, `organization_settings`, `subscription_plans`, `organization_subscriptions`
  - `branches`, `locations`, `departments`, `cost_centers`
  - `employees`, `employee_documents`
  - `users`, `user_profiles`, `roles`, `permissions`, `role_permissions`
  - `user_organization_memberships`, `user_branch_assignments`
  - `approval_workflows`, `approval_steps`, `audit_logs`, `organization_invitations`
- [x] PostgreSQL Row Level Security (RLS) on every exposed organization-owned table + covering FK indexes
- [x] Supabase Auth integration in `apps/web` and `apps/api`: email/password login, signup, password recovery, invitation-based onboarding
- [x] Organization creation, company switching, role-based & branch-based access, employee & profile management
- [x] Server-side authorization & trusted role storage (never editable user metadata, never expose service-role keys)
- [x] Local-only seed script (`packages/database/src/seed.ts`)
- [x] Tenant isolation tests (Org A vs Org B, ID tampering prevention, branch-scope isolation) & auth tests

---

## Phase 3: ZKTeco Device Integration Infrastructure (AWS ADMS Gateway) ✅
- [x] Modular `@timeos/device-adapters` architecture based strictly on verified official ZKTeco protocol documentation
- [x] Device registry & management APIs in `apps/api` (Hostinger Business) + persistent receiver in `apps/adms-gateway` (AWS EC2)
- [x] Device database schema (11 tables):
  - `devices`, `device_models`, `device_capabilities`, `device_credentials`, `device_heartbeats`
  - `device_sync_jobs`, `device_sync_logs`, `device_raw_transactions`, `device_commands`, `device_command_results`, `device_employee_mappings`
- [x] Dedicated ADMS Attendance PUSH receiver on `apps/adms-gateway` behind AWS EC2 Nginx TLS reverse proxy:
  - Device identification, registration authorization, heartbeat, attendance ingestion, supported employee sync, status reporting & protocol acknowledgements
- [x] Separate TCP/IP adapter interface via outbound site connector / VPN (never expose TCP 4370 publicly)
- [x] Per-device credential rotation, rate limiting, replay protection, secret encryption, idempotency & deduplication preserving legitimate repeated punches
- [x] `apps/device-simulator` testing: valid connection, unknown device, invalid credentials, duplicate/delayed events, offline/online recovery, malformed payload, organization isolation
- [x] Document supported device models & limitations in `DEVICE_INTEGRATION.md`

---

## Phase 4: TimeOS Attendance Calculation Engine ✅
- [x] Frontend-independent, deterministic `@timeos/attendance-engine` executed by `apps/worker` (AWS EC2) & invoked on-demand by `apps/api`
- [x] Database schema (7 tables): `attendance_events`, `attendance_daily_summaries`, `attendance_segments`, `attendance_exceptions`, `attendance_adjustments`, `attendance_calculation_runs`, `attendance_rule_sets`
- [x] Raw punch processing, employee mapping, IN/OUT classification, multiple punches, first-in/last-out, missing punch detection, late arrival, early departure, break calculation, working hours, overtime, absence, half-day, grace periods, public holidays, weekly offs
- [x] Rule engine: fixed, flexible, rotational, overnight, multiple, and split shifts; configurable rounding; branch & employee policies
- [x] UTC storage + original device-local timestamp/offset, employee-assigned timezone, DST handling
- [x] Immutable raw events + separate auditable HR correction workflows
- [x] Comprehensive edge-case automated test suite

---

## Phase 5: HR & Workforce Management ✅
- [x] Employees: registration, employee number, department, designation, branch, location, manager, timezone, status, joining date, compliance documents with expiry badges, bulk Excel (`.xlsx`) & CSV import with dry-run preview & template download, search/filters
- [x] Shifts: templates, repeating rotational patterns, bulk assignment, shift calendar
- [x] Roster: weekly/monthly roster grid, peer+manager shift swaps, staffing conflict detection (`insufficient_rest`, `leave_conflict`, `understaffed`), append-only `roster_history`
- [x] Leave: annual/sick/emergency/unpaid & custom leave types, balances, monthly/annual/carryover accrual ledger, leave calendar, multi-level `approval_workflows` integration
- [x] Overtime: configurable overtime rules, requests, approvals, approved vs calculated overtime comparison report
- [x] Holidays: national, company, branch, and employee-specific holiday calendars
- [x] Employee Self-Service portal (`apps/web` `/self-service` + `apps/api`): monthly timesheets, shift schedule, leave balances/requests, overtime requests, attendance disputes, announcements, approval tracking

---

## Phase 6: Mobile Attendance & Location Intelligence ✅
- [x] Mobile-first PWA (`apps/web` `/mobile`, `manifest.webmanifest`, `sw.js`, `icon.svg`): employee mobile login return-path, clock IN/OUT/break, on-demand GPS capture, optional photo verification, device/session registration, leave & overtime requests, notifications & announcements
- [x] Geofencing: circular geofences, configurable radius & accuracy limits, multiple authorized locations, project-site attendance (`evaluateCircularGeofence`, `haversineDistanceMeters`)
- [x] Location verification tagging: `verified`, `outside-geofence`, `inaccurate-location`, `unverified` (never claiming GPS proves identity; `GPS_IDENTITY_DISCLAIMER` attached)
- [x] Offline queue in IndexedDB (`offline-queue.ts`) with client-generated unique `clientEventId` UUIDs, separate event/sync timestamps, background sync when connectivity returns, and immutable queued timestamp protection
- [x] Privacy controls: on-demand location permissions, zero continuous background tracking (`continuous_tracking_prohibited = true`), role-restricted coordinate/photo visibility, and configurable retention/redaction purge

---

## Phase 7: Payroll, Reporting & Integration Platform ✅
- [x] Configurable payroll preparation: payable/working/present/absent days, paid/unpaid leave, overtime hours, late & early-departure deductions, approved adjustments, period locking (`payroll_periods_lock_guard`), and non-WPS compliance disclaimer
- [x] 13 operational reports + native Excel (`.xlsx` OOXML) & multi-page PDF exports (`daily_attendance`, `monthly_attendance`, `employee_timesheet`, `branch_attendance`, `department_attendance`, `absence`, `late_arrival`, `early_departure`, `overtime`, `shift_allocation`, `leave_balance`, `device_health`, `payroll_summary`)
- [x] Integrations: external REST API (`x-api-key`), SHA-256 scoped API key management, HMAC-SHA256 webhook subscriptions & retries, integration logs, external employee import, payroll export
- [x] Notification provider abstraction: In-App, Email, Push, and provider-configurable paid WhatsApp Business (never represented as free by default), templates with `{{variable}}` interpolation, and preferences

---

## Phase 8: Advanced Workforce Intelligence ✅
- [x] Replaceable AI provider architecture (preferring local/free models such as Ollama, configurable API providers, non-AI fallback)
- [x] Deterministic rules remain authoritative (AI never silently modifies attendance or payroll)
- [x] Analytics & alerts: anomaly detection, unusual overtime, repeated missed punches, potential duplicate identities, suspicious location patterns, staffing analytics, branch comparison, trends, shift recommendations, document expiry reminders
- [x] Permission-filtered AI Assistant (natural-language workforce queries & report summaries; no unrestricted SQL, strict organization isolation, scoped period labels)

---

## Phase 9: Commercial Multi-Tenant SaaS Administration ✅
- [x] Platform Owner Console: organization registration/approval, configurable subscription plans (no hard-coded prices), trial periods
- [x] Backend-enforced limits: devices, employees, branches, module-level feature access, usage tracking, subscription expiry, suspension
- [x] Organization activity monitoring, platform audit logs, explicit-authorization support access, customer configuration
- [x] Isolated system health inspection without unrestricted access to customer biometric/employee data

---

## Phase 10: Production-Readiness Audit & Hybrid Cloud Deployment ✅
- [x] Full verification suite: TypeScript, ESLint (`--max-warnings 0`), 111 unit tests, 14 API HTTP E2E tests, 3 Playwright E2E tests, migration/RLS/delivery audit (`production-audit.spec.ts`), ADMS concurrent burst & flood tests (`load.spec.ts`), fail-closed startup checks & local compiled-service smoke checks
- [x] Security audit & remediations: fail-closed encryption key resolver & startup validation (`apps/api`, `apps/adms-gateway`, `apps/worker`), API sliding-window rate limits & body caps, `x-api-key` CORS header, production Swagger/debug log gating, disabled production source maps, XLSX archive caps, runtime `express` & `tsconfig` packaging fixes
- [x] **Hostinger Business Deployment Deliverables**: `NODE_ENV=production` `apps/web` bundle (0 `.map` files), `apps/web/public/.htaccess` SPA routing/security headers, `apps/api` build & `.env.example` (live Hostinger upload pending target credentials)
- [x] **AWS EC2 / Production Docker Deployment Deliverables**: `docker/api.Dockerfile`, `docker/adms-gateway.Dockerfile`, `docker/worker.Dockerfile`, `docker/docker-compose.prod.yml` (Nginx TLS 1.2/1.3, private passworded Redis, healthchecks, `json-file` log rotation, `unless-stopped`), `docker/.env.prod.example`, backup/restore/migration/rollback scripts (live EC2/Docker build pending target infrastructure)
- [x] Local compiled-dist smoke verification across API, ADMS Gateway, Worker, and Web (`scripts/smoke-test-deployed.mjs`); live remote cloud cutover pending Supabase CLI/MCP & hosting access
- [x] Final honest audit report ([PRODUCTION_READINESS_REPORT.md](./PRODUCTION_READINESS_REPORT.md))
