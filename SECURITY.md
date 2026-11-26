# TimeOS Security Model

## Authentication

- **User Auth**: Supabase Auth handles user registration, email/password login, password recovery, and invitation onboarding via JWTs.
- **Device Auth**: Biometric devices authenticate to `apps/adms-gateway` (AWS EC2) using per-device credentials stored hashed/encrypted in `device_credentials` with rotation and replay protection where supported.
- **Internal Service Auth**: Hostinger Business (`apps/api`) communicates with AWS ADMS Gateway internal endpoints (if triggered directly) using HTTPS + HMAC/shared internal secret verification (`ADMS_GATEWAY_INTERNAL_SECRET`).

## Authorization & Multi-Tenancy

- Hierarchical RBAC: `platform_owner` > `saas_admin` > `company_admin` > `branch_admin` > `hr_manager` > `department_manager` > `approver` > `employee` > `auditor`.
- Active organization membership (`user_organization_memberships`) and branch assignments (`user_branch_assignments`) enforced on every request via NestJS `SupabaseAuthGuard`, `OrganizationGuard`, and `PermissionsGuard`.
- Privileged roles live in server-managed tables (`roles`, `role_permissions`, `user_organization_memberships`) — **never** in client-editable `user_metadata`.
- **PostgreSQL RLS** enforces `organization_id` isolation across all **76 exposed tables** (Phases 2–9) at the database layer using non-exposed `private.*` `SECURITY DEFINER` helpers (`is_org_member`, `has_org_permission`, `can_access_branch`, `is_self_employee`, `is_platform_admin`, `has_active_support_grant`, `is_org_subscription_active`) with pinned `search_path = ''`, revoked `anon` table grants, least-privilege `authenticated` grants, and `public.rls_auto_enable()` locked down.
- Hardware serial numbers (`devices.device_serial_number`) are globally unique, and immutable/derived tables (`device_raw_transactions`, `device_heartbeats`, `device_command_results`, `attendance_events`, `attendance_daily_summaries`, `attendance_segments`, `attendance_exceptions`, `attendance_calculation_runs`, `roster_history`, `leave_balances`, `leave_accrual_logs`, `mobile_attendance_events` timestamps, locked `payroll_periods` & `payroll_summaries`, `ai_assistant_messages`, `platform_audit_logs`) prevent client mutation or tampering.
- Database triggers (`attendance_events_immutable_guard`, `device_raw_transactions_immutable_guard`, `mobile_att_events_immutable_guard`, `payroll_periods_lock_guard`, `payroll_summaries_lock_guard`, `platform_audit_logs_immutable_guard`) enforce ledger immutability and locked payroll protection even against accidental SQL writes.
- **Commercial SaaS Governance & Backend Subscription Enforcement**: `SubscriptionEnforcementService` enforces organization lifecycle status (`active` vs `pending_approval` vs `suspended`), trial/subscription expiration, resource quotas (`employees`, `devices`, `branches`), and module feature entitlements directly in `OrganizationGuard`, `ApiKeyAuthGuard` (`/api/v1/integrations/external/*`), `EmployeesService`, `DevicesService`, and `OrganizationsService` — suspended or expired organizations cannot bypass limits via direct API or `x-api-key` requests. Platform owners inspect aggregate health telemetry without unrestricted access to customer biometric or employee PII, and customer configuration inspection/changes require an active explicit `platform_support_access_grants` authorization from the tenant admin.
- **Workforce Intelligence & AI Safety**: AI providers (`deterministic_fallback`, `ollama_local`, `openai_compatible`) never execute or receive raw SQL; server-side Supabase queries enforce tenant, branch (`can_access_branch`), and self-service PII scoping prior to passing pre-aggregated facts; AI never mutates attendance or payroll records; all insights report explicit `periodStart..periodEnd`, `dataScopeLabel`, prediction labels, and deterministic fallback metadata; optional AI API keys are AES-256-GCM encrypted and masked in responses.
- **Integration & Notification Security**: Integration API keys (`integration_api_keys`) store only SHA-256 hashes verified with `timingSafeEqual` and scoped per organization; webhook signing secrets (`webhook_subscriptions`) and channel provider credentials (`notification_provider_configs`) are AES-256-GCM encrypted server-side; WhatsApp Business explicitly enforces paid external BSP acknowledgement and defaults `whatsapp_enabled` to `false`.
- **Mobile Location Privacy**: On-demand GPS capture during explicit clock actions only (`continuous_tracking_prohibited = true` enforced in `mobile_privacy_settings`), explicit disclaimer that GPS confirms coordinate proximity only and never proves employee identity, role-restricted masking of raw coordinates and verification photos (`mask_coordinates_for_non_managers`), and configurable data retention/redaction (`POST /api/v1/mobile/retention/purge`).
- Employee self-service visibility on attendance, roster schedules, shift swaps, leave balances/requests, and overtime requests is strictly isolated via `private.is_self_employee(organization_id, employee_id)`: plain `employee` memberships without `employees.read` or `attendance.approve` can read and submit only their own records and cannot inspect coworkers or self-approve workflows.
- Biometric terminal authentication combines per-device SHA-256 credential verification, optional AES-256-GCM encrypted ADMS registry cookies (`MD5(Secret + SN + SessionID)`) with replay timestamp/nonce protection, sliding-window per-SN/IP rate limiting, and explicit blocking of Phase 3 biometric template transfer commands (`BIODATA`, `FINGERTMP`, `FACETMP`, `TMP`).
- `apps/api` executes tenant queries using stateless per-request JWT-bound clients (`createSupabaseServerClient`), ensuring RLS always evaluates as the authenticated caller.
- Requested `x-organization-id` headers are validated as UUIDs and cross-checked against active memberships (`403 ORGANIZATION_ISOLATION` on mismatch); foreign-org `branchId` / `departmentId` / `locationId` / `costCenterId` / `managerId` references are rejected.
- Single-use invitations store only SHA-256 digests (`token_hash`) and verify recipient email + active expiry atomically in `accept_organization_invitation`.

