-- Phase 5 Migration 12: HR & Workforce Management Tables
-- Covers Shift Templates/Patterns, Monthly/Weekly Roster, Shift Swaps, Leave Types/Balances/Accruals/Requests,
-- Overtime Rules/Requests, Multi-Scope Holidays, and Announcements.

-- 1. shift_templates
create table if not exists public.shift_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  rule_set_id uuid references public.attendance_rule_sets(id) on delete set null,
  name varchar(160) not null,
  code varchar(64) not null,
  shift_type text not null default 'fixed'
    check (shift_type in ('fixed', 'flexible', 'rotational', 'overnight', 'multiple', 'split')),
  color_hex varchar(16) not null default '#10b981',
  start_time varchar(5) not null,
  end_time varchar(5) not null,
  is_overnight boolean not null default false,
  break_minutes integer not null default 0 check (break_minutes >= 0 and break_minutes <= 360),
  paid_break boolean not null default false,
  grace_late_minutes integer not null default 15 check (grace_late_minutes >= 0 and grace_late_minutes <= 240),
  grace_early_minutes integer not null default 10 check (grace_early_minutes >= 0 and grace_early_minutes <= 240),
  schedule_blocks jsonb not null default '[]'::jsonb,
  min_staff_count integer not null default 0 check (min_staff_count >= 0),
  min_rest_hours_before numeric(4,2) not null default 8.00 check (min_rest_hours_before >= 0),
  is_active boolean not null default true,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create index if not exists shift_templates_org_idx on public.shift_templates (organization_id, is_active);
create index if not exists shift_templates_branch_idx on public.shift_templates (branch_id);
create index if not exists shift_templates_rule_set_idx on public.shift_templates (rule_set_id);
create index if not exists shift_templates_created_by_idx on public.shift_templates (created_by);

create or replace trigger shift_templates_set_updated_at
  before update on public.shift_templates
  for each row execute function private.set_updated_at();

-- 2. shift_patterns (repeating multi-day rotation patterns)
create table if not exists public.shift_patterns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  name varchar(160) not null,
  code varchar(64) not null,
  description text,
  anchor_date date not null,
  cycle_days integer not null check (cycle_days >= 1 and cycle_days <= 90),
  pattern_entries jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create index if not exists shift_patterns_org_idx on public.shift_patterns (organization_id, is_active);
create index if not exists shift_patterns_branch_idx on public.shift_patterns (branch_id);
create index if not exists shift_patterns_created_by_idx on public.shift_patterns (created_by);

create or replace trigger shift_patterns_set_updated_at
  before update on public.shift_patterns
  for each row execute function private.set_updated_at();

-- 3. roster_entries (weekly & monthly shift schedule grid)
create table if not exists public.roster_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  employee_id uuid not null references public.employees(id) on delete cascade,
  roster_date date not null,
  shift_template_id uuid references public.shift_templates(id) on delete set null,
  shift_pattern_id uuid references public.shift_patterns(id) on delete set null,
  rule_set_id uuid references public.attendance_rule_sets(id) on delete set null,
  shift_name varchar(160) not null,
  start_time varchar(5),
  end_time varchar(5),
  is_overnight boolean not null default false,
  is_off_day boolean not null default false,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'swapped', 'cancelled', 'completed')),
  notes text,
  assigned_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, employee_id, roster_date)
);

create index if not exists roster_entries_org_date_idx on public.roster_entries (organization_id, roster_date);
create index if not exists roster_entries_emp_date_idx on public.roster_entries (employee_id, roster_date);
create index if not exists roster_entries_branch_idx on public.roster_entries (branch_id);
create index if not exists roster_entries_template_idx on public.roster_entries (shift_template_id);
create index if not exists roster_entries_pattern_idx on public.roster_entries (shift_pattern_id);
create index if not exists roster_entries_rule_set_idx on public.roster_entries (rule_set_id);
create index if not exists roster_entries_assigned_by_idx on public.roster_entries (assigned_by);

