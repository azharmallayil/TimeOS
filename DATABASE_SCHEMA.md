# TimeOS Database Schema

## Overview

TimeOS uses **Supabase PostgreSQL** with **Row Level Security (RLS)** for strict multi-tenant isolation. Every organization-owned table includes an `organization_id` column and RLS policies tied to `user_organization_memberships`.

## Schema Design Principles

1. **Organization isolation**: Every tenant-owned record carries `organization_id` (derived server-side from authenticated membership/JWT, never trusted from untrusted client payloads).
2. **Multi-organization memberships**: Users can belong to multiple organizations with distinct roles (`user_organization_memberships`) and branch scopes (`user_branch_assignments`).
3. **Immutable raw events**: Biometric and mobile attendance events (`device_raw_transactions`, `attendance_events`) are append-only/immutable; HR corrections live in separate auditable `attendance_adjustments`.
4. **Timezone & DST correctness**: Timestamps are stored in UTC alongside original device-local timestamps and offsets.
5. **Auditability & soft deactivation**: Critical records use `is_active` / status enums and log privileged mutations to `audit_logs`.

## Planned Schema by Phase (Aligned with `docs/timeosplan.txt`)

### Phase 2 — Multi-Tenant SaaS Core & Authorization (Implemented ✅)

Applied via migrations in [packages/database/supabase/migrations](file:///Users/azhar/My%20Projects/TimeOS/packages/database/supabase/migrations) (`202611250001` through `202611250006`):

1. `organizations`
2. `organization_settings`
3. `subscription_plans` (seeded: `trial`, `starter`, `professional`, `enterprise`)
4. `organization_subscriptions`
5. `branches`
6. `locations`
7. `departments`
8. `cost_centers`
9. `employees`
10. `employee_documents`
11. `users`
12. `user_profiles`
13. `roles` (seeded 9 system roles)
14. `permissions` (seeded 18 system permissions)
15. `role_permissions` (66 default role-permission assignments)
16. `user_organization_memberships`
17. `user_branch_assignments`
18. `approval_workflows`
19. `approval_steps`
20. `audit_logs`
21. `organization_invitations` (single-use SHA-256 `token_hash` onboarding invitations)

**Database Security & RPCs Implemented:**
- Non-exposed `private` schema containing `set_updated_at()`, `handle_new_auth_user()`, `is_platform_admin()`, `is_org_member(uuid)`, `has_org_permission(uuid, text)`, and `can_access_branch(uuid, uuid)`.
- Onboarding & workspace switching RPCs:
  - `public.create_organization_with_owner(p_name, p_slug, p_timezone)` (`SECURITY DEFINER`)
  - `public.accept_organization_invitation(p_token)` (`SECURITY DEFINER`)
  - `public.switch_active_organization(p_organization_id)` (`SECURITY INVOKER`)
- All `anon` table privileges revoked across `public`; least-privilege `authenticated` grants with PostgreSQL RLS enabled on all 21 tables and covering indexes on all foreign keys.

### Phase 3 — Device Integration & AWS ADMS Gateway (Implemented ✅ — 11 Tables)

Applied via migrations in [packages/database/supabase/migrations](file:///Users/azhar/My%20Projects/TimeOS/packages/database/supabase/migrations) (`202611250007` through `202611250009`):

1. `device_models` (seeded 8 documented models across ZKTeco ADMS/TCP & Mobile PWA)
2. `devices` (`organization_id`, `branch_id`, `location_id`, `device_serial_number` globally unique to prevent SN hijacking, `protocol`, `connection_type`, `last_seen_at`, `last_sync_at`, `connection_status`, `capabilities`, `timezone`, `offline_threshold_seconds`, `active_status`)
3. `device_capabilities` (20 baseline capability flags + per-device discovered capabilities)
4. `device_credentials` (hashed/encrypted per-device secrets, versioned rotation metadata & replay `last_nonce`)
5. `device_heartbeats` (append-only device counter & firmware telemetry)
6. `device_sync_jobs` (batch sync statistics: received, inserted, deduplicated, failed)
7. `device_sync_logs` (communication diagnostics and security rejections)
8. `device_employee_mappings` (`device_id` + `employee_id` <-> `device_employee_identifier`)
9. `device_raw_transactions` (append-only/immutable raw punches; deduped by `(organization_id, device_id, payload_hash)` and optional `device_transaction_id`)
10. `device_commands` (sequence-numbered `command_seq` durable queue consumed by `GET /iclock/getrequest`)
11. `device_command_results` (append-only command execution receipts from `POST /iclock/devicecmd`)

All 11 Phase 3 tables enforce PostgreSQL RLS and least-privilege table grants (`anon` locked out; `device_raw_transactions`, `device_heartbeats`, and `device_command_results` read-only to tenant users with zero client `UPDATE`/`DELETE` grants).

### Phase 4 — Attendance Calculation Engine (Implemented ✅ — 7 Tables)

Applied via migrations in [packages/database/supabase/migrations](file:///Users/azhar/My%20Projects/TimeOS/packages/database/supabase/migrations) (`202611250010` through `202611250011`):

1. `attendance_rule_sets` (organization, branch, department, and employee-scoped policies covering `fixed`, `flexible`, `rotational`, `overnight`, `multiple`, and `split` shifts, grace periods, rounding, break deduction, overtime rules, weekly offs, and public holidays)
2. `attendance_calculation_runs` (reproducible batch and on-demand calculation audit trail storing `engine_version`, `rule_snapshot_hash`, `input_digest`, and `output_digest`)
3. `attendance_events` (immutable normalized punch ledger preserving UTC instants alongside `device_local_timestamp`, `device_timezone`, `device_timezone_offset`, and employee timezone context; enforced via `prevent_attendance_event_mutation()` trigger)
4. `attendance_daily_summaries` (calculated daily totals per `(organization_id, employee_id, work_date)`: `first_in`, `last_out`, `gross_work_minutes`, `break_minutes`, `net_work_minutes`, `overtime_minutes`, `late_minutes`, `early_leave_minutes`, and `status`)
5. `attendance_segments` (ordered `work`, `break`, and `overtime` intervals linking back to source events and auto-deduction markers)
6. `attendance_exceptions` (detected anomalies: `missing_in`, `missing_out`, `missing_break_end`, `late_arrival`, `early_departure`, `absence`, `half_day`, `duplicate_punch`, `unmapped_employee`, `delayed_sync`, `ambiguous_direction`, `unscheduled_work`)
7. `attendance_adjustments` (separate, auditable HR correction workflows with `original_snapshot`, approval/rejection/revert tracking; never hard-deleted or mutating raw events)

PostgreSQL immutability triggers (`attendance_events_immutable_guard`, `device_raw_transactions_immutable_guard`) block modifications/deletions on raw and normalized punch records; all 39 core/device/engine public tables enforce RLS with covering foreign key indexes.

### Phase 5 — HR & Workforce Management (Implemented ✅ — 13 Tables)

Applied via migrations in [packages/database/supabase/migrations](file:///Users/azhar/My%20Projects/TimeOS/packages/database/supabase/migrations) (`202611250012` through `202611250013`):

1. `shift_templates` (organization and branch-scoped fixed, flexible, rotational, overnight, multiple, and split shift templates with minimum staffing and rest-hour checks)
2. `shift_patterns` (repeating N-day rotational schedules anchored to a start date)
3. `roster_entries` (unique per `(organization_id, employee_id, roster_date)` weekly/monthly shift assignments)
4. `roster_history` (append-only audit history tracking roster assignments, bulk assignments, and approved swaps; read-only via `authenticated`)
5. `shift_swap_requests` (peer-to-peer shift trades with `pending_peer` → `pending_manager` → `approved` workflow)
6. `leave_types` (standard Annual, Sick, Emergency, Unpaid, plus organization custom leave types)
7. `leave_balances` (entitled, accrued, carried-over, used, pending, and adjusted balances per `(organization_id, employee_id, leave_type_id, balance_year)`; `SELECT`-only via `authenticated`)
8. `leave_accrual_logs` (append-only ledger of monthly accruals, annual grants, carryovers, deductions, and refunds; `SELECT`-only via `authenticated`)
9. `leave_requests` (multi-level workflow integration via `approval_workflows`, tracking `current_step`, `total_steps`, and `approval_history`)
10. `overtime_rules` (weekday/weekend/holiday multipliers, pre-approval flag, and daily/monthly caps)
11. `overtime_requests` (employee overtime pre-approval requests and reviewed minutes reconciled against calculated overtime)
12. `holidays` (national, company, branch, and employee-specific holiday calendars)
13. `announcements` (organization and branch notices surfaced on Employee Self-Service)

All 52 `public` tables now enforce PostgreSQL RLS and least-privilege grants (`anon` revoked across all tables; `roster_history`, `leave_balances`, and `leave_accrual_logs` disallow direct client writes).

### Phase 6 — Mobile Attendance & Location Intelligence (Created — 6 New Tables + `locations` Extension = 58 RLS Tables)

Migration files in [packages/database/supabase/migrations](file:///Users/azhar/My%20Projects/TimeOS/packages/database/supabase/migrations) (`202611250014` through `202611250015`):

- **Extended `public.locations`**: adds `is_project_site`, `project_code`, `require_photo_verification`, `max_accuracy_meters`, and `allow_outside_geofence` for configurable circular geofences and field project sites.
1. `employee_authorized_locations` (authorizes multiple branches and project sites per employee with optional primary flag and effective date window)
2. `mobile_devices` (registered PWA browsers/devices keyed by `(organization_id, user_id, device_fingerprint)` with revocation controls)
3. `mobile_sessions` (active/revoked/expired offline-capable mobile authentication & sync sessions)
4. `mobile_attendance_events` (immutable mobile clock IN/OUT/break ledger storing `client_event_id`, separate `occurred_at_utc`, `synced_at_utc`, `server_received_at_utc`, `location_verification_status`, GPS accuracy/distance/radius, `identity_disclaimer`, optional verification photo SHA-256 & payload, and retention redaction `coordinates_purged_at`; protected by `mobile_att_events_immutable_guard`)
5. `mobile_privacy_settings` (configurable GPS coordinate retention days, photo retention days, accuracy threshold, manual site selection, role-based coordinate masking, and DB-enforced `continuous_tracking_prohibited = true`)
6. `mobile_notifications` (per-user/employee mobile feed for geofence verifications, clock confirmations, leave/overtime alerts, and announcements)

All **58 `public` tables** enforce PostgreSQL RLS and least-privilege grants (`anon` revoked; `mobile_attendance_events` immutable on client timestamps with zero client `DELETE` grants).

### Phase 7 — Payroll Preparation, 13 Reports, Integrations & Notifications (Created — 11 Tables = 69 RLS Tables)

Migration files in [packages/database/supabase/migrations](file:///Users/azhar/My%20Projects/TimeOS/packages/database/supabase/migrations) (`202611250016` through `202611250017`):

1. `payroll_policies` (configurable working days, daily hours, grace & deduction multipliers, overtime multipliers, unpaid leave/absence flags, and `compliance_disclaimer`)
2. `payroll_periods` (draft -> calculated -> locked period lifecycle with SHA-256 period digest and `payroll_periods_lock_guard` immutability trigger)
3. `payroll_summaries` (calculated per-employee working/present/absent/paid-leave/unpaid-leave/payable days, overtime hours, late & early-departure deductions, and approved adjustment minutes; guarded by `payroll_summaries_lock_guard` against edits in locked periods)
4. `report_export_jobs` (audit ledger of generated `.xlsx`, `.pdf`, `.csv`, and `.json` exports with `file_sha256`)
5. `integration_api_keys` (SHA-256 hashed scoped API keys for external REST consumers; never stores plaintext secrets)
6. `webhook_subscriptions` (HMAC-SHA256 signed event subscriptions storing AES-256-GCM encrypted signing secrets and max retry counts)
7. `integration_logs` (inbound REST API & import + outbound webhook/export delivery tracking with exponential retry backoff timestamps)
8. `notification_provider_configs` (provider abstraction for `in_app`, `email`, `push`, and provider-configurable `whatsapp` enforcing `is_paid_external_provider = true` and cost disclosures)
9. `notification_templates` (reusable per-channel/category subject & body templates supporting `{{variable}}` interpolation)
10. `notification_preferences` (per-user and org-default opt-in flags with `whatsapp_enabled` defaulting to `false`)
11. `notification_deliveries` (delivery receipts and failure audit logs across notification channels)

All **69 `public` tables** enforce PostgreSQL RLS and least-privilege grants (`anon` revoked across all tables).

### Phase 8 — Workforce Intelligence & AI Assistant (Created — 4 Tables = 73 RLS Tables)

Migration files in [packages/database/supabase/migrations](file:///Users/azhar/My%20Projects/TimeOS/packages/database/supabase/migrations) (`202611250018` through `202611250019`):

1. `ai_provider_configs` (per-organization replaceable AI adapter config defaulting to `deterministic_fallback`, optional `ollama_local` free on-premise endpoint or HTTPS `openai_compatible` endpoint with AES-256-GCM encrypted `secret_ciphertext`)
2. `workforce_insights` (advisory alerts for `attendance_anomaly`, `unusual_overtime`, `repeated_missed_punch`, `duplicate_identity`, `suspicious_location`, and `document_expiry` with explicit `period_start`, `period_end`, `data_scope_label`, `is_prediction`, and idempotent `(organization_id, fingerprint)`)
3. `ai_assistant_sessions` (tenant-isolated, per-user AI workforce assistant threads)
4. `ai_assistant_messages` (append-only Q&A ledger storing question, verified answer, detected intent, `period_start`, `period_end`, `data_scope_label`, `is_prediction`, `provider_used`, `used_fallback`, and structured citations)

All **73 `public` tables** enforce PostgreSQL RLS and least-privilege grants (`anon` revoked across all tables; `ai_assistant_messages` append-only per owning user).

### Phase 9 — Commercial Multi-Tenant SaaS Administration (Created — 3 Tables = 76 RLS Tables)

Migration files in [packages/database/supabase/migrations](file:///Users/azhar/My%20Projects/TimeOS/packages/database/supabase/migrations) (`202611250020` through `202611250021`):

- **Extended `organizations`, `subscription_plans`, and `organization_subscriptions`**: approval/suspension audit fields, contact/country metadata, configurable `billing_model` & `sort_order` (no hard-coded prices), expanded module capabilities, and `register_organization_pending` RPC.
1. `organization_usage_snapshots` (daily point-in-time aggregate tenant counts: `active_employees`, `active_branches`, `active_devices`, `active_memberships`, `mobile_punches_mtd`, `report_exports_mtd`, `api_calls_mtd` — zero employee/biometric PII)
2. `platform_audit_logs` (immutable cross-tenant governance audit log protected by `platform_audit_logs_immutable_guard`)
3. `platform_support_access_grants` (explicit, time-bounded customer authorization grants required before platform owners inspect/modify customer settings)

All **76 `public` tables** enforce PostgreSQL RLS and least-privilege grants (`anon` revoked across all tables; platform-admin wildcards removed from sensitive customer employee, mapping, raw transaction, attendance, and mobile location tables).

## RLS Security Model

- All exposed organization-owned tables enable PostgreSQL RLS.
- Users can only `SELECT`/`INSERT`/`UPDATE` rows for organizations where they hold an active `user_organization_memberships` record and sufficient role/branch permissions.
- Privileged roles are stored in server-managed tables (`roles`, `user_organization_memberships`), **never** in user-editable Supabase `user_metadata`.
- Service-role database connections are restricted strictly to backend services (`apps/api`, `apps/adms-gateway`, `apps/worker`).
