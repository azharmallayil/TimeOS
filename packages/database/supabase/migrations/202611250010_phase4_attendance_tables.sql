-- Phase 4 Migration 10: Attendance Calculation Engine Schema (7 Core Tables)
-- Preserves immutable raw punches and tracks reproducible calculations & auditable corrections.

-- 1. attendance_rule_sets (Shift templates, rotational cycles, branch & employee policies, holidays)
create table if not exists public.attendance_rule_sets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name varchar(160) not null,
  code varchar(64) not null,
  description text,
  scope_type text not null default 'organization'
    check (scope_type in ('organization', 'branch', 'department', 'employee')),
  branch_id uuid references public.branches(id) on delete cascade,
  department_id uuid references public.departments(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete cascade,
  shift_type text not null default 'fixed'
    check (shift_type in ('fixed', 'flexible', 'rotational', 'overnight', 'multiple', 'split')),
  priority integer not null default 100,
  is_default boolean not null default false,
  is_active boolean not null default true,
  effective_from date,
  effective_to date,
  timezone varchar(64),
  punch_classification_mode text not null default 'hybrid'
    check (punch_classification_mode in ('hybrid', 'respect_device_direction', 'alternating_pairs', 'scheduled_window')),
  dedup_window_seconds integer not null default 60
    check (dedup_window_seconds >= 0 and dedup_window_seconds <= 3600),
  delayed_sync_threshold_seconds integer not null default 300
    check (delayed_sync_threshold_seconds >= 0),
  late_grace_minutes integer not null default 15
    check (late_grace_minutes >= 0 and late_grace_minutes <= 240),
  early_leave_grace_minutes integer not null default 10
    check (early_leave_grace_minutes >= 0 and early_leave_grace_minutes <= 240),
  grace_deduction_mode text not null default 'excess_only'
    check (grace_deduction_mode in ('excess_only', 'full_after_grace')),
  rounding_mode text not null default 'none'
    check (rounding_mode in ('none', 'nearest', 'floor', 'ceil')),
  rounding_interval_minutes integer not null default 15
    check (rounding_interval_minutes in (1, 5, 6, 10, 15, 30, 60)),
  round_punches boolean not null default false,
  round_work_minutes boolean not null default false,
  round_overtime_minutes boolean not null default true,
  break_mode text not null default 'unpaid_punched'
    check (break_mode in ('unpaid_punched', 'paid_punched', 'auto_deduct')),
  auto_deduct_break_minutes integer not null default 0
    check (auto_deduct_break_minutes >= 0 and auto_deduct_break_minutes <= 240),
  auto_deduct_after_minutes integer not null default 360
    check (auto_deduct_after_minutes >= 0),
  half_day_threshold_minutes integer not null default 240
    check (half_day_threshold_minutes >= 0),
  min_present_minutes integer not null default 60
    check (min_present_minutes >= 0),
  overtime_enabled boolean not null default true,
  overtime_threshold_minutes integer not null default 480
    check (overtime_threshold_minutes >= 0),
  overtime_grace_minutes integer not null default 15
    check (overtime_grace_minutes >= 0 and overtime_grace_minutes <= 240),
  holiday_work_as_overtime boolean not null default true,
  weekly_off_work_as_overtime boolean not null default true,
  weekly_off_days smallint[] not null default '{5,6}'::smallint[],
  schedule_blocks jsonb not null default '[{"label":"Regular Shift","startTime":"09:00","endTime":"17:00","isOvernight":false,"targetMinutes":480,"preShiftWindowMinutes":180,"postShiftWindowMinutes":240}]'::jsonb,
  rotation_anchor_date date,
  rotation_cycle jsonb not null default '[]'::jsonb,
  holidays jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code),
  constraint attendance_rule_sets_scope_check check (
    (scope_type = 'organization' and branch_id is null and department_id is null and employee_id is null)
    or (scope_type = 'branch' and branch_id is not null and employee_id is null)
    or (scope_type = 'department' and department_id is not null and employee_id is null)
    or (scope_type = 'employee' and employee_id is not null)
  ),
  constraint attendance_rule_sets_effective_dates_check check (
    effective_from is null or effective_to is null or effective_from <= effective_to
  )
);

create index if not exists attendance_rule_sets_org_active_idx
  on public.attendance_rule_sets (organization_id, is_active, scope_type, priority desc);
create index if not exists attendance_rule_sets_branch_idx on public.attendance_rule_sets (branch_id);
create index if not exists attendance_rule_sets_dept_idx on public.attendance_rule_sets (department_id);
create index if not exists attendance_rule_sets_emp_idx on public.attendance_rule_sets (employee_id);
create index if not exists attendance_rule_sets_created_by_idx on public.attendance_rule_sets (created_by);