create or replace trigger roster_entries_set_updated_at
  before update on public.roster_entries
  for each row execute function private.set_updated_at();

-- 4. roster_history (immutable audit history of roster assignments & swaps)
create table if not exists public.roster_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  roster_entry_id uuid references public.roster_entries(id) on delete set null,
  employee_id uuid not null references public.employees(id) on delete cascade,
  roster_date date not null,
  action text not null check (action in ('assigned', 'updated', 'bulk_assigned', 'swapped', 'cancelled')),
  previous_snapshot jsonb not null default '{}'::jsonb,
  new_snapshot jsonb not null default '{}'::jsonb,
  actor_user_id uuid references public.users(id) on delete set null,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists roster_history_org_created_idx on public.roster_history (organization_id, created_at desc);
create index if not exists roster_history_roster_entry_idx on public.roster_history (roster_entry_id);
create index if not exists roster_history_emp_idx on public.roster_history (employee_id);
create index if not exists roster_history_actor_idx on public.roster_history (actor_user_id);

-- 5. shift_swap_requests (employee swap requests + peer/manager approval)
create table if not exists public.shift_swap_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  requester_employee_id uuid not null references public.employees(id) on delete cascade,
  requester_roster_id uuid not null references public.roster_entries(id) on delete cascade,
  requester_date date not null,
  target_employee_id uuid not null references public.employees(id) on delete cascade,
  target_roster_id uuid not null references public.roster_entries(id) on delete cascade,
  target_date date not null,
  reason text not null,
  status text not null default 'pending_peer'
    check (status in ('pending_peer', 'pending_manager', 'approved', 'rejected', 'cancelled')),
  peer_responded_at timestamptz,
  manager_reviewed_by uuid references public.users(id) on delete set null,
  manager_reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shift_swap_diff_employees_check check (requester_employee_id <> target_employee_id)
);

create index if not exists shift_swap_requests_org_status_idx on public.shift_swap_requests (organization_id, status);
create index if not exists shift_swap_requests_branch_idx on public.shift_swap_requests (branch_id);
create index if not exists shift_swap_requests_req_emp_idx on public.shift_swap_requests (requester_employee_id);
create index if not exists shift_swap_requests_req_roster_idx on public.shift_swap_requests (requester_roster_id);
create index if not exists shift_swap_requests_tgt_emp_idx on public.shift_swap_requests (target_employee_id);
create index if not exists shift_swap_requests_tgt_roster_idx on public.shift_swap_requests (target_roster_id);
create index if not exists shift_swap_requests_manager_idx on public.shift_swap_requests (manager_reviewed_by);

create or replace trigger shift_swap_requests_set_updated_at
  before update on public.shift_swap_requests
  for each row execute function private.set_updated_at();

-- 6. leave_types (annual, sick, emergency, unpaid + custom organization leave types)
create table if not exists public.leave_types (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name varchar(120) not null,
  code varchar(40) not null,
  category text not null default 'custom'
    check (category in ('annual', 'sick', 'emergency', 'unpaid', 'custom')),
  is_paid boolean not null default true,
  default_annual_days numeric(6,2) not null default 0 check (default_annual_days >= 0),
  monthly_accrual_days numeric(6,2) not null default 0 check (monthly_accrual_days >= 0),
  max_carryover_days numeric(6,2) not null default 0 check (max_carryover_days >= 0),
  requires_approval boolean not null default true,
  requires_document boolean not null default false,
  allow_negative_balance boolean not null default false,
  min_notice_days integer not null default 0 check (min_notice_days >= 0),
  color_hex varchar(16) not null default '#0d9488',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create index if not exists leave_types_org_idx on public.leave_types (organization_id, is_active);

create or replace trigger leave_types_set_updated_at
  before update on public.leave_types
  for each row execute function private.set_updated_at();

-- 7. leave_balances
create table if not exists public.leave_balances (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  leave_type_id uuid not null references public.leave_types(id) on delete cascade,
  balance_year integer not null check (balance_year >= 2020 and balance_year <= 2100),
  entitled_days numeric(6,2) not null default 0,
  accrued_days numeric(6,2) not null default 0,
  carried_over_days numeric(6,2) not null default 0,
  used_days numeric(6,2) not null default 0,
  pending_days numeric(6,2) not null default 0,
  adjusted_days numeric(6,2) not null default 0,
  last_accrued_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, employee_id, leave_type_id, balance_year)
);

