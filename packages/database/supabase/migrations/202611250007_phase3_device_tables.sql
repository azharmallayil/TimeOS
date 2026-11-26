-- Phase 3 Migration 7: Device Integration Infrastructure (11 Tables)

-- 1. device_models (global documented compatibility matrix)
create table if not exists public.device_models (
  id uuid primary key default gen_random_uuid(),
  vendor text not null default 'ZKTeco',
  model_code text not null unique,
  display_name text not null,
  device_type text not null check (device_type in ('fingerprint', 'face', 'palm', 'card', 'multi_biometric', 'mobile')),
  supported_protocols text[] not null default array['adms_push']::text[],
  push_version text,
  max_users integer,
  max_logs integer,
  supports_photo boolean not null default false,
  supports_biometric_sync boolean not null default false,
  limitations text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace trigger device_models_set_updated_at
  before update on public.device_models
  for each row execute function private.set_updated_at();

-- 2. devices (tenant-owned registered biometric terminals & connectors)
create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  location_id uuid references public.locations(id) on delete set null,
  device_model_id uuid references public.device_models(id) on delete set null,
  device_serial_number text not null unique,
  device_name text not null,
  model text not null,
  device_type text not null check (device_type in ('fingerprint', 'face', 'palm', 'card', 'multi_biometric', 'mobile')),
  firmware_version text,
  protocol text not null check (protocol in ('adms_push', 'tcp_connector', 'mobile_sdk')),
  connection_type text not null default 'https_push' check (connection_type in ('https_push', 'tcp_site_connector', 'mobile_api')),
  last_seen_at timestamptz,
  last_sync_at timestamptz,
  last_heartbeat_at timestamptz,
  last_ip_address text,
  last_stamp text,
  last_op_stamp text,
  connection_status text not null default 'pending_registration' check (connection_status in ('pending_registration', 'online', 'offline', 'syncing', 'error', 'disabled')),
  capabilities jsonb not null default '{}'::jsonb,
  timezone text not null default 'UTC',
  heartbeat_interval_seconds integer not null default 60 check (heartbeat_interval_seconds between 10 and 3600),
  offline_threshold_seconds integer not null default 300 check (offline_threshold_seconds between 30 and 86400),
  active_status text not null default 'active' check (active_status in ('active', 'inactive', 'decommissioned')),
  is_active boolean not null default true,
  registered_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists devices_org_idx on public.devices (organization_id);
create index if not exists devices_branch_idx on public.devices (branch_id);
create index if not exists devices_location_idx on public.devices (location_id);
create index if not exists devices_model_idx on public.devices (device_model_id);
create index if not exists devices_registered_by_idx on public.devices (registered_by);
create index if not exists devices_status_seen_idx on public.devices (connection_status, last_seen_at);

create or replace trigger devices_set_updated_at
  before update on public.devices
  for each row execute function private.set_updated_at();

-- 3. device_capabilities (model catalog capabilities and live discovered terminal flags)
create table if not exists public.device_capabilities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  device_id uuid references public.devices(id) on delete cascade,
  device_model_id uuid references public.device_models(id) on delete cascade,
  capability_key text not null,
  capability_value text not null,
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint device_capabilities_scope_chk check (
    (organization_id is not null and device_id is not null)
    or (organization_id is null and device_model_id is not null)
  )
);

create index if not exists device_capabilities_org_idx on public.device_capabilities (organization_id);
create index if not exists device_capabilities_device_idx on public.device_capabilities (device_id);
create index if not exists device_capabilities_model_idx on public.device_capabilities (device_model_id);
create unique index if not exists device_capabilities_device_key_uniq
  on public.device_capabilities (device_id, capability_key)
  where device_id is not null;
create unique index if not exists device_capabilities_model_key_uniq
  on public.device_capabilities (device_model_id, capability_key)
  where device_model_id is not null and device_id is null;

create or replace trigger device_capabilities_set_updated_at
  before update on public.device_capabilities
  for each row execute function private.set_updated_at();

-- 4. device_credentials (per-device credentials, rotation versions, encrypted registry keys)
create table if not exists public.device_credentials (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  device_id uuid not null references public.devices(id) on delete cascade,
  auth_scheme text not null default 'bearer_token' check (auth_scheme in ('bearer_token', 'adms_registry_token', 'hmac_sha256', 'site_connector_key')),
  credential_version integer not null default 1 check (credential_version >= 1),
  credential_prefix text not null,
  secret_hash text not null,
  encrypted_secret text,
  status text not null default 'active' check (status in ('active', 'rotated', 'revoked')),
  last_nonce text,
  last_used_at timestamptz,
  rotated_at timestamptz,
  expires_at timestamptz,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (device_id, credential_version)
);

create index if not exists device_credentials_org_idx on public.device_credentials (organization_id);
create index if not exists device_credentials_device_status_idx on public.device_credentials (device_id, status);
create index if not exists device_credentials_created_by_idx on public.device_credentials (created_by);

