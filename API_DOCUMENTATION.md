# TimeOS API Documentation

TimeOS exposes two distinct HTTP surfaces across its hybrid deployment:

1. **Main Application API (`apps/api` — Hostinger Business)**
   - **Local URL**: `http://localhost:4000/api/v1`
   - **Swagger UI**: `http://localhost:4000/api/docs`
   - **Auth**: Supabase Bearer JWT (`Authorization: Bearer <access_token>`)

2. **ADMS Gateway (`apps/adms-gateway` — AWS EC2 behind Nginx TLS)**
   - **Local URL**: `http://127.0.0.1:4100`
   - **Public Surface**: Device-authenticated ZKTeco ADMS PUSH endpoints (Phase 3) + Nginx-protected internal health/dispatch routes

---

## Main Application API (`apps/api`)

Protected endpoints require `Authorization: Bearer <supabase_access_token>`. Tenant-scoped endpoints resolve active organization strictly from the caller's verified memberships and honor optional `x-organization-id: <uuid>` only when the caller holds an active membership in that organization (otherwise returning `403 ORGANIZATION_ISOLATION`).

| Method | Path | Auth / Permission | Description |
|--------|------|-------------------|-------------|
| GET | `/api/v1/health` | Public | Service health check |
| GET | `/api/v1/auth/me` | Authenticated | Resolved user, profile, memberships, active org & permissions |
| GET | `/api/v1/profile` | Authenticated | Current user's `user_profiles` record |
| PATCH | `/api/v1/profile` | Authenticated | Update current user's profile fields |
| POST | `/api/v1/organizations` | Authenticated | Atomically create organization, HQ branch, settings & owner membership |
| POST | `/api/v1/organizations/switch` | Authenticated (Member) | Switch default active organization |
| GET | `/api/v1/organizations/current` | Member | Active organization summary, settings & plan quotas |
| PATCH | `/api/v1/organizations/current/settings` | `organizations.manage` | Update organization name, timezone, format, retention days |
| GET | `/api/v1/organizations/current/branches` | Member | List branches accessible under caller's branch scope |
| POST | `/api/v1/organizations/current/branches` | `branches.manage` | Create a branch inside the active organization |
| GET | `/api/v1/organizations/current/locations` | Member | List locations under accessible branches |
| POST | `/api/v1/organizations/current/locations` | `branches.manage` | Create a location linked to an organization branch |
| GET | `/api/v1/organizations/current/departments` | Member | List organization departments |
| POST | `/api/v1/organizations/current/departments` | `departments.manage` | Create a department inside the active organization |
| GET | `/api/v1/organizations/current/cost-centers` | Member | List organization cost centers |
| POST | `/api/v1/organizations/current/cost-centers` | `departments.manage` | Create a cost center inside the active organization |
| GET | `/api/v1/roles` | Member | List assignable organization & system roles (excludes platform roles) |
| GET | `/api/v1/memberships` | `memberships.read` | List organization members, roles & branch assignments |
| PATCH | `/api/v1/memberships/:id` | `memberships.manage` | Update member role, status & assigned branches |
| GET | `/api/v1/invitations` | `memberships.read` | List organization invitations (hashes excluded) |
| POST | `/api/v1/invitations` | `memberships.manage` | Create SHA-256 hashed single-use invitation & return token |
| POST | `/api/v1/invitations/accept` | Authenticated | Accept invitation matching caller's authenticated email |
| GET | `/api/v1/employees` | `employees.read` | Paginated employee directory scoped by org & branch access |
| GET | `/api/v1/employees/import/template` | `employees.read` | Download CSV template headers for bulk employee `.xlsx` / `.csv` import |
| POST | `/api/v1/employees/import` | `employees.manage` | Bulk import employees from `.xlsx`, `.csv`, or JSON rows with `dryRun` preview |
| GET | `/api/v1/employees/:id` | `employees.read` | Single employee record within org & branch access |
| POST | `/api/v1/employees` | `employees.manage` | Enroll employee with validated org foreign keys & audit log |
| PATCH | `/api/v1/employees/:id` | `employees.manage` | Update employee fields (including reporting manager, timezone) & status |
| GET | `/api/v1/employees/:id/documents` | `employees.read` | List compliance documents and expiry status badges |
| POST | `/api/v1/employees/:id/documents` | `employees.manage` | Register employee document metadata with automatic expiry classification |
| PATCH | `/api/v1/employees/:id/documents/:docId` | `employees.manage` | Update document metadata or status |
| DELETE | `/api/v1/employees/:id/documents/:docId` | `employees.manage` | Remove employee compliance document |
| GET | `/api/v1/devices/models` | Member | Supported biometric device compatibility matrix & limitations |
| GET | `/api/v1/devices` | `devices.read` | Paginated device registry scoped to org & branch |
| GET | `/api/v1/devices/:id` | `devices.read` | Terminal details + redacted credential metadata |
| POST | `/api/v1/devices` | `devices.manage` | Register device & issue one-time secret |
| PATCH | `/api/v1/devices/:id` | `devices.manage` | Update device label, branch, timezone & active status |
| POST | `/api/v1/devices/:id/credentials/rotate` | `devices.manage` | Revoke active credential & issue rotated secret |
| GET | `/api/v1/devices/:id/heartbeats` | `devices.read` | Recent device heartbeat telemetry |
| GET | `/api/v1/devices/:id/sync-logs` | `devices.read` | Device communication & security rejection logs |
| GET | `/api/v1/devices/:id/commands` | `devices.read` | Queued & acknowledged terminal commands |
| POST | `/api/v1/devices/:id/commands` | `devices.manage` | Queue documented ADMS command (biometric templates blocked) |
| POST | `/api/v1/devices/:id/sync-employees` | `devices.manage` | Queue `USERINFO` metadata sync commands for employees |
| GET | `/api/v1/attendance/raw-transactions` | `attendance.read` | Immutable raw attendance punches scoped to org & branch |
| GET | `/api/v1/attendance/rule-sets` | `attendance.read` | List shift & attendance rule policies scoped to org & branch |
| POST | `/api/v1/attendance/rule-sets` | `attendance.approve` | Create rule set (fixed, flexible, rotational, overnight, split, multiple) |
| PATCH | `/api/v1/attendance/rule-sets/:id` | `attendance.approve` | Update rule set policy settings |
| DELETE | `/api/v1/attendance/rule-sets/:id` | `attendance.approve` | Delete rule set policy |
| GET | `/api/v1/attendance/daily` | `attendance.read` | Paginated daily attendance summaries (self-service / branch-scoped) |
| GET | `/api/v1/attendance/daily/:id` | `attendance.read` | Detailed summary with segments, immutable events, exceptions & adjustments |
| GET | `/api/v1/attendance/events` | `attendance.read` | Normalized immutable attendance event ledger |
| GET | `/api/v1/attendance/exceptions` | `attendance.read` | List detected exceptions (`missing_in`, `missing_out`, `late_arrival`, etc.) |
| GET | `/api/v1/attendance/runs` | `attendance.read` | List reproducible calculation runs with input/output SHA-256 digests |
| GET | `/api/v1/attendance/adjustments` | `attendance.read` | List auditable HR attendance corrections |
| POST | `/api/v1/attendance/adjustments` | `attendance.read` | Create correction request or auto-approved adjustment (`attendance.approve`) |
| POST | `/api/v1/attendance/adjustments/:id/review` | `attendance.approve` | Approve, reject, or revert adjustment and recalculate affected summary |
| POST | `/api/v1/attendance/recalculate` | `attendance.approve` | Trigger deterministic on-demand period recalculation |
| GET | `/api/v1/workforce/shift-templates` | `attendance.read` | List shift templates across organization & accessible branches |
| POST | `/api/v1/workforce/shift-templates` | `organizations.read` + HR admin | Create fixed/flexible/rotational/overnight/split shift template |
| DELETE | `/api/v1/workforce/shift-templates/:id` | `organizations.read` + HR admin | Delete shift template |
| GET | `/api/v1/workforce/shift-patterns` | `attendance.read` | List repeating rotational multi-day shift patterns |
| POST | `/api/v1/workforce/shift-patterns` | `organizations.read` + HR admin | Create rotating multi-day shift pattern |
| GET | `/api/v1/workforce/roster` | `attendance.read` | Weekly/monthly roster grid with conflict detection & audit history |
| POST | `/api/v1/workforce/roster/bulk-assign` | `employees.manage` | Bulk assign shift templates, patterns, or off-days with conflict scan |
| GET / POST | `/api/v1/workforce/shift-swaps` | `attendance.read` | List or initiate peer-to-peer shift swap requests |
| POST | `/api/v1/workforce/shift-swaps/:id/review` | `attendance.read` | Peer accept/reject or manager approve/reject shift swap |
| GET / POST | `/api/v1/workforce/leave/types` | `attendance.read` / HR admin | List or create Annual, Sick, Emergency, Unpaid, and custom leave types |
| POST | `/api/v1/workforce/leave/types/seed-defaults` | `organizations.read` + HR admin | Seed standard organization leave types |
| GET | `/api/v1/workforce/leave/balances` | `attendance.read` | View annual/accrued/carried-over/used/available leave balances |
| POST | `/api/v1/workforce/leave/accrue` | `organizations.read` + HR admin | Post monthly accrual, annual grant, carryover, or adjustment |
| GET / POST | `/api/v1/workforce/leave/requests` | `attendance.read` | List leave requests or submit leave application with balance check |
| POST | `/api/v1/workforce/leave/requests/:id/review` | `attendance.read` + approver | Approve/reject multi-level workflow or cancel own pending leave request |
| GET / POST | `/api/v1/workforce/overtime/rules` | `attendance.read` / HR admin | List or configure overtime multipliers and caps |
| GET / POST | `/api/v1/workforce/overtime/requests` | `attendance.read` | List or submit overtime requests |
| POST | `/api/v1/workforce/overtime/requests/:id/review` | `attendance.read` + approver | Approve/reject/cancel overtime request |
| GET | `/api/v1/workforce/overtime/comparison` | `attendance.read` + supervisor | Reconcile approved vs calculated engine overtime variance |
| GET / POST / DELETE | `/api/v1/workforce/holidays` | `attendance.read` / HR admin | Manage national, company, branch, and employee-specific holidays |
| GET / POST | `/api/v1/workforce/announcements` | `organizations.read` / HR admin | List or publish active workforce announcements |
| GET | `/api/v1/workforce/self-service/overview` | `attendance.read` | Consolidated Employee Self-Service monthly timesheet, notices & holidays |
| GET | `/api/v1/mobile/locations` | `attendance.read` | List geofenced work sites, project sites, authorized assignments & privacy policy |
| POST | `/api/v1/mobile/locations` | `organizations.read` + HR admin | Create circular geofenced work location or project site |
| GET | `/api/v1/mobile/authorized-locations` | `attendance.read` | List employee-authorized geofence location assignments |
| POST / DELETE | `/api/v1/mobile/authorized-locations` | `employees.manage` | Assign or remove authorized work locations / project sites per employee |
| GET | `/api/v1/mobile/devices` | `attendance.read` | List registered mobile PWA devices and active offline-capable sessions |
| POST | `/api/v1/mobile/devices/register` | `attendance.read` | Register mobile PWA device fingerprint and issue/refresh active session |
| POST | `/api/v1/mobile/devices/:id/revoke` | `attendance.read` (owner/HR) | Revoke a registered mobile device and terminate active sessions |
| GET / POST | `/api/v1/mobile/punches` | `attendance.read` | List mobile attendance history or submit online mobile punch with geofencing |
| POST | `/api/v1/mobile/punches/sync` | `attendance.read` | Synchronize offline IndexedDB queued attendance events idempotently |
| GET / PATCH | `/api/v1/mobile/privacy` | `attendance.read` / HR admin | Inspect or update location retention, accuracy caps, masking & photo rules |
| POST | `/api/v1/mobile/retention/purge` | `organizations.read` + HR admin | Purge expired GPS coordinates and verification photos per retention policy |
| GET | `/api/v1/mobile/notifications` | `attendance.read` | List mobile in-app notifications for caller or accessible team |
| POST | `/api/v1/mobile/notifications/:id/read` | `attendance.read` (owner/HR) | Mark a mobile notification read |
| GET / PUT | `/api/v1/payroll/policy` | `attendance.read` / HR admin | Inspect or configure payroll prep rules & non-WPS disclaimer |
| GET / POST | `/api/v1/payroll/periods` | `attendance.read` / HR admin | List or create payroll preparation periods |
| GET | `/api/v1/payroll/periods/:id` | `attendance.read` | View period metadata and scoped employee payroll summaries |
| POST | `/api/v1/payroll/periods/:id/calculate` | HR admin | Run deterministic payroll prep calculation (rejected if locked) |
| POST | `/api/v1/payroll/periods/:id/lock` | HR admin | Lock calculated payroll period against edits + emit webhook/alert |
| GET | `/api/v1/reports/catalog` | `attendance.read` | List all 13 supported reports and export formats |
| GET | `/api/v1/reports/jobs` | `attendance.read` | List export job audit logs & file SHA-256 checksums |
| POST | `/api/v1/reports/preview` | `attendance.read` | Generate JSON tabular preview for any of the 13 reports |
| POST | `/api/v1/reports/export` | `attendance.read` | Download report in native `.xlsx`, `.pdf`, `.csv`, or `.json` |
| GET / POST | `/api/v1/integrations/api-keys` | `organizations.manage` | List or issue SHA-256 hashed scoped API keys (plaintext once) |
| POST | `/api/v1/integrations/api-keys/:id/revoke` | `organizations.manage` | Revoke an integration API key |
| GET / POST / PATCH / DELETE | `/api/v1/integrations/webhooks` | `organizations.manage` | Manage HMAC-SHA256 signed webhook subscriptions & retry limits |
| POST | `/api/v1/integrations/webhooks/:id/test` | `organizations.manage` | Dispatch signed test ping and record log |
| GET / POST | `/api/v1/integrations/logs` & `/:id/retry` | `organizations.manage` | Inspect integration logs or manually retry webhook delivery |
| GET / POST / GET | `/api/v1/integrations/external/*` | `x-api-key` + scope | Scoped REST API: `/employees`, `/employees/import`, `/attendance`, `/payroll/export` |
| GET / PATCH | `/api/v1/notifications/providers` | `organizations.manage` | Configure `in_app`, `email`, `push`, and paid external `whatsapp` adapters |
| GET / POST | `/api/v1/notifications/templates` | `organizations.read` / HR admin | Manage reusable multi-channel templates (`{{variables}}`) |
| GET / PATCH | `/api/v1/notifications/preferences` | `organizations.read` | Manage personal or org-default channel opt-ins |
| GET / POST | `/api/v1/notifications/deliveries` & `/send` | `organizations.read` / approver | View delivery receipts or dispatch templated multi-channel notifications |
| GET | `/api/v1/intelligence/overview` | `attendance.read` | Scoped staffing analytics, branch comparison, trends, shift recommendations, doc reminders & alerts |
| POST / PATCH | `/api/v1/intelligence/scan` & `/insights/:insightId` | `attendance.approve` | Run deterministic anomaly/location/duplicate/expiry scan or acknowledge/resolve insights |
| POST | `/api/v1/intelligence/documents/send-reminders` | `employees.manage` | Dispatch notifications for expiring/expired employee documents |
| POST / GET | `/api/v1/intelligence/assistant/ask` & `/history` | `attendance.read` | Permission-filtered NL workforce queries (zero raw SQL) & private session history |
| POST | `/api/v1/intelligence/reports/summarize` | `attendance.read` | Executive AI or deterministic fallback summary for any of the 13 TimeOS reports |
| GET / PUT | `/api/v1/intelligence/provider` | `organizations.read` / `organizations.manage` | Inspect (masked) or configure replaceable AI provider (`deterministic_fallback`, Ollama, OpenAI-compatible) |
| GET | `/api/v1/organizations/plans` | Authenticated | List active configurable subscription plans (limits & modules) |
| POST | `/api/v1/organizations/register` | Authenticated | Submit new tenant registration in `pending_approval` queue |
| GET | `/api/v1/organizations/current/subscription` | `organizations.read` | Inspect active plan limits, real-time usage quotas, and module entitlements |
| GET / POST / DELETE | `/api/v1/organizations/current/support-access` | `organizations.manage` | List, authorize (time-bounded), or revoke explicit platform support grants |
| GET | `/api/v1/platform/health` | `isPlatformAdmin` | Aggregate SaaS system health & device/org telemetry (zero biometric/employee PII) |
| GET / POST / PATCH | `/api/v1/platform/plans` & `/:planId` | `isPlatformAdmin` | Configure subscription plan quotas, trials & modules (no hard-coded prices) |
| GET / POST / PATCH | `/api/v1/platform/organizations` (`/approve`, `/suspend`, `/reactivate`, `/subscription`, `/usage-snapshot`) | `isPlatformAdmin` | Tenant lifecycle approvals, suspension/reactivation, quota overrides & usage snapshots |
| GET / PATCH | `/api/v1/platform/support-grants` & `/organizations/:id/support-view` & `/customer-config` | `isPlatformAdmin` + active grant | Inspect/update non-PII tenant config strictly under explicit customer authorization |
| GET | `/api/v1/platform/audit-logs` | `isPlatformAdmin` | Paginated immutable cross-tenant platform governance audit log |
| GET | `/api/v1/audit-logs` | `audit_logs.read` | Paginated immutable organization audit logs |