create index if not exists leave_balances_org_year_idx on public.leave_balances (organization_id, balance_year);
create index if not exists leave_balances_emp_idx on public.leave_balances (employee_id);
create index if not exists leave_balances_type_idx on public.leave_balances (leave_type_id);

create or replace trigger leave_balances_set_updated_at
  before update on public.leave_balances
  for each row execute function private.set_updated_at();

-- 8. leave_accrual_logs
create table if not exists public.leave_accrual_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  leave_type_id uuid not null references public.leave_types(id) on delete cascade,
  leave_balance_id uuid not null references public.leave_balances(id) on delete cascade,
  accrual_year integer not null,
  accrual_month integer check (accrual_month is null or (accrual_month between 1 and 12)),
  days_delta numeric(6,2) not null,
  accrual_type text not null
    check (accrual_type in ('monthly_accrual', 'annual_grant', 'carryover', 'manual_adjustment', 'leave_deduction', 'leave_refund')),
  notes text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists leave_accrual_logs_org_idx on public.leave_accrual_logs (organization_id, created_at desc);
create index if not exists leave_accrual_logs_emp_idx on public.leave_accrual_logs (employee_id);
create index if not exists leave_accrual_logs_type_idx on public.leave_accrual_logs (leave_type_id);
create index if not exists leave_accrual_logs_bal_idx on public.leave_accrual_logs (leave_balance_id);
create index if not exists leave_accrual_logs_created_by_idx on public.leave_accrual_logs (created_by);

-- 9. leave_requests (multi-level approval workflow supported)
create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  employee_id uuid not null references public.employees(id) on delete cascade,
  leave_type_id uuid not null references public.leave_types(id) on delete restrict,
  start_date date not null,
  end_date date not null,
  is_half_day boolean not null default false,
  half_day_period text check (half_day_period is null or half_day_period in ('morning', 'afternoon')),
  total_days numeric(6,2) not null check (total_days > 0),
  reason text not null,
  attachment_url text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  workflow_id uuid references public.approval_workflows(id) on delete set null,
  current_step integer not null default 1,
  total_steps integer not null default 1,
  approval_history jsonb not null default '[]'::jsonb,
  final_decision_by uuid references public.users(id) on delete set null,
  final_decision_at timestamptz,
  rejection_reason text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint leave_requests_dates_check check (start_date <= end_date)
);

create index if not exists leave_requests_org_status_idx on public.leave_requests (organization_id, status, start_date);
create index if not exists leave_requests_branch_idx on public.leave_requests (branch_id);
create index if not exists leave_requests_emp_idx on public.leave_requests (employee_id, start_date desc);
create index if not exists leave_requests_type_idx on public.leave_requests (leave_type_id);
create index if not exists leave_requests_workflow_idx on public.leave_requests (workflow_id);
create index if not exists leave_requests_decision_by_idx on public.leave_requests (final_decision_by);
create index if not exists leave_requests_created_by_idx on public.leave_requests (created_by);

create or replace trigger leave_requests_set_updated_at
  before update on public.leave_requests
  for each row execute function private.set_updated_at();

-- 10. overtime_rules
create table if not exists public.overtime_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  name varchar(160) not null,
  code varchar(64) not null,
  weekday_multiplier numeric(4,2) not null default 1.50 check (weekday_multiplier >= 1),
  weekend_multiplier numeric(4,2) not null default 2.00 check (weekend_multiplier >= 1),
  holiday_multiplier numeric(4,2) not null default 2.50 check (holiday_multiplier >= 1),
  min_block_minutes integer not null default 30 check (min_block_minutes >= 0),
  max_daily_minutes integer not null default 240 check (max_daily_minutes >= 0),
  max_monthly_minutes integer not null default 3600 check (max_monthly_minutes >= 0),
  requires_pre_approval boolean not null default true,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create index if not exists overtime_rules_org_idx on public.overtime_rules (organization_id, is_active);
