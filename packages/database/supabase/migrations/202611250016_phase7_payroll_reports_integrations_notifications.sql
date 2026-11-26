-- Phase 7 Migration 16: Payroll Preparation, 13 Reports & Exports, Integrations (API Keys & Webhooks) & Notification Provider Abstraction

-- 1. payroll_policies (Configurable payroll preparation parameters; never claims statutory WPS/GOSI compliance)
create table if not exists public.payroll_policies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  name varchar(160) not null default 'Default Payroll Prep Policy',
  standard_working_days_per_month integer not null default 22
    check (standard_working_days_per_month >= 1 and standard_working_days_per_month <= 31),
  standard_daily_hours numeric(5,2) not null default 8.00
    check (standard_daily_hours > 0 and standard_daily_hours <= 24),
  late_grace_minutes integer not null default 0
    check (late_grace_minutes >= 0 and late_grace_minutes <= 240),
  late_deduction_multiplier numeric(5,2) not null default 1.00
    check (late_deduction_multiplier >= 0 and late_deduction_multiplier <= 5),
  early_leave_grace_minutes integer not null default 0
    check (early_leave_grace_minutes >= 0 and early_leave_grace_minutes <= 240),
  early_leave_deduction_multiplier numeric(5,2) not null default 1.00
    check (early_leave_deduction_multiplier >= 0 and early_leave_deduction_multiplier <= 5),
  overtime_multiplier numeric(5,2) not null default 1.50
    check (overtime_multiplier >= 0 and overtime_multiplier <= 5),
  weekend_overtime_multiplier numeric(5,2) not null default 2.00
    check (weekend_overtime_multiplier >= 0 and weekend_overtime_multiplier <= 5),
  deduct_unpaid_leave boolean not null default true,
  deduct_absences boolean not null default true,
  count_approved_adjustments boolean not null default true,
  compliance_disclaimer text not null default 'TimeOS Payroll Preparation outputs attendance-derived preparation metrics only and is not a certified Saudi labor, GOSI, tax, or Wage Protection System (WPS) compliance payroll engine.',
  is_default boolean not null default true,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, branch_id)
);

create index if not exists payroll_policies_org_idx on public.payroll_policies (organization_id);
create index if not exists payroll_policies_branch_idx on public.payroll_policies (branch_id);
create index if not exists payroll_policies_created_by_idx on public.payroll_policies (created_by);

create or replace trigger payroll_policies_set_updated_at
  before update on public.payroll_policies
  for each row execute function private.set_updated_at();

-- 2. payroll_periods (Pay periods with status draft -> calculated -> locked)
create table if not exists public.payroll_periods (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  policy_id uuid references public.payroll_policies(id) on delete set null,
  period_code varchar(64) not null,
  label varchar(160) not null,
  start_date date not null,
  end_date date not null,
  status text not null default 'draft' check (status in ('draft', 'calculated', 'locked')),
  employee_count integer not null default 0,
  total_payable_days numeric(10,2) not null default 0,
  total_overtime_hours numeric(10,2) not null default 0,
  digest_sha256 varchar(64),
  calculated_at timestamptz,
  calculated_by uuid references public.users(id) on delete set null,
  locked_at timestamptz,
  locked_by uuid references public.users(id) on delete set null,
  lock_note text,
  compliance_disclaimer text not null default 'TimeOS Payroll Preparation outputs attendance-derived preparation metrics only and is not a certified Saudi labor, GOSI, tax, or Wage Protection System (WPS) compliance payroll engine.',
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, period_code),
  constraint payroll_periods_date_order_check check (start_date <= end_date)
);

create index if not exists payroll_periods_org_dates_idx
  on public.payroll_periods (organization_id, start_date desc);
create index if not exists payroll_periods_branch_idx on public.payroll_periods (branch_id);
create index if not exists payroll_periods_policy_idx on public.payroll_periods (policy_id);
create index if not exists payroll_periods_calc_by_idx on public.payroll_periods (calculated_by);
create index if not exists payroll_periods_locked_by_idx on public.payroll_periods (locked_by);
create index if not exists payroll_periods_created_by_idx on public.payroll_periods (created_by);

create or replace trigger payroll_periods_set_updated_at
  before update on public.payroll_periods
  for each row execute function private.set_updated_at();

create or replace function private.prevent_locked_payroll_period_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'locked' then
    raise exception 'Locked payroll periods are immutable and cannot be modified or deleted';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists payroll_periods_lock_guard on public.payroll_periods;
create trigger payroll_periods_lock_guard
  before update or delete on public.payroll_periods
  for each row execute function private.prevent_locked_payroll_period_mutation();