create or replace trigger device_credentials_set_updated_at
  before update on public.device_credentials
  for each row execute function private.set_updated_at();

-- 5. device_heartbeats (append-only device status & counter telemetry)
create table if not exists public.device_heartbeats (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  device_id uuid not null references public.devices(id) on delete cascade,
  device_serial_number text not null,
  firmware_version text,
  ip_address text,
  employee_count integer,
  fingerprint_count integer,
  face_count integer,
  transaction_count integer,
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now()
);

create index if not exists device_heartbeats_org_idx on public.device_heartbeats (organization_id);
create index if not exists device_heartbeats_device_received_idx on public.device_heartbeats (device_id, received_at desc);

-- 6. device_sync_jobs (sync batches triggered by terminal pushes or admin requests)
create table if not exists public.device_sync_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  device_id uuid not null references public.devices(id) on delete cascade,
  job_type text not null check (job_type in ('attlog_push', 'userinfo_sync', 'options_sync', 'heartbeat_sweep', 'manual_sync')),
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'partial', 'failed')),
  started_at timestamptz,
  completed_at timestamptz,
  records_received integer not null default 0,
  records_inserted integer not null default 0,
  records_deduplicated integer not null default 0,
  records_failed integer not null default 0,
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists device_sync_jobs_org_idx on public.device_sync_jobs (organization_id);
create index if not exists device_sync_jobs_device_created_idx on public.device_sync_jobs (device_id, created_at desc);

create or replace trigger device_sync_jobs_set_updated_at
  before update on public.device_sync_jobs
  for each row execute function private.set_updated_at();

-- 7. device_sync_logs (communication, security rejection, and protocol diagnostics)
create table if not exists public.device_sync_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  device_id uuid references public.devices(id) on delete cascade,
  sync_job_id uuid references public.device_sync_jobs(id) on delete set null,
  device_serial_number text,
  level text not null default 'info' check (level in ('info', 'warn', 'error')),
  direction text not null check (direction in ('inbound', 'outbound', 'internal')),
  endpoint text not null,
  message text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists device_sync_logs_org_created_idx on public.device_sync_logs (organization_id, created_at desc);
create index if not exists device_sync_logs_device_idx on public.device_sync_logs (device_id);
create index if not exists device_sync_logs_job_idx on public.device_sync_logs (sync_job_id);

-- 8. device_employee_mappings (maps organization employees to hardware terminal PINs)
create table if not exists public.device_employee_mappings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  device_id uuid not null references public.devices(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  device_employee_identifier text not null,
  sync_status text not null default 'pending' check (sync_status in ('pending', 'queued', 'synced', 'failed')),
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (device_id, device_employee_identifier),
  unique (device_id, employee_id)
);

create index if not exists device_employee_mappings_org_idx on public.device_employee_mappings (organization_id);
create index if not exists device_employee_mappings_employee_idx on public.device_employee_mappings (employee_id);

create or replace trigger device_employee_mappings_set_updated_at
  before update on public.device_employee_mappings
  for each row execute function private.set_updated_at();

-- 9. device_raw_transactions (immutable raw punch log store preserved permanently)
create table if not exists public.device_raw_transactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  device_id uuid not null references public.devices(id) on delete cascade,
  device_serial_number text not null,
  employee_device_identifier text not null,
  employee_id uuid references public.employees(id) on delete set null,
  device_timestamp_raw text not null,
  device_timestamp_utc timestamptz not null,
  device_timezone text not null default 'UTC',
  server_received_at timestamptz not null default now(),
  punch_type text not null default 'unknown' check (punch_type in ('check_in', 'check_out', 'break_out', 'break_in', 'overtime_in', 'overtime_out', 'unknown')),
  punch_state_raw text,
  verification_mode text not null default 'unknown' check (verification_mode in ('password', 'fingerprint', 'rfid_card', 'face', 'palm', 'multi', 'mobile', 'unknown')),
  verify_mode_raw text,
  work_code text,
  device_transaction_id text,
  payload_hash text not null,
  raw_payload text not null,
  processing_status text not null default 'pending' check (processing_status in ('pending', 'processed', 'duplicate', 'failed'))
);

create index if not exists device_raw_tx_org_received_idx on public.device_raw_transactions (organization_id, server_received_at desc);
create index if not exists device_raw_tx_device_utc_idx on public.device_raw_transactions (device_id, device_timestamp_utc desc);
create index if not exists device_raw_tx_employee_idx on public.device_raw_transactions (employee_id);
create unique index if not exists device_raw_tx_idempotency_hash_uniq
  on public.device_raw_transactions (organization_id, device_id, payload_hash);
create unique index if not exists device_raw_tx_external_id_uniq
  on public.device_raw_transactions (organization_id, device_id, device_transaction_id)
  where device_transaction_id is not null;

-- 10. device_commands (durable outbound command queue consumed by GET /iclock/getrequest)
create sequence if not exists public.device_command_seq start with 100 increment by 1;