create or replace trigger attendance_rule_sets_set_updated_at
  before update on public.attendance_rule_sets
  for each row execute function private.set_updated_at();

-- 2. attendance_calculation_runs (Reproducible batch/on-demand engine run audit trail)
create table if not exists public.attendance_calculation_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  triggered_by uuid references public.users(id) on delete set null,
  trigger_type text not null default 'worker_batch'
    check (trigger_type in ('worker_batch', 'manual_recalculate', 'adjustment_recalc', 'api_on_demand')),
  period_start date not null,
  period_end date not null,
  employee_ids uuid[] not null default '{}'::uuid[],
  engine_version varchar(32) not null,
  rule_snapshot_hash text not null,
  input_digest text not null,
  output_digest text not null,
  status text not null default 'running'
    check (status in ('running', 'completed', 'failed')),
  events_processed integer not null default 0,
  summaries_written integer not null default 0,
  exceptions_raised integer not null default 0,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint attendance_calc_runs_period_check check (period_start <= period_end)
);

create index if not exists attendance_calc_runs_org_created_idx
  on public.attendance_calculation_runs (organization_id, created_at desc);
create index if not exists attendance_calc_runs_branch_idx on public.attendance_calculation_runs (branch_id);
create index if not exists attendance_calc_runs_triggered_by_idx on public.attendance_calculation_runs (triggered_by);

-- 3. attendance_events (Immutable normalized event ledger linked to raw hardware/source punches)
create table if not exists public.attendance_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  employee_id uuid references public.employees(id) on delete set null,
  device_id uuid references public.devices(id) on delete set null,
  raw_transaction_id uuid unique references public.device_raw_transactions(id) on delete restrict,
  event_source text not null
    check (event_source in ('device', 'mobile', 'web', 'manual', 'import')),
  verification_mode text not null default 'unknown'
    check (verification_mode in ('password', 'fingerprint', 'rfid_card', 'face', 'palm', 'multi', 'mobile', 'manual', 'unknown')),
  occurred_at_utc timestamptz not null,
  server_received_at_utc timestamptz not null default now(),
  device_local_timestamp text,
  device_timezone text not null default 'UTC',
  device_timezone_offset text,
  employee_timezone text not null default 'UTC',
  employee_local_date date not null,
  work_date date,
  device_direction text not null default 'unknown'
    check (device_direction in ('check_in', 'check_out', 'break_out', 'break_in', 'overtime_in', 'overtime_out', 'unknown')),
  classified_direction text not null default 'unknown'
    check (classified_direction in ('in', 'out', 'break_start', 'break_end', 'overtime_start', 'overtime_end', 'ignored_duplicate', 'unknown')),
  classification_reason text,
  is_duplicate boolean not null default false,
  duplicate_of_event_id uuid references public.attendance_events(id) on delete set null,
  sync_delay_seconds integer not null default 0,
  device_transaction_id text,
  payload_hash text not null,
  raw_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists attendance_events_org_occurred_idx
  on public.attendance_events (organization_id, occurred_at_utc desc);
create index if not exists attendance_events_emp_occurred_idx
  on public.attendance_events (employee_id, occurred_at_utc asc);
create index if not exists attendance_events_emp_local_date_idx
  on public.attendance_events (organization_id, employee_id, employee_local_date);
create index if not exists attendance_events_branch_idx on public.attendance_events (branch_id);
create index if not exists attendance_events_device_idx on public.attendance_events (device_id);
create index if not exists attendance_events_dup_of_idx on public.attendance_events (duplicate_of_event_id);
create unique index if not exists attendance_events_org_payload_uniq
  on public.attendance_events (organization_id, payload_hash);

