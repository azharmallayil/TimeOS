-- Phase 10 Migration 22: Replace pg_catalog.coalesce/nullif qualifiers with standard SQL keyword expressions in register_organization_pending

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

revoke all on function public.register_organization_pending(text, text, text, text, text, text) from public, anon;
grant execute on function public.register_organization_pending(text, text, text, text, text, text) to authenticated, service_role;
