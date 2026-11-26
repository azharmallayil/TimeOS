-- Phase 2 Migration 1: Multi-tenant SaaS Core Schema (20 core tables + organization_invitations)
-- All tenant-owned tables strictly include organization_id.

-- Reusable updated_at trigger function (fixed search_path for security)
create schema if not exists private;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

-- 1. organizations
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name varchar(200) not null,
  slug varchar(60) not null unique,
  status varchar(24) not null default 'active'
    check (status in ('active', 'suspended', 'pending_approval', 'archived')),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organizations_slug_format check (slug ~ '^[a-z0-9-]+$')
);

-- 2. organization_settings
create table public.organization_settings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations(id) on delete cascade,
  timezone varchar(64) not null default 'UTC',
  date_format varchar(24) not null default 'yyyy-MM-dd',
  time_format varchar(8) not null default '24h' check (time_format in ('12h', '24h')),
  week_start_day smallint not null default 0 check (week_start_day between 0 and 6),
  retention_days integer not null default 365 check (retention_days >= 30 and retention_days <= 3650),
  features jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. subscription_plans (configurable limits without hard-coded commercial pricing)
create table public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code varchar(40) not null unique,
  name varchar(120) not null,
  description text,
  max_employees integer not null default 25 check (max_employees > 0),
  max_devices integer not null default 5 check (max_devices > 0),
  max_branches integer not null default 3 check (max_branches > 0),
  trial_days integer not null default 14 check (trial_days >= 0),
  enabled_modules jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. organization_subscriptions
create table public.organization_subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations(id) on delete cascade,
  plan_id uuid not null references public.subscription_plans(id),
  status varchar(24) not null default 'trial'
    check (status in ('trial', 'active', 'past_due', 'suspended', 'cancelled', 'expired')),
  starts_at timestamptz not null default now(),
  trial_ends_at timestamptz,
  ends_at timestamptz,
  max_employees_override integer,
  max_devices_override integer,
  max_branches_override integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. branches
create table public.branches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name varchar(200) not null,
  code varchar(50) not null,
  address text,
  city varchar(100),
  country varchar(100),
  timezone varchar(64) not null default 'UTC',
  latitude numeric(10,7),
  longitude numeric(10,7),
  is_headquarters boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