-- 3. payroll_summaries (Calculated employee attendance-to-payroll summary rows per period)
create table if not exists public.payroll_summaries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  payroll_period_id uuid not null references public.payroll_periods(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  department_id uuid references public.departments(id) on delete set null,
  working_days numeric(6,2) not null default 0,
  present_days numeric(6,2) not null default 0,
  absent_days numeric(6,2) not null default 0,
  paid_leave_days numeric(6,2) not null default 0,
  unpaid_leave_days numeric(6,2) not null default 0,
  payable_days numeric(6,2) not null default 0,
  regular_minutes integer not null default 0,
  overtime_minutes integer not null default 0,
  overtime_hours numeric(8,2) not null default 0,
  late_minutes integer not null default 0,
  late_deduction_minutes integer not null default 0,
  early_leave_minutes integer not null default 0,
  early_deduction_minutes integer not null default 0,
  approved_adjustment_count integer not null default 0,
  adjustment_minutes integer not null default 0,
  notes jsonb not null default '[]'::jsonb,
  calculated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (payroll_period_id, employee_id)
);

create index if not exists payroll_summaries_org_period_idx
  on public.payroll_summaries (organization_id, payroll_period_id);
create index if not exists payroll_summaries_emp_idx on public.payroll_summaries (employee_id);
create index if not exists payroll_summaries_branch_idx on public.payroll_summaries (branch_id);
create index if not exists payroll_summaries_dept_idx on public.payroll_summaries (department_id);

create or replace trigger payroll_summaries_set_updated_at
  before update on public.payroll_summaries
  for each row execute function private.set_updated_at();

create or replace function private.prevent_locked_payroll_summary_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period_status text;
  v_period_id uuid;
begin
  v_period_id := case when tg_op = 'INSERT' then new.payroll_period_id else old.payroll_period_id end;
  select status into v_period_status from public.payroll_periods where id = v_period_id;
  if v_period_status = 'locked' then
    raise exception 'Cannot insert, update, or delete payroll summaries inside a locked payroll period';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists payroll_summaries_lock_guard on public.payroll_summaries;
create trigger payroll_summaries_lock_guard
  before insert or update or delete on public.payroll_summaries
  for each row execute function private.prevent_locked_payroll_summary_mutation();

-- 4. report_export_jobs (Generated Excel, PDF, and CSV export audit trail)
create table if not exists public.report_export_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  report_type text not null check (report_type in (
    'daily_attendance',
    'monthly_attendance',
    'employee_timesheet',
    'branch_attendance',
    'department_attendance',
    'absence',
    'late_arrival',
    'early_departure',
    'overtime',
    'shift_allocation',
    'leave_balance',
    'device_health',
    'payroll_summary'
  )),
  format text not null check (format in ('xlsx', 'pdf', 'csv', 'json')),
  filters jsonb not null default '{}'::jsonb,
  row_count integer not null default 0,
  file_name varchar(255) not null,
  file_sha256 varchar(64) not null,
  status text not null default 'completed' check (status in ('pending', 'completed', 'failed')),
  error_message text,
  created_by uuid references public.users(id) on delete set null,
  completed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists report_export_jobs_org_created_idx
  on public.report_export_jobs (organization_id, created_at desc);
create index if not exists report_export_jobs_created_by_idx
  on public.report_export_jobs (created_by);

