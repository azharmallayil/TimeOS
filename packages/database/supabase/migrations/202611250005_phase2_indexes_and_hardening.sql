-- Phase 2 Migration 5: Foreign Key Covering Indexes and Security Hardening

-- Lock down Supabase's internal event-trigger helper if present in public
do $$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'rls_auto_enable'
  ) then
    revoke all on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;

-- Switch active organization can safely run as SECURITY INVOKER under RLS
create or replace function public.switch_active_organization(p_organization_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not private.is_org_member(p_organization_id) then
    raise exception 'Active membership required for target organization';
  end if;

  update public.user_profiles
  set default_organization_id = p_organization_id
  where id = v_user_id;

  return pg_catalog.jsonb_build_object('active_organization_id', p_organization_id);
end;
$$;

-- Covering indexes for all foreign keys flagged by Supabase performance advisor
create index if not exists organizations_created_by_idx on public.organizations (created_by);
create index if not exists locations_branch_id_idx on public.locations (branch_id);
create index if not exists departments_manager_employee_idx on public.departments (manager_employee_id);
create index if not exists employees_branch_id_idx on public.employees (branch_id);
create index if not exists employees_department_id_idx on public.employees (department_id);
create index if not exists employees_location_id_idx on public.employees (location_id);
create index if not exists employees_cost_center_id_idx on public.employees (cost_center_id);
create index if not exists employee_documents_employee_id_idx on public.employee_documents (employee_id);
create index if not exists employee_documents_uploaded_by_idx on public.employee_documents (uploaded_by);
create index if not exists user_organization_memberships_employee_idx on public.user_organization_memberships (employee_id);
create index if not exists user_organization_memberships_invited_by_idx on public.user_organization_memberships (invited_by);
create index if not exists user_branch_assignments_org_idx on public.user_branch_assignments (organization_id);
create index if not exists org_invitations_role_idx on public.organization_invitations (role_id);
create index if not exists org_invitations_invited_by_idx on public.organization_invitations (invited_by);
create index if not exists approval_workflows_branch_idx on public.approval_workflows (branch_id);
create index if not exists approval_workflows_department_idx on public.approval_workflows (department_id);
create index if not exists approval_steps_org_idx on public.approval_steps (organization_id);
create index if not exists approval_steps_approver_role_idx on public.approval_steps (approver_role_id);
create index if not exists approval_steps_approver_user_idx on public.approval_steps (approver_user_id);