### `GET /api/v1/health`
Returns service status, version, and uptime.

```json
{
  "status": "ok",
  "timestamp": "2026-11-25T10:00:00.000Z",
  "version": "0.1.0",
  "uptime": 12.34
}
```

---

## ADMS Gateway (`apps/adms-gateway`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/health` | Internal / Nginx | ADMS Gateway health check |
| GET | `/iclock/cdata` | Device Credential (`SN`) | ZKTeco ADMS handshake & configuration delivery |
| POST | `/iclock/registry` | Device Credential (`SN`) | Registered device confirmation |
| POST | `/iclock/cdata` | Device Credential (`SN`) | Ingest `ATTLOG` / `rtlog` punches or `OPERLOG` / `options` heartbeats |
| GET | `/iclock/getrequest` | Device Credential (`SN`) | Dispatch pending `C:<seq>:<command>` entries |
| POST | `/iclock/devicecmd` | Device Credential (`SN`) | Record command execution receipts (`ID=<seq>&Return=...`) |
| POST | `/connector/v1/ingest` | Connector Key (`SN`) | Outbound TCP site connector JSON batch upload (port 4370 never public) |
| POST | `/internal/v1/sweep-offline` | `x-internal-secret` | Mark stale devices offline past threshold |

### `GET /health`
Returns gateway liveness status.

```json
{
  "status": "ok",
  "service": "adms-gateway",
  "version": "0.1.0",
  "timestamp": "2026-11-25T10:00:00.000Z",
  "uptime": 12.34
}
```

*Phase 10 production deployment telemetry and operational runbooks will be finalized in the next phase.*