create table if not exists public.device_commands (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  device_id uuid not null references public.devices(id) on delete cascade,
  command_seq bigint not null unique default nextval('public.device_command_seq'),
  command_type text not null check (command_type in ('CHECK', 'INFO', 'REBOOT', 'UPDATE_USERINFO', 'DELETE_USERINFO', 'SET_OPTION')),
  command_payload text not null,
  status text not null default 'pending' check (status in ('pending', 'dispatched', 'acknowledged', 'failed', 'expired')),
  issued_by uuid references public.users(id) on delete set null,
  dispatched_at timestamptz,
  acknowledged_at timestamptz,
  expires_at timestamptz not null default (now() + interval '7 days'),
  retry_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists device_commands_org_idx on public.device_commands (organization_id);
create index if not exists device_commands_device_status_idx on public.device_commands (device_id, status, command_seq);
create index if not exists device_commands_issued_by_idx on public.device_commands (issued_by);

create or replace trigger device_commands_set_updated_at
  before update on public.device_commands
  for each row execute function private.set_updated_at();

-- 11. device_command_results (append-only responses reported via POST /iclock/devicecmd)
create table if not exists public.device_command_results (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  device_id uuid not null references public.devices(id) on delete cascade,
  command_id uuid not null references public.device_commands(id) on delete cascade,
  command_seq bigint not null,
  return_code integer not null,
  cmd_return text,
  raw_response text not null,
  received_at timestamptz not null default now()
);

create index if not exists device_command_results_org_idx on public.device_command_results (organization_id);
create index if not exists device_command_results_device_idx on public.device_command_results (device_id);
create index if not exists device_command_results_command_idx on public.device_command_results (command_id);

-- Seed documented ZKTeco device compatibility matrix
insert into public.device_models (
  vendor, model_code, display_name, device_type, supported_protocols, push_version,
  max_users, max_logs, supports_photo, supports_biometric_sync, limitations
) values
  ('ZKTeco', 'SpeedFace-V5L', 'ZKTeco SpeedFace V5L', 'multi_biometric', array['adms_push']::text[], '3.1.2', 6000, 200000, true, false, 'ADMS PUSH primary; biometric template sync intentionally disabled until device-specific permission review'),
  ('ZKTeco', 'SpeedFace-H5L', 'ZKTeco SpeedFace H5L', 'multi_biometric', array['adms_push']::text[], '3.1.2', 6000, 200000, true, false, 'ADMS PUSH primary; supports real-time ATTLOG and USERINFO metadata sync'),
  ('ZKTeco', 'ProFace-X', 'ZKTeco ProFace X', 'face', array['adms_push']::text[], '3.1.2', 30000, 1000000, true, false, 'Requires HTTPS ADMS endpoint via Nginx TLS 1.2+ proxy'),
  ('ZKTeco', 'uFace800', 'ZKTeco uFace 800 Plus', 'multi_biometric', array['adms_push', 'tcp_connector']::text[], '2.4.1', 3000, 100000, false, false, 'PUSH 2.4 firmware; legacy HTTP devices should connect over site VPN/connector'),
  ('ZKTeco', 'MB460', 'ZKTeco MB460', 'multi_biometric', array['adms_push', 'tcp_connector']::text[], '2.4.1', 1500, 100000, false, false, 'Use outbound TCP site connector if ADMS firmware module is disabled'),
  ('ZKTeco', 'iClock680', 'ZKTeco iClock680', 'fingerprint', array['adms_push', 'tcp_connector']::text[], '2.4.1', 8000, 200000, false, false, 'Standard iClock ATTLOG tab-delimited push and getrequest polling'),
  ('ZKTeco', 'F22', 'ZKTeco F22', 'fingerprint', array['adms_push', 'tcp_connector']::text[], '2.4.1', 3000, 50000, false, false, 'TCP 4370 supported strictly via outbound site connector (never exposed publicly)'),
  ('TimeOS', 'Mobile-PWA', 'TimeOS Mobile PWA Check-In', 'mobile', array['mobile_sdk']::text[], null, null, null, true, false, 'Browser/PWA mobile clock-in endpoint enabled in Phase 6')
on conflict (model_code) do nothing;

-- Seed baseline compatibility capability rows for SpeedFace-V5L and iClock680
insert into public.device_capabilities (device_model_id, capability_key, capability_value, verified)
select dm.id, cap.k, cap.v, true
from public.device_models dm
cross join (
  values
    ('adms_cdata', 'supported'),
    ('adms_getrequest', 'supported'),
    ('adms_devicecmd', 'supported'),
    ('userinfo_sync', 'supported'),
    ('biometric_template_transfer', 'blocked_by_policy')
) as cap(k, v)
where dm.model_code in ('SpeedFace-V5L', 'iClock680', 'SpeedFace-H5L', 'ProFace-X')
on conflict do nothing;