-- 4. attendance_daily_summaries (Calculated reproducible daily attendance summaries)
create table if not exists public.attendance_daily_summaries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  employee_id uuid not null references public.employees(id) on delete cascade,
  work_date date not null,
  employee_timezone text not null default 'UTC',
  rule_set_id uuid references public.attendance_rule_sets(id) on delete set null,
  calculation_run_id uuid references public.attendance_calculation_runs(id) on delete set null,
  shift_type text,
  shift_label text,
  scheduled_start_utc timestamptz,
  scheduled_end_utc timestamptz,
  scheduled_minutes integer not null default 0,
  first_in_utc timestamptz,
  first_in_local text,
  first_in_offset text,
  last_out_utc timestamptz,
  last_out_local text,
  last_out_offset text,
  gross_work_minutes integer not null default 0,
  break_minutes integer not null default 0,
  net_work_minutes integer not null default 0,
  overtime_minutes integer not null default 0,
  late_minutes integer not null default 0,
  early_leave_minutes integer not null default 0,
  punch_count integer not null default 0,
  duplicate_punch_count integer not null default 0,
  status text not null
    check (status in ('present', 'absent', 'half_day', 'late', 'early_leave', 'on_leave', 'holiday', 'weekend', 'incomplete')),
  is_holiday boolean not null default false,
  holiday_name text,
  is_weekly_off boolean not null default false,
  has_open_exception boolean not null default false,
  has_adjustments boolean not null default false,
  applied_adjustment_ids uuid[] not null default '{}'::uuid[],
  calculation_notes jsonb not null default '[]'::jsonb,
  calculated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, employee_id, work_date)
);

create index if not exists attendance_daily_org_date_idx
  on public.attendance_daily_summaries (organization_id, work_date desc);
create index if not exists attendance_daily_emp_date_idx
  on public.attendance_daily_summaries (employee_id, work_date desc);
create index if not exists attendance_daily_branch_idx on public.attendance_daily_summaries (branch_id);
create index if not exists attendance_daily_rule_set_idx on public.attendance_daily_summaries (rule_set_id);
create index if not exists attendance_daily_calc_run_idx on public.attendance_daily_summaries (calculation_run_id);

create or replace trigger attendance_daily_summaries_set_updated_at
  before update on public.attendance_daily_summaries
  for each row execute function private.set_updated_at();

-- 5. attendance_segments (Paired work, break, and overtime segments per daily summary)
create table if not exists public.attendance_segments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  daily_summary_id uuid not null references public.attendance_daily_summaries(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  calculation_run_id uuid references public.attendance_calculation_runs(id) on delete set null,
  work_date date not null,
  segment_index integer not null,
  segment_type text not null check (segment_type in ('work', 'break', 'overtime')),
  shift_block_label text,
  start_event_id uuid references public.attendance_events(id) on delete set null,
  end_event_id uuid references public.attendance_events(id) on delete set null,
  start_time_utc timestamptz,
  end_time_utc timestamptz,
  start_local_timestamp text,
  end_local_timestamp text,
  duration_minutes integer not null default 0,
  is_paid boolean not null default true,
  is_auto_deducted boolean not null default false,
  is_incomplete boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (daily_summary_id, segment_index)
);

create index if not exists attendance_segments_org_date_idx
  on public.attendance_segments (organization_id, work_date desc);
create index if not exists attendance_segments_branch_idx on public.attendance_segments (branch_id);
create index if not exists attendance_segments_emp_idx on public.attendance_segments (employee_id);
create index if not exists attendance_segments_calc_run_idx on public.attendance_segments (calculation_run_id);
create index if not exists attendance_segments_start_event_idx on public.attendance_segments (start_event_id);
create index if not exists attendance_segments_end_event_idx on public.attendance_segments (end_event_id);

-- 6. attendance_exceptions (Detected calculation anomalies awaiting review or waiver)
create table if not exists public.attendance_exceptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  daily_summary_id uuid references public.attendance_daily_summaries(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete cascade,
  event_id uuid references public.attendance_events(id) on delete set null,
  calculation_run_id uuid references public.attendance_calculation_runs(id) on delete set null,
  work_date date not null,
  exception_type text not null check (exception_type in (
    'missing_in',
    'missing_out',
    'missing_break_end',
    'late_arrival',
    'early_departure',
    'absence',
    'half_day',
    'duplicate_punch',
    'unmapped_employee',
    'delayed_sync',
    'ambiguous_direction',
    'unscheduled_work'
  )),
  severity text not null default 'warning' check (severity in ('info', 'warning', 'critical')),
  status text not null default 'open' check (status in ('open', 'acknowledged', 'waived', 'resolved')),
  minutes_impact integer not null default 0,
  description text not null,
  resolved_by_adjustment_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists attendance_exceptions_org_status_idx
  on public.attendance_exceptions (organization_id, status, work_date desc);
create index if not exists attendance_exceptions_branch_idx on public.attendance_exceptions (branch_id);
create index if not exists attendance_exceptions_summary_idx on public.attendance_exceptions (daily_summary_id);
create index if not exists attendance_exceptions_emp_idx on public.attendance_exceptions (employee_id);
create index if not exists attendance_exceptions_event_idx on public.attendance_exceptions (event_id);
create index if not exists attendance_exceptions_calc_run_idx on public.attendance_exceptions (calculation_run_id);

create or replace trigger attendance_exceptions_set_updated_at
  before update on public.attendance_exceptions
  for each row execute function private.set_updated_at();

-- 7. attendance_adjustments (Separate, auditable HR correction workflows; raw events remain untouched)
create table if not exists public.attendance_adjustments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  employee_id uuid not null references public.employees(id) on delete cascade,
  daily_summary_id uuid references public.attendance_daily_summaries(id) on delete set null,
  target_event_id uuid references public.attendance_events(id) on delete set null,
  target_exception_id uuid references public.attendance_exceptions(id) on delete set null,
  work_date date not null,
  adjustment_type text not null check (adjustment_type in (
    'add_punch',
    'reclassify_punch',
    'ignore_punch',
    'override_punch_time',
    'override_daily_summary',
    'waive_exception',
    'excuse_absence'
  )),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'reverted')),
  reason text not null,
  original_snapshot jsonb not null default '{}'::jsonb,
  adjustment_payload jsonb not null default '{}'::jsonb,
  requested_by uuid not null references public.users(id) on delete restrict,
  approved_by uuid references public.users(id) on delete set null,
  approved_at timestamptz,
  rejected_by uuid references public.users(id) on delete set null,
  rejected_at timestamptz,
  rejection_reason text,
  reverted_by uuid references public.users(id) on delete set null,
  reverted_at timestamptz,
  revert_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.attendance_exceptions
  add constraint attendance_exceptions_adjustment_fk
  foreign key (resolved_by_adjustment_id) references public.attendance_adjustments(id) on delete set null;

