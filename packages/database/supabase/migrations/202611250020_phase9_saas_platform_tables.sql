-- Phase 9 Migration 20: Commercial Multi-Tenant SaaS Administration, Usage Snapshots, Support Grants & Platform Audit Logs

-- 1. Extend organizations with approval, suspension, and activity metadata
alter table public.organizations
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references public.users(id) on delete set null,
  add column if not exists suspended_at timestamptz,
  add column if not exists suspended_by uuid references public.users(id) on delete set null,
  add column if not exists suspension_reason text,
  add column if not exists contact_email varchar(255),
  add column if not exists country_code varchar(8),
  add column if not exists last_activity_at timestamptz;

create index if not exists organizations_approved_by_idx on public.organizations (approved_by);
create index if not exists organizations_suspended_by_idx on public.organizations (suspended_by);
create index if not exists organizations_status_active_idx on public.organizations (status, is_active);

-- 2. Extend subscription_plans (configurable without hard-coded commercial prices)
alter table public.subscription_plans
  add column if not exists billing_model text not null default 'custom_quote'
    check (billing_model in ('custom_quote', 'per_employee', 'tiered', 'free_trial')),
  add column if not exists sort_order integer not null default 100;

update public.subscription_plans
set enabled_modules = enabled_modules || '{"payroll_prep":true,"workforce_intelligence":true,"geofencing":true,"overtime_rules":true,"api_access":true}'::jsonb
where code in ('trial', 'professional', 'enterprise');

-- 3. Extend organization_subscriptions with audit & suspension metadata
alter table public.organization_subscriptions
  add column if not exists suspension_reason text,
  add column if not exists auto_suspend_on_expiry boolean not null default true,
  add column if not exists notes text,
  add column if not exists updated_by uuid references public.users(id) on delete set null;

create index if not exists org_subscriptions_updated_by_idx
  on public.organization_subscriptions (updated_by);

-- 4. organization_usage_snapshots (aggregate tenant counts — zero employee/biometric PII)
create table if not exists public.organization_usage_snapshots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  snapshot_date date not null default current_date,
  active_employees integer not null default 0 check (active_employees >= 0),
  active_branches integer not null default 0 check (active_branches >= 0),
  active_devices integer not null default 0 check (active_devices >= 0),
  active_memberships integer not null default 0 check (active_memberships >= 0),
  mobile_punches_mtd integer not null default 0 check (mobile_punches_mtd >= 0),
  report_exports_mtd integer not null default 0 check (report_exports_mtd >= 0),
  api_calls_mtd integer not null default 0 check (api_calls_mtd >= 0),
  calculated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,
  unique (organization_id, snapshot_date)
);

create index if not exists org_usage_snapshots_org_date_idx
  on public.organization_usage_snapshots (organization_id, snapshot_date desc);

-- 5. platform_audit_logs (immutable cross-tenant platform governance log)
create table if not exists public.platform_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.users(id) on delete set null,
  actor_email varchar(255),
  action varchar(120) not null,
  target_organization_id uuid references public.organizations(id) on delete set null,
  target_entity_type varchar(80) not null,
  target_entity_id text,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists platform_audit_logs_created_idx
  on public.platform_audit_logs (created_at desc);
create index if not exists platform_audit_logs_actor_idx
  on public.platform_audit_logs (actor_user_id);
create index if not exists platform_audit_logs_target_org_idx
  on public.platform_audit_logs (target_organization_id);

create or replace function private.prevent_platform_audit_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'platform_audit_logs is append-only and cannot be modified or deleted';
end;
$$;

drop trigger if exists platform_audit_logs_immutable_guard on public.platform_audit_logs;
create trigger platform_audit_logs_immutable_guard
  before update or delete on public.platform_audit_logs
  for each row execute function private.prevent_platform_audit_mutation();

