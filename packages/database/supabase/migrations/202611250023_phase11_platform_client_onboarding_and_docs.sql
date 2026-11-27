-- Phase 11 Migration 23: Platform-Only Client Registration, Compliance PDF Vault & Subscription Expiry Suspension

-- 1. Private Supabase Storage bucket for client compliance PDFs (CR, VAT, National Address)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'platform-client-documents',
  'platform-client-documents',
  false,
  10485760,
  array['application/pdf']
)
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['application/pdf'];

-- 2. Metadata table for client compliance PDFs uploaded/viewed inside the Platform Admin Console
create table if not exists public.platform_client_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  document_type varchar(32) not null check (document_type in ('cr', 'vat', 'national_address')),
  file_name varchar(255) not null,
  mime_type varchar(100) not null default 'application/pdf' check (mime_type = 'application/pdf'),
  file_size_bytes integer not null check (file_size_bytes > 0 and file_size_bytes <= 10485760),
  storage_bucket varchar(100) not null default 'platform-client-documents',
  storage_path text not null unique,
  uploaded_by uuid references public.users(id) on delete set null,
  uploaded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, document_type)
);

create index if not exists platform_client_documents_org_idx
  on public.platform_client_documents (organization_id);

create index if not exists platform_client_documents_uploaded_by_idx
  on public.platform_client_documents (uploaded_by);

drop trigger if exists platform_client_documents_set_updated_at on public.platform_client_documents;
create trigger platform_client_documents_set_updated_at
  before update on public.platform_client_documents
  for each row execute function private.set_updated_at();

revoke all on public.platform_client_documents from public, anon, authenticated;
grant select, insert, update, delete on public.platform_client_documents to authenticated;
grant all on public.platform_client_documents to service_role;

alter table public.platform_client_documents enable row level security;

drop policy if exists "Platform admins can manage client compliance documents" on public.platform_client_documents;
create policy "Platform admins can manage client compliance documents"
  on public.platform_client_documents for all to authenticated
  using (private.is_platform_admin())
  with check (private.is_platform_admin());

-- 3. Lock down client registration RPCs to platform admins / service_role only (no self-serve registration)
create or replace function public.create_organization_with_owner(
  p_name text,
  p_slug text,
  p_timezone text default 'UTC'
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

  if not private.is_platform_admin() then
    raise exception 'Client registration is restricted to TimeOS platform administrators';
  end if;

  v_clean_name := pg_catalog.btrim(p_name);
  v_clean_slug := pg_catalog.lower(pg_catalog.btrim(p_slug));
  v_clean_tz := coalesce(nullif(pg_catalog.btrim(p_timezone), ''), 'UTC');

  if pg_catalog.char_length(v_clean_name) < 2 or pg_catalog.char_length(v_clean_name) > 200 then
    raise exception 'Organization name must be between 2 and 200 characters';
  end if;

  if v_clean_slug !~ '^[a-z0-9-]{2,60}$' then
    raise exception 'Organization slug must be 2-60 lowercase alphanumeric/hyphen characters';
  end if;

  select email into v_user_email from auth.users where id = v_user_id;

  insert into public.users (id, email, is_platform_admin, is_active)
  values (v_user_id, coalesce(v_user_email, ''), false, true)
  on conflict (id) do nothing;

  insert into public.user_profiles (id)
  values (v_user_id)
  on conflict (id) do nothing;

  select id, trial_days
    into v_plan_id, v_trial_days
  from public.subscription_plans
  where code = 'trial' and is_active = true
  limit 1;

  if v_plan_id is null then
    raise exception 'Default trial subscription plan is not configured';
  end if;

  select id into v_role_id
  from public.roles
  where code = 'company_admin' and organization_id is null
  limit 1;

  if v_role_id is null then
    raise exception 'System role company_admin is not configured';
  end if;

  insert into public.organizations (name, slug, status, is_active, created_by)
  values (v_clean_name, v_clean_slug, 'active', true, v_user_id)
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
    organization_id, user_id, role_id, status, branch_scope_mode, is_active, joined_at
  )
  values (v_org_id, v_user_id, v_role_id, 'active', 'all', true, pg_catalog.now())
  returning id into v_membership_id;

  update public.user_profiles
  set default_organization_id = v_org_id
  where id = v_user_id and default_organization_id is null;

  return pg_catalog.jsonb_build_object(
    'organization_id', v_org_id,
    'slug', v_clean_slug,
    'default_branch_id', v_branch_id,
    'membership_id', v_membership_id
  );
end;
$$;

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

  if not private.is_platform_admin() then
    raise exception 'Client registration is restricted to TimeOS platform administrators';
  end if;

  v_clean_name := pg_catalog.btrim(p_name);
  v_clean_slug := pg_catalog.lower(pg_catalog.btrim(p_slug));
  v_clean_tz := coalesce(nullif(pg_catalog.btrim(p_timezone), ''), 'UTC');

  select email into v_user_email from auth.users where id = v_user_id;

  insert into public.users (id, email, is_platform_admin, is_active)
  values (v_user_id, coalesce(v_user_email, ''), false, true)
  on conflict (id) do nothing;

  insert into public.user_profiles (id) values (v_user_id) on conflict (id) do nothing;

  select id, trial_days
    into v_plan_id, v_trial_days
  from public.subscription_plans
  where code = coalesce(nullif(pg_catalog.btrim(p_plan_code), ''), 'trial')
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
    coalesce(p_contact_email, v_user_email),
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

revoke all on function public.create_organization_with_owner(text, text, text) from public, anon, authenticated;
grant execute on function public.create_organization_with_owner(text, text, text) to service_role;

revoke all on function public.register_organization_pending(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.register_organization_pending(text, text, text, text, text, text) to service_role;

-- 4. Helper function to automatically mark expired subscriptions & suspend client organizations
create or replace function private.suspend_expired_organizations(p_organization_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
  v_rec record;
begin
  for v_rec in
    select
      o.id as organization_id,
      s.id as subscription_id,
      s.status as subscription_status,
      s.trial_ends_at,
      s.ends_at
    from public.organizations o
    join public.organization_subscriptions s on s.organization_id = o.id
    where (p_organization_id is null or o.id = p_organization_id)
      and s.auto_suspend_on_expiry = true
      and o.status in ('active', 'pending_approval')
      and s.status in ('trial', 'active')
      and (
        (s.ends_at is not null and s.ends_at <= pg_catalog.now())
        or (s.status = 'trial' and s.trial_ends_at is not null and s.trial_ends_at <= pg_catalog.now())
      )
  loop
    update public.organization_subscriptions
    set status = 'expired',
        suspension_reason = 'Subscription period expired'
    where id = v_rec.subscription_id;

    update public.organizations
    set status = 'suspended',
        is_active = false,
        suspended_at = pg_catalog.now(),
        suspension_reason = 'Subscription period expired'
    where id = v_rec.organization_id;

    insert into public.platform_audit_logs (
      actor_user_id,
      actor_email,
      action,
      target_organization_id,
      target_entity_type,
      target_entity_id,
      summary,
      metadata
    )
    values (
      null,
      'system@timeos.local',
      'subscription.auto_suspended',
      v_rec.organization_id,
      'organization',
      v_rec.organization_id::text,
      'Automatically suspended client after subscription time period expired',
      pg_catalog.jsonb_build_object(
        'previous_subscription_status', v_rec.subscription_status,
        'trial_ends_at', v_rec.trial_ends_at,
        'ends_at', v_rec.ends_at
      )
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function private.suspend_expired_organizations(uuid) from public, anon, authenticated;
grant execute on function private.suspend_expired_organizations(uuid) to service_role;
