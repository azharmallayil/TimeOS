-- Phase 2 Migration 6: Replace non-existent pg_catalog.coalesce/nullif qualifiers with standard SQL expressions

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first text;
  v_last text;
  v_display text;
begin
  v_first := coalesce(nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'first_name'), ''), '');
  v_last := coalesce(nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'last_name'), ''), '');
  v_display := nullif(pg_catalog.btrim(pg_catalog.concat_ws(' ', v_first, v_last)), '');

  insert into public.users (id, email, is_platform_admin, is_active)
  values (new.id, coalesce(new.email, ''), false, true)
  on conflict (id) do update
    set email = excluded.email;

  insert into public.user_profiles (id, first_name, last_name, display_name)
  values (new.id, v_first, v_last, v_display)
  on conflict (id) do nothing;

  return new;
end;
$$;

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

  insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (
    v_org_id,
    v_user_id,
    'organization.created',
    'organization',
    v_org_id,
    pg_catalog.jsonb_build_object('slug', v_clean_slug, 'default_branch_id', v_branch_id)
  );

  return pg_catalog.jsonb_build_object(
    'organization_id', v_org_id,
    'slug', v_clean_slug,
    'default_branch_id', v_branch_id,
    'membership_id', v_membership_id
  );
end;
$$;

create or replace function public.accept_organization_invitation(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_user_email text;
  v_token_hash text;
  v_inv record;
  v_membership_id uuid;
  v_branch_scope text;
  v_branch_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_token is null or pg_catalog.length(pg_catalog.btrim(p_token)) < 16 then
    raise exception 'Invalid invitation token';
  end if;

  select email into v_user_email from auth.users where id = v_user_id;
  v_token_hash := pg_catalog.encode(extensions.digest(pg_catalog.convert_to(p_token, 'UTF8'), 'sha256'), 'hex');

  select * into v_inv
  from public.organization_invitations
  where token_hash = v_token_hash
    and status = 'pending'
    and expires_at > pg_catalog.now()
  for update;

  if not found then
    raise exception 'Invitation is invalid or has expired';
  end if;

  if pg_catalog.lower(coalesce(v_user_email, '')) <> pg_catalog.lower(v_inv.email) then
    raise exception 'Authenticated email does not match invitation recipient';
  end if;

  insert into public.users (id, email, is_platform_admin, is_active)
  values (v_user_id, coalesce(v_user_email, ''), false, true)
  on conflict (id) do nothing;

  insert into public.user_profiles (id)
  values (v_user_id)
  on conflict (id) do nothing;

  v_branch_scope := case
    when coalesce(pg_catalog.array_length(v_inv.branch_ids, 1), 0) > 0 then 'assigned'
    else 'all'
  end;

  insert into public.user_organization_memberships (
    organization_id, user_id, role_id, status, branch_scope_mode, is_active, invited_by, joined_at
  )
  values (
    v_inv.organization_id,
    v_user_id,
    v_inv.role_id,
    'active',
    v_branch_scope,
    true,
    v_inv.invited_by,
    pg_catalog.now()
  )
  on conflict (organization_id, user_id) do update
    set role_id = excluded.role_id,
        status = 'active',
        branch_scope_mode = excluded.branch_scope_mode,
        is_active = true,
        joined_at = pg_catalog.now()
  returning id into v_membership_id;

  if v_branch_scope = 'assigned' then
    foreach v_branch_id in array v_inv.branch_ids loop
      insert into public.user_branch_assignments (organization_id, membership_id, user_id, branch_id)
      select v_inv.organization_id, v_membership_id, v_user_id, b.id
      from public.branches b
      where b.id = v_branch_id and b.organization_id = v_inv.organization_id
      on conflict do nothing;
    end loop;
  end if;

  update public.organization_invitations
  set status = 'accepted', accepted_at = pg_catalog.now()
  where id = v_inv.id;

  update public.user_profiles
  set default_organization_id = v_inv.organization_id
  where id = v_user_id and default_organization_id is null;

  insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (
    v_inv.organization_id,
    v_user_id,
    'invitation.accepted',
    'organization_invitation',
    v_inv.id,
    pg_catalog.jsonb_build_object('membership_id', v_membership_id)
  );

  return pg_catalog.jsonb_build_object(
    'organization_id', v_inv.organization_id,
    'membership_id', v_membership_id
  );
end;
$$;