-- 5. integration_api_keys (SHA-256 hashed scoped API keys; never store raw plaintext secrets)
create table if not exists public.integration_api_keys (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name varchar(120) not null,
  key_prefix varchar(24) not null,
  key_hash varchar(128) not null unique,
  scopes text[] not null default '{}'::text[],
  is_active boolean not null default true,
  expires_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references public.users(id) on delete set null,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists integration_api_keys_org_idx
  on public.integration_api_keys (organization_id, is_active);
create index if not exists integration_api_keys_created_by_idx
  on public.integration_api_keys (created_by);
create index if not exists integration_api_keys_revoked_by_idx
  on public.integration_api_keys (revoked_by);

create or replace trigger integration_api_keys_set_updated_at
  before update on public.integration_api_keys
  for each row execute function private.set_updated_at();

-- 6. webhook_subscriptions (HMAC-SHA256 signed event subscriptions with configurable retry counts)
create table if not exists public.webhook_subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name varchar(120) not null,
  target_url text not null,
  events text[] not null default '{}'::text[],
  signing_secret_encrypted text not null,
  secret_prefix varchar(16) not null,
  max_retries integer not null default 3 check (max_retries >= 0 and max_retries <= 10),
  is_active boolean not null default true,
  last_delivery_at timestamptz,
  last_delivery_status text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists webhook_subscriptions_org_active_idx
  on public.webhook_subscriptions (organization_id, is_active);
create index if not exists webhook_subscriptions_created_by_idx
  on public.webhook_subscriptions (created_by);

create or replace trigger webhook_subscriptions_set_updated_at
  before update on public.webhook_subscriptions
  for each row execute function private.set_updated_at();

-- 7. integration_logs (Inbound REST API & External Import/Export + Outbound Webhook deliveries & retries)
create table if not exists public.integration_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  direction text not null check (direction in ('inbound', 'outbound')),
  channel text not null check (channel in ('rest_api', 'webhook', 'employee_import', 'payroll_export')),
  event_type varchar(120) not null,
  webhook_subscription_id uuid references public.webhook_subscriptions(id) on delete set null,
  api_key_id uuid references public.integration_api_keys(id) on delete set null,
  status text not null check (status in ('pending', 'delivered', 'retrying', 'dead_letter', 'completed', 'failed')),
  http_status integer,
  attempt_count integer not null default 1 check (attempt_count >= 1),
  max_attempts integer not null default 3 check (max_attempts >= 1),
  next_retry_at timestamptz,
  request_summary jsonb not null default '{}'::jsonb,
  response_summary jsonb not null default '{}'::jsonb,
  error_message text,
  last_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists integration_logs_org_created_idx
  on public.integration_logs (organization_id, created_at desc);
create index if not exists integration_logs_webhook_idx
  on public.integration_logs (webhook_subscription_id);
create index if not exists integration_logs_apikey_idx
  on public.integration_logs (api_key_id);
create index if not exists integration_logs_retry_idx
  on public.integration_logs (organization_id, status, next_retry_at);

-- 8. notification_provider_configs (Provider abstraction across in_app, email, push, whatsapp)
create table if not exists public.notification_provider_configs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  channel text not null check (channel in ('in_app', 'email', 'push', 'whatsapp')),
  provider_name varchar(80) not null,
  is_enabled boolean not null default false,
  is_paid_external_provider boolean not null default false,
  cost_notice text,
  endpoint_url text,
  sender_identity varchar(160),
  config_metadata jsonb not null default '{}'::jsonb,
  secret_ciphertext text,
  updated_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, channel),
  constraint whatsapp_must_flag_paid_provider_check check (
    channel <> 'whatsapp' or is_paid_external_provider = true
  )
);

create index if not exists notification_providers_org_idx
  on public.notification_provider_configs (organization_id);
create index if not exists notification_providers_updated_by_idx
  on public.notification_provider_configs (updated_by);

create or replace trigger notification_provider_configs_set_updated_at
  before update on public.notification_provider_configs
  for each row execute function private.set_updated_at();

-- 9. notification_templates (Reusable templates per organization & channel)
create table if not exists public.notification_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code varchar(80) not null,
  name varchar(160) not null,
  channel text not null check (channel in ('in_app', 'email', 'push', 'whatsapp')),
  category text not null check (category in ('attendance_exception', 'leave_status', 'overtime_status', 'shift_swap', 'payroll_locked', 'announcement', 'device_offline', 'system')),
  subject_template varchar(240),
  body_template text not null,
  variables text[] not null default '{}'::text[],
  is_active boolean not null default true,
  updated_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code, channel)
);

create index if not exists notification_templates_org_idx
  on public.notification_templates (organization_id);
create index if not exists notification_templates_updated_by_idx
  on public.notification_templates (updated_by);

create or replace trigger notification_templates_set_updated_at
  before update on public.notification_templates
  for each row execute function private.set_updated_at();

-- 10. notification_preferences (Per-user or org-default channel preferences; WhatsApp off by default)
create table if not exists public.notification_preferences (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid references public.users(id) on delete cascade,
  category text not null check (category in ('attendance_exception', 'leave_status', 'overtime_status', 'shift_swap', 'payroll_locked', 'announcement', 'device_offline', 'system')),
  in_app_enabled boolean not null default true,
  email_enabled boolean not null default true,
  push_enabled boolean not null default false,
  whatsapp_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (organization_id, user_id, category)
);

create index if not exists notification_preferences_org_user_idx
  on public.notification_preferences (organization_id, user_id);

create or replace trigger notification_preferences_set_updated_at
  before update on public.notification_preferences
  for each row execute function private.set_updated_at();

-- 11. notification_deliveries (Auditable multi-channel delivery & provider dispatch receipts)
create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  channel text not null check (channel in ('in_app', 'email', 'push', 'whatsapp')),
  provider_name varchar(80) not null,
  template_id uuid references public.notification_templates(id) on delete set null,
  recipient_user_id uuid references public.users(id) on delete set null,
  recipient_address varchar(240),
  category text not null,
  subject varchar(240),
  rendered_body text not null,
  status text not null check (status in ('queued', 'sent', 'skipped', 'failed')),
  provider_message_id varchar(160),
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists notification_deliveries_org_created_idx
  on public.notification_deliveries (organization_id, created_at desc);
create index if not exists notification_deliveries_recipient_idx
  on public.notification_deliveries (recipient_user_id);
create index if not exists notification_deliveries_template_idx
  on public.notification_deliveries (template_id);
create index if not exists notification_deliveries_created_by_idx
  on public.notification_deliveries (created_by);