-- 6. locations
create table public.locations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  name varchar(200) not null,
  code varchar(50) not null,
  address text,
  latitude numeric(10,7),
  longitude numeric(10,7),
  geofence_radius_meters integer check (geofence_radius_meters is null or geofence_radius_meters > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

-- 7. departments
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name varchar(200) not null,
  code varchar(50) not null,
  parent_id uuid references public.departments(id) on delete set null,
  manager_employee_id uuid,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

-- 8. cost_centers
create table public.cost_centers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name varchar(200) not null,
  code varchar(50) not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

-- 11. users (server-managed mirror of auth.users — no client-writable role fields)
create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email varchar(255) not null,
  is_platform_admin boolean not null default false,
  is_active boolean not null default true,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 12. user_profiles
create table public.user_profiles (
  id uuid primary key references public.users(id) on delete cascade,
  first_name varchar(100) not null default '',
  last_name varchar(100) not null default '',
  display_name varchar(200),
  phone varchar(30),
  avatar_url text,
  preferred_locale varchar(16) not null default 'en',
  preferred_timezone varchar(64),
  default_organization_id uuid references public.organizations(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 13. roles
create table public.roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  code varchar(50) not null,
  name varchar(120) not null,
  description text,
  hierarchy_level integer not null default 10,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index roles_system_code_uidx
  on public.roles (code) where organization_id is null;
create unique index roles_org_code_uidx
  on public.roles (organization_id, code) where organization_id is not null;

-- 14. permissions
create table public.permissions (
  id uuid primary key default gen_random_uuid(),
  code varchar(80) not null unique,
  module varchar(50) not null,
  description text,
  created_at timestamptz not null default now()
);

-- 15. role_permissions
create table public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (role_id, permission_id)
);

-- 9. employees
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_code varchar(50) not null,
  first_name varchar(100) not null,
  last_name varchar(100) not null,
  email varchar(255),
  phone varchar(30),
  status varchar(24) not null default 'active'
    check (status in ('active', 'inactive', 'suspended', 'terminated', 'on_probation')),
  department_id uuid references public.departments(id) on delete set null,
  branch_id uuid references public.branches(id) on delete set null,
  location_id uuid references public.locations(id) on delete set null,
  cost_center_id uuid references public.cost_centers(id) on delete set null,
  position_title varchar(200),
  manager_id uuid references public.employees(id) on delete set null,
  timezone varchar(64),
  hire_date date not null default current_date,
  termination_date date,
  user_id uuid references public.users(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, employee_code)
);

alter table public.departments
  add constraint departments_manager_employee_fk
  foreign key (manager_employee_id) references public.employees(id) on delete set null;

-- 10. employee_documents
create table public.employee_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  document_type varchar(60) not null,
  title varchar(200) not null,
  document_number varchar(100),
  storage_path text,
  issued_on date,
  expires_on date,
  status varchar(24) not null default 'valid'
    check (status in ('valid', 'expiring_soon', 'expired', 'archived')),
  uploaded_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 16. user_organization_memberships
create table public.user_organization_memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role_id uuid not null references public.roles(id),
  employee_id uuid references public.employees(id) on delete set null,
  status varchar(24) not null default 'active'
    check (status in ('invited', 'active', 'suspended', 'revoked')),
  branch_scope_mode varchar(16) not null default 'all'
    check (branch_scope_mode in ('all', 'assigned')),
  is_active boolean not null default true,
  invited_by uuid references public.users(id) on delete set null,
  joined_at timestamptz default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

-- 17. user_branch_assignments
create table public.user_branch_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  membership_id uuid not null references public.user_organization_memberships(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (membership_id, branch_id)
);

-- 18. approval_workflows
create table public.approval_workflows (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name varchar(200) not null,
  entity_type varchar(40) not null
    check (entity_type in ('leave', 'overtime', 'attendance_correction', 'shift_swap')),
  branch_id uuid references public.branches(id) on delete set null,
  department_id uuid references public.departments(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 19. approval_steps
create table public.approval_steps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workflow_id uuid not null references public.approval_workflows(id) on delete cascade,
  step_order integer not null check (step_order > 0),
  approver_type varchar(30) not null
    check (approver_type in ('reporting_manager', 'role', 'specific_user')),
  approver_role_id uuid references public.roles(id) on delete set null,
  approver_user_id uuid references public.users(id) on delete set null,
  require_all boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workflow_id, step_order)
);

-- 20. audit_logs
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  actor_user_id uuid references public.users(id) on delete set null,
  action varchar(100) not null,
  entity_type varchar(60) not null,
  entity_id uuid,
  ip_address inet,
  user_agent text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 21. organization_invitations (supports invitation-based onboarding)
create table public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email varchar(255) not null,
  role_id uuid not null references public.roles(id),
  branch_ids uuid[] not null default '{}',
  token_hash varchar(128) not null unique,
  status varchar(24) not null default 'pending'
    check (status in ('pending', 'accepted', 'revoked', 'expired')),
  invited_by uuid references public.users(id) on delete set null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes for foreign keys, tenant queries, and RLS performance
create index branches_org_idx on public.branches (organization_id);
create index locations_org_branch_idx on public.locations (organization_id, branch_id);
create index departments_org_idx on public.departments (organization_id);
create index departments_parent_idx on public.departments (parent_id) where parent_id is not null;
create index cost_centers_org_idx on public.cost_centers (organization_id);

create index employees_org_idx on public.employees (organization_id);
create index employees_org_branch_idx on public.employees (organization_id, branch_id);
create index employees_org_dept_idx on public.employees (organization_id, department_id);
create index employees_user_idx on public.employees (user_id) where user_id is not null;
create index employees_manager_idx on public.employees (manager_id) where manager_id is not null;

create index employee_documents_org_emp_idx on public.employee_documents (organization_id, employee_id);
create index employee_documents_expiry_idx on public.employee_documents (organization_id, expires_on)
  where expires_on is not null;

create index memberships_user_active_idx
  on public.user_organization_memberships (user_id, organization_id)
  where status = 'active' and is_active = true;
create index memberships_org_idx on public.user_organization_memberships (organization_id);
create index memberships_role_idx on public.user_organization_memberships (role_id);

create index user_branch_assignments_user_org_idx
  on public.user_branch_assignments (user_id, organization_id, branch_id);
create index user_branch_assignments_branch_idx on public.user_branch_assignments (branch_id);

create index approval_workflows_org_idx on public.approval_workflows (organization_id, entity_type);
create index approval_steps_workflow_idx on public.approval_steps (workflow_id, step_order);
create index audit_logs_org_created_idx on public.audit_logs (organization_id, created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_user_id) where actor_user_id is not null;
create index org_invitations_org_email_idx on public.organization_invitations (organization_id, lower(email));
create index org_subscriptions_plan_idx on public.organization_subscriptions (plan_id);
create index role_permissions_perm_idx on public.role_permissions (permission_id);
create index user_profiles_default_org_idx on public.user_profiles (default_organization_id)
  where default_organization_id is not null;

-- Attach updated_at triggers
create trigger set_organizations_updated_at before update on public.organizations
  for each row execute function private.set_updated_at();
create trigger set_org_settings_updated_at before update on public.organization_settings
  for each row execute function private.set_updated_at();
create trigger set_sub_plans_updated_at before update on public.subscription_plans
  for each row execute function private.set_updated_at();
create trigger set_org_subs_updated_at before update on public.organization_subscriptions
  for each row execute function private.set_updated_at();
create trigger set_branches_updated_at before update on public.branches
  for each row execute function private.set_updated_at();
create trigger set_locations_updated_at before update on public.locations
  for each row execute function private.set_updated_at();
create trigger set_departments_updated_at before update on public.departments
  for each row execute function private.set_updated_at();
create trigger set_cost_centers_updated_at before update on public.cost_centers
  for each row execute function private.set_updated_at();
create trigger set_users_updated_at before update on public.users
  for each row execute function private.set_updated_at();
create trigger set_user_profiles_updated_at before update on public.user_profiles
  for each row execute function private.set_updated_at();
create trigger set_roles_updated_at before update on public.roles
  for each row execute function private.set_updated_at();
create trigger set_employees_updated_at before update on public.employees
  for each row execute function private.set_updated_at();
create trigger set_employee_docs_updated_at before update on public.employee_documents
  for each row execute function private.set_updated_at();
create trigger set_memberships_updated_at before update on public.user_organization_memberships
  for each row execute function private.set_updated_at();
create trigger set_approval_workflows_updated_at before update on public.approval_workflows
  for each row execute function private.set_updated_at();
create trigger set_approval_steps_updated_at before update on public.approval_steps
  for each row execute function private.set_updated_at();
create trigger set_org_invitations_updated_at before update on public.organization_invitations
  for each row execute function private.set_updated_at();