create index if not exists overtime_rules_branch_idx on public.overtime_rules (branch_id);

create or replace trigger overtime_rules_set_updated_at
  before update on public.overtime_rules
  for each row execute function private.set_updated_at();

-- 11. overtime_requests
create table if not exists public.overtime_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  employee_id uuid not null references public.employees(id) on delete cascade,
  overtime_rule_id uuid references public.overtime_rules(id) on delete set null,
  work_date date not null,
  start_time varchar(5),
  end_time varchar(5),
  requested_minutes integer not null check (requested_minutes > 0 and requested_minutes <= 1440),
  approved_minutes integer not null default 0 check (approved_minutes >= 0 and approved_minutes <= 1440),
  calculated_minutes integer not null default 0 check (calculated_minutes >= 0),
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  workflow_id uuid references public.approval_workflows(id) on delete set null,
  current_step integer not null default 1,
  total_steps integer not null default 1,
  approval_history jsonb not null default '[]'::jsonb,
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists overtime_requests_org_date_idx on public.overtime_requests (organization_id, work_date desc);
create index if not exists overtime_requests_branch_idx on public.overtime_requests (branch_id);
create index if not exists overtime_requests_emp_date_idx on public.overtime_requests (employee_id, work_date desc);
create index if not exists overtime_requests_rule_idx on public.overtime_requests (overtime_rule_id);
create index if not exists overtime_requests_workflow_idx on public.overtime_requests (workflow_id);
create index if not exists overtime_requests_reviewed_by_idx on public.overtime_requests (reviewed_by);
create index if not exists overtime_requests_created_by_idx on public.overtime_requests (created_by);

create or replace trigger overtime_requests_set_updated_at
  before update on public.overtime_requests
  for each row execute function private.set_updated_at();

-- 12. holidays (National, Company, Branch-specific, and Employee-specific calendars)
create table if not exists public.holidays (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  scope text not null default 'company' check (scope in ('national', 'company', 'branch', 'employee')),
  branch_id uuid references public.branches(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete cascade,
  country_code varchar(8),
  holiday_date date not null,
  holiday_year integer not null,
  name varchar(160) not null,
  is_paid boolean not null default true,
  overtime_multiplier numeric(4,2) not null default 2.00 check (overtime_multiplier >= 1),
  is_recurring boolean not null default false,
  description text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint holidays_scope_target_check check (
    (scope in ('national', 'company') and branch_id is null and employee_id is null)
    or (scope = 'branch' and branch_id is not null and employee_id is null)
    or (scope = 'employee' and employee_id is not null)
  )
);

create index if not exists holidays_org_date_idx on public.holidays (organization_id, holiday_date);
create index if not exists holidays_branch_idx on public.holidays (branch_id);
create index if not exists holidays_emp_idx on public.holidays (employee_id);
create index if not exists holidays_created_by_idx on public.holidays (created_by);

create or replace trigger holidays_set_updated_at
  before update on public.holidays
  for each row execute function private.set_updated_at();

-- 13. announcements (Employee Self-Service & organization workforce announcements)
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  title varchar(200) not null,
  body text not null,
  priority text not null default 'normal' check (priority in ('normal', 'important', 'urgent')),
  published_at timestamptz not null default now(),
  expires_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists announcements_org_pub_idx on public.announcements (organization_id, is_active, published_at desc);
create index if not exists announcements_branch_idx on public.announcements (branch_id);
create index if not exists announcements_created_by_idx on public.announcements (created_by);

create or replace trigger announcements_set_updated_at
  before update on public.announcements
  for each row execute function private.set_updated_at();