create index if not exists attendance_exceptions_adjustment_idx
  on public.attendance_exceptions (resolved_by_adjustment_id)
  where resolved_by_adjustment_id is not null;

create index if not exists attendance_adjustments_org_date_idx
  on public.attendance_adjustments (organization_id, work_date desc);
create index if not exists attendance_adjustments_emp_date_idx
  on public.attendance_adjustments (employee_id, work_date desc);
create index if not exists attendance_adjustments_branch_idx on public.attendance_adjustments (branch_id);
create index if not exists attendance_adjustments_summary_idx on public.attendance_adjustments (daily_summary_id);
create index if not exists attendance_adjustments_event_idx on public.attendance_adjustments (target_event_id);
create index if not exists attendance_adjustments_exception_idx on public.attendance_adjustments (target_exception_id);
create index if not exists attendance_adjustments_requested_by_idx on public.attendance_adjustments (requested_by);
create index if not exists attendance_adjustments_approved_by_idx on public.attendance_adjustments (approved_by);
create index if not exists attendance_adjustments_rejected_by_idx on public.attendance_adjustments (rejected_by);
create index if not exists attendance_adjustments_reverted_by_idx on public.attendance_adjustments (reverted_by);

create or replace trigger attendance_adjustments_set_updated_at
  before update on public.attendance_adjustments
  for each row execute function private.set_updated_at();

-- Immutability guards: raw hardware logs & normalized events must never be tampered with
create or replace function private.prevent_attendance_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'attendance_events is an append-only ledger; create an attendance_adjustments record instead';
end;
$$;

create or replace trigger attendance_events_immutable_guard
  before update or delete on public.attendance_events
  for each row execute function private.prevent_attendance_event_mutation();

create or replace function private.protect_raw_transaction_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'device_raw_transactions rows are immutable and cannot be deleted';
  end if;

  if new.organization_id is distinct from old.organization_id
    or new.device_id is distinct from old.device_id
    or new.device_serial_number is distinct from old.device_serial_number
    or new.employee_device_identifier is distinct from old.employee_device_identifier
    or new.device_timestamp_raw is distinct from old.device_timestamp_raw
    or new.device_timestamp_utc is distinct from old.device_timestamp_utc
    or new.device_timezone is distinct from old.device_timezone
    or new.punch_type is distinct from old.punch_type
    or new.punch_state_raw is distinct from old.punch_state_raw
    or new.verification_mode is distinct from old.verification_mode
    or new.verify_mode_raw is distinct from old.verify_mode_raw
    or new.device_transaction_id is distinct from old.device_transaction_id
    or new.payload_hash is distinct from old.payload_hash
    or new.raw_payload is distinct from old.raw_payload
    or new.server_received_at is distinct from old.server_received_at then
    raise exception 'Raw fields on device_raw_transactions are immutable';
  end if;

  return new;
end;
$$;

create or replace trigger device_raw_transactions_immutable_guard
  before update or delete on public.device_raw_transactions
  for each row execute function private.protect_raw_transaction_fields();