## Data & Key Hygiene

- **Service-role keys**: `SUPABASE_SERVICE_ROLE_KEY` is strictly server-side (`apps/api`, `apps/adms-gateway`, `apps/worker`) and **never** bundled into `apps/web` or browser responses.
- **Fail-Closed Production Runtime**: `apps/api` (`assertProductionRuntimeConfig` + `resolveServerEncryptionKey`), `apps/adms-gateway`, and `apps/worker` abort startup if `NODE_ENV=production` lacks required Supabase credentials, real 16+ char `DEVICE_CREDENTIAL_ENCRYPTION_KEY`, `ADMS_GATEWAY_INTERNAL_SECRET`, `REDIS_URL`, or explicit non-wildcard `CORS_ORIGIN`, and explicitly reject dev fallback / placeholder keys.
- **API Edge Controls & Build Privacy**: `apps/api` enforces `helmet()` headers, sliding-window rate limits (`API_RATE_LIMIT_MAX_PER_MINUTE`, returning `429` + `Retry-After`), explicit `4mb` JSON / `1mb` form payload caps, `x-api-key` CORS header allowlisting, production debug/Swagger suppression (`ENABLE_SWAGGER=false`), and graceful shutdown hooks; `apps/web` disables production JavaScript source maps (`sourcemap: false`) and ships hardened headers in `apps/web/public/.htaccess`.
- **Upload Safety**: OOXML `.xlsx` & CSV imports validate magic/header bounds, limit entries (`MAX_ZIP_ENTRIES = 64`), per-entry XML size (`MAX_XML_ENTRY_BYTES = 8 MiB`), total XML archive bytes (`16 MiB`), and max rows (`1,000`), and escape formula characters in CSV exports.
- **Validation**: Zod schemas (`@timeos/validation`) validate all inputs; NestJS `ValidationPipe` strips non-whitelisted properties.
- **Immutable Events**: Raw attendance events are never overwritten or deleted; HR corrections create separate auditable records.

## Hybrid Infrastructure Security

- **Hostinger Business (`apps/web`, `apps/api`)**: HTTPS enforced, Helmet security headers, strict CORS allowlist, no public Redis ports.
- **AWS EC2 (`Nginx`, `apps/adms-gateway`, `apps/worker`, `Redis`)**:
  - VPC Security Group restricts public access strictly to Nginx HTTPS (`443`, plus `80` ACME challenge/redirect).
  - `apps/adms-gateway` (`127.0.0.1:4100`) and `Redis` (`127.0.0.1:6379`) bind strictly to loopback/private container network.
  - EC2 access via AWS Systems Manager (SSM) Session Manager rather than open public SSH.
  - Rate limiting and payload size limits configured at Nginx.