-- 6. platform_support_access_grants (explicit customer-authorized support access)
create table if not exists public.platform_support_access_grants (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  requested_by_user_id uuid references public.users(id) on delete set null,
  granted_by_user_id uuid references public.users(id) on delete set null,
  support_user_id uuid references public.users(id) on delete set null,
  reason text not null,
  scope text not null default 'config_read'
    check (scope in ('config_read', 'config_write', 'diagnostics_readonly')),
  status text not null default 'active'
    check (status in ('pending', 'active', 'revoked', 'expired')),
  approved_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists platform_support_grants_org_status_idx
  on public.platform_support_access_grants (organization_id, status, expires_at desc);
create index if not exists platform_support_grants_req_idx
  on public.platform_support_access_grants (requested_by_user_id);
create index if not exists platform_support_grants_granted_idx
  on public.platform_support_access_grants (granted_by_user_id);
create index if not exists platform_support_grants_support_idx
  on public.platform_support_access_grants (support_user_id);

create or replace trigger platform_support_access_grants_set_updated_at
  before update on public.platform_support_access_grants
  for each row execute function private.set_updated_at();

-- 7. Registration RPC creating an organization in pending_approval status for commercial SaaS onboarding
create or replace function public.register_organization_pending(
  p_name text,
  p_slug text,
  p_timezone text default 'UTC',
  p_plan_code text default 'trial',
  p_contact_email text default null,
  p_country_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_user_email text;
  v_org_id uuid;
  v_branch_id uuid;
  v_plan_id uuid;
  v_trial_days integer;
  v_role_id uuid;
  v_membership_id uuid;
  v_clean_slug text;
  v_clean_name text;
  v_clean_tz text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  v_clean_name := pg_catalog.btrim(p_name);
  v_clean_slug := pg_catalog.lower(pg_catalog.btrim(p_slug));
  v_clean_tz := pg_catalog.coalesce(pg_catalog.nullif(pg_catalog.btrim(p_timezone), ''), 'UTC');

  select email into v_user_email from auth.users where id = v_user_id;

  insert into public.users (id, email, is_platform_admin, is_active)
  values (v_user_id, pg_catalog.coalesce(v_user_email, ''), false, true)
  on conflict (id) do nothing;

  insert into public.user_profiles (id) values (v_user_id) on conflict (id) do nothing;

  select id, trial_days
    into v_plan_id, v_trial_days
  from public.subscription_plans
  where code = pg_catalog.coalesce(pg_catalog.nullif(pg_catalog.btrim(p_plan_code), ''), 'trial')
    and is_active = true
  limit 1;

  if v_plan_id is null then
    select id, trial_days into v_plan_id, v_trial_days
    from public.subscription_plans
    where is_active = true
    order by sort_order asc
    limit 1;
  end if;

  if v_plan_id is null then
    raise exception 'No active subscription plan available';
  end if;

  select id into v_role_id
  from public.roles
  where code = 'company_admin' and organization_id is null
  limit 1;

  insert into public.organizations (name, slug, status, is_active, contact_email, country_code, created_by)
  values (
    v_clean_name,
    v_clean_slug,
    'pending_approval',
    true,
    pg_catalog.coalesce(p_contact_email, v_user_email),
    p_country_code,
    v_user_id
  )
  returning id into v_org_id;

  insert into public.organization_settings (organization_id, timezone)
  values (v_org_id, v_clean_tz);

  insert into public.organization_subscriptions (organization_id, plan_id, status, trial_ends_at)
  values (
    v_org_id,
    v_plan_id,
    'trial',
    pg_catalog.now() + pg_catalog.make_interval(days => v_trial_days)
  );

  insert into public.branches (organization_id, name, code, timezone, is_headquarters, is_active)
  values (v_org_id, 'Headquarters', 'HQ', v_clean_tz, true, true)
  returning id into v_branch_id;

  insert into public.user_organization_memberships (
    organization_id, user_id, role_id, branch_scope_mode, status, is_active
  )
  values (v_org_id, v_user_id, v_role_id, 'all', 'active', true)
  returning id into v_membership_id;

  update public.user_profiles
  set default_organization_id = v_org_id
  where id = v_user_id and default_organization_id is null;

  return pg_catalog.jsonb_build_object(
    'organization_id', v_org_id,
    'slug', v_clean_slug,
    'status', 'pending_approval',
    'default_branch_id', v_branch_id,
    'membership_id', v_membership_id
  );
end;
$$;

revoke all on function public.register_organization_pending(text, text, text, text, text, text) from public, anon;
grant execute on function public.register_organization_pending(text, text, text, text, text, text) to authenticated, service_role;
