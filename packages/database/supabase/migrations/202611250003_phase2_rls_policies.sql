-- Phase 2 Migration 3: Private RLS Helper Functions, Grants, and Row Level Security Policies

grant usage on schema private to authenticated, service_role;

-- Returns true if caller is a server-verified platform admin
create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.is_active = true
      and u.is_platform_admin = true
  );
$$;

-- Returns true if caller holds an active membership in an active organization
create or replace function private.is_org_member(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_organization_memberships m
    join public.organizations o on o.id = m.organization_id
    where m.organization_id = p_org_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.is_active = true
      and o.is_active = true
      and o.status in ('active', 'pending_approval')
  );
$$;

-- Returns true if caller holds a specific permission code in an active organization
create or replace function private.has_org_permission(p_org_id uuid, p_perm_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_organization_memberships m
    join public.organizations o on o.id = m.organization_id
    join public.role_permissions rp on rp.role_id = m.role_id
    join public.permissions p on p.id = rp.permission_id
    where m.organization_id = p_org_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.is_active = true
      and o.is_active = true
      and o.status in ('active', 'pending_approval')
      and p.code = p_perm_code
  );
$$;

-- Returns true if caller's membership covers the given branch (either 'all' or assigned)
create or replace function private.can_access_branch(p_org_id uuid, p_branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_organization_memberships m
    where m.organization_id = p_org_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.is_active = true
      and (
        m.branch_scope_mode = 'all'
        or (
          p_branch_id is not null
          and exists (
            select 1
            from public.user_branch_assignments uba
            where uba.membership_id = m.id
              and uba.branch_id = p_branch_id
          )
        )
      )
  );
$$;

revoke all on function private.is_platform_admin() from public, anon;
revoke all on function private.is_org_member(uuid) from public, anon;
revoke all on function private.has_org_permission(uuid, text) from public, anon;
revoke all on function private.can_access_branch(uuid, uuid) from public, anon;

grant execute on function private.is_platform_admin() to authenticated, service_role;
grant execute on function private.is_org_member(uuid) to authenticated, service_role;
grant execute on function private.has_org_permission(uuid, text) to authenticated, service_role;
grant execute on function private.can_access_branch(uuid, uuid) to authenticated, service_role;

-- Least-privilege table grants (no direct anon table access)
revoke all on all tables in schema public from anon, authenticated;

grant select, insert, update on public.organizations to authenticated;
grant select, update on public.organization_settings to authenticated;
grant select on public.subscription_plans to authenticated;
grant select on public.organization_subscriptions to authenticated;
grant select, insert, update, delete on public.branches to authenticated;
grant select, insert, update, delete on public.locations to authenticated;
grant select, insert, update, delete on public.departments to authenticated;
grant select, insert, update, delete on public.cost_centers to authenticated;
grant select, insert, update, delete on public.employees to authenticated;
grant select, insert, update, delete on public.employee_documents to authenticated;
grant select on public.users to authenticated;
grant select, update on public.user_profiles to authenticated;
grant select, insert, update, delete on public.roles to authenticated;
grant select on public.permissions to authenticated;
grant select, insert, delete on public.role_permissions to authenticated;
grant select, insert, update, delete on public.user_organization_memberships to authenticated;
grant select, insert, delete on public.user_branch_assignments to authenticated;
grant select, insert, update, delete on public.approval_workflows to authenticated;
grant select, insert, update, delete on public.approval_steps to authenticated;
grant select, insert on public.audit_logs to authenticated;
grant select, insert, update on public.organization_invitations to authenticated;

grant all on all tables in schema public to service_role;

-- Enable Row Level Security on ALL 21 tables in public
alter table public.organizations enable row level security;
alter table public.organization_settings enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.organization_subscriptions enable row level security;
alter table public.branches enable row level security;
alter table public.locations enable row level security;
alter table public.departments enable row level security;
alter table public.cost_centers enable row level security;
alter table public.employees enable row level security;
alter table public.employee_documents enable row level security;
alter table public.users enable row level security;
alter table public.user_profiles enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_organization_memberships enable row level security;
alter table public.user_branch_assignments enable row level security;
alter table public.approval_workflows enable row level security;
alter table public.approval_steps enable row level security;
alter table public.audit_logs enable row level security;
alter table public.organization_invitations enable row level security;

-- 1. organizations
create policy "Members can view their organizations"
  on public.organizations for select to authenticated
  using (private.is_org_member(id) or private.is_platform_admin());

create policy "Authenticated users can create organizations they own"
  on public.organizations for insert to authenticated
  with check (created_by = (select auth.uid()));

create policy "Org managers can update their organization"
  on public.organizations for update to authenticated
  using (private.has_org_permission(id, 'organizations.manage') or private.is_platform_admin())
  with check (private.has_org_permission(id, 'organizations.manage') or private.is_platform_admin());

-- 2. organization_settings
create policy "Members can view organization settings"
  on public.organization_settings for select to authenticated
  using (private.is_org_member(organization_id) or private.is_platform_admin());

create policy "Org managers can update organization settings"
  on public.organization_settings for update to authenticated
  using (private.has_org_permission(organization_id, 'organizations.manage') or private.is_platform_admin())
  with check (private.has_org_permission(organization_id, 'organizations.manage') or private.is_platform_admin());

-- 3. subscription_plans (read-only catalog for authenticated users)
create policy "Authenticated users can view active subscription plans"
  on public.subscription_plans for select to authenticated
  using (is_active = true or private.is_platform_admin());

-- 4. organization_subscriptions
create policy "Members can view organization subscription"
  on public.organization_subscriptions for select to authenticated
  using (private.is_org_member(organization_id) or private.is_platform_admin());

-- 5. branches
create policy "Members can view accessible branches"
  on public.branches for select to authenticated
  using (
    (private.is_org_member(organization_id) and private.can_access_branch(organization_id, id))
    or private.is_platform_admin()
  );

create policy "Branch managers can create branches"
  on public.branches for insert to authenticated
  with check (private.has_org_permission(organization_id, 'branches.manage'));

create policy "Branch managers can update branches"
  on public.branches for update to authenticated
  using (private.has_org_permission(organization_id, 'branches.manage'))
  with check (private.has_org_permission(organization_id, 'branches.manage'));

create policy "Branch managers can delete branches"
  on public.branches for delete to authenticated
  using (private.has_org_permission(organization_id, 'branches.manage'));

-- 6. locations
create policy "Members can view accessible locations"
  on public.locations for select to authenticated
  using (
    (private.is_org_member(organization_id) and private.can_access_branch(organization_id, branch_id))
    or private.is_platform_admin()
  );

create policy "Branch managers can create locations"
  on public.locations for insert to authenticated
  with check (private.has_org_permission(organization_id, 'branches.manage'));

create policy "Branch managers can update locations"
  on public.locations for update to authenticated
  using (private.has_org_permission(organization_id, 'branches.manage'))
  with check (private.has_org_permission(organization_id, 'branches.manage'));

create policy "Branch managers can delete locations"
  on public.locations for delete to authenticated
  using (private.has_org_permission(organization_id, 'branches.manage'));

-- 7. departments
create policy "Members can view departments"
  on public.departments for select to authenticated
  using (private.is_org_member(organization_id) or private.is_platform_admin());

create policy "Department managers can create departments"
  on public.departments for insert to authenticated
  with check (private.has_org_permission(organization_id, 'departments.manage'));

create policy "Department managers can update departments"
  on public.departments for update to authenticated
  using (private.has_org_permission(organization_id, 'departments.manage'))
  with check (private.has_org_permission(organization_id, 'departments.manage'));

create policy "Department managers can delete departments"
  on public.departments for delete to authenticated
  using (private.has_org_permission(organization_id, 'departments.manage'));

-- 8. cost_centers
create policy "Members can view cost centers"
  on public.cost_centers for select to authenticated
  using (private.is_org_member(organization_id) or private.is_platform_admin());

create policy "Department managers can create cost centers"
  on public.cost_centers for insert to authenticated
  with check (private.has_org_permission(organization_id, 'departments.manage'));

create policy "Department managers can update cost centers"
  on public.cost_centers for update to authenticated
  using (private.has_org_permission(organization_id, 'departments.manage'))
  with check (private.has_org_permission(organization_id, 'departments.manage'));

create policy "Department managers can delete cost centers"
  on public.cost_centers for delete to authenticated
  using (private.has_org_permission(organization_id, 'departments.manage'));

-- 9. employees (scoped by org, branch assignment, or self-record)
create policy "Authorized members can view employees"
  on public.employees for select to authenticated
  using (
    (
      user_id = (select auth.uid())
      and private.is_org_member(organization_id)
    )
    or (
      private.has_org_permission(organization_id, 'employees.read')
      and (
        branch_id is null
        or private.can_access_branch(organization_id, branch_id)
      )
    )
    or private.is_platform_admin()
  );

create policy "HR managers can create employees in accessible branches"
  on public.employees for insert to authenticated
  with check (
    private.has_org_permission(organization_id, 'employees.manage')
    and (
      branch_id is null
      or private.can_access_branch(organization_id, branch_id)
    )
  );

create policy "HR managers can update employees in accessible branches"
  on public.employees for update to authenticated
  using (
    private.has_org_permission(organization_id, 'employees.manage')
    and (
      branch_id is null
      or private.can_access_branch(organization_id, branch_id)
    )
  )
  with check (
    private.has_org_permission(organization_id, 'employees.manage')
    and (
      branch_id is null
      or private.can_access_branch(organization_id, branch_id)
    )
  );

create policy "HR managers can delete employees in accessible branches"
  on public.employees for delete to authenticated
  using (
    private.has_org_permission(organization_id, 'employees.manage')
    and (
      branch_id is null
      or private.can_access_branch(organization_id, branch_id)
    )
  );

-- 10. employee_documents
create policy "Authorized members can view employee documents"
  on public.employee_documents for select to authenticated
  using (
    private.has_org_permission(organization_id, 'employees.read')
    or exists (
      select 1 from public.employees e
      where e.id = employee_id
        and e.organization_id = organization_id
        and e.user_id = (select auth.uid())
    )
  );

create policy "HR managers can create employee documents"
  on public.employee_documents for insert to authenticated
  with check (private.has_org_permission(organization_id, 'employees.manage'));

create policy "HR managers can update employee documents"
  on public.employee_documents for update to authenticated
  using (private.has_org_permission(organization_id, 'employees.manage'))
  with check (private.has_org_permission(organization_id, 'employees.manage'));

create policy "HR managers can delete employee documents"
  on public.employee_documents for delete to authenticated
  using (private.has_org_permission(organization_id, 'employees.manage'));

-- 11. users (strict read-only to self or co-members within shared orgs; never client-writable)
create policy "Users can view self or co-members in shared organizations"
  on public.users for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1
      from public.user_organization_memberships m1
      join public.user_organization_memberships m2 on m1.organization_id = m2.organization_id
      where m1.user_id = (select auth.uid())
        and m1.status = 'active' and m1.is_active = true
        and m2.user_id = users.id
        and m2.is_active = true
    )
    or private.is_platform_admin()
  );

-- 12. user_profiles
create policy "Users can view own profile or org co-member profiles"
  on public.user_profiles for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1
      from public.user_organization_memberships m1
      join public.user_organization_memberships m2 on m1.organization_id = m2.organization_id
      where m1.user_id = (select auth.uid())
        and m1.status = 'active' and m1.is_active = true
        and m2.user_id = user_profiles.id
        and m2.is_active = true
    )
    or private.is_platform_admin()
  );

create policy "Users can update own profile with valid default organization"
  on public.user_profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (
    id = (select auth.uid())
    and (
      default_organization_id is null
      or private.is_org_member(default_organization_id)
    )
  );

-- 13. roles
create policy "Authenticated users can view system roles and org roles"
  on public.roles for select to authenticated
  using (
    organization_id is null
    or private.is_org_member(organization_id)
    or private.is_platform_admin()
  );

create policy "Org admins can create custom org roles"
  on public.roles for insert to authenticated
  with check (
    organization_id is not null
    and is_system = false
    and hierarchy_level < 70
    and private.has_org_permission(organization_id, 'memberships.manage')
  );

create policy "Org admins can update custom org roles"
  on public.roles for update to authenticated
  using (
    organization_id is not null
    and is_system = false
    and private.has_org_permission(organization_id, 'memberships.manage')
  )
  with check (
    organization_id is not null
    and is_system = false
    and hierarchy_level < 70
    and private.has_org_permission(organization_id, 'memberships.manage')
  );

create policy "Org admins can delete custom org roles"
  on public.roles for delete to authenticated
  using (
    organization_id is not null
    and is_system = false
    and private.has_org_permission(organization_id, 'memberships.manage')
  );

-- 14. permissions
create policy "Authenticated users can view permission definitions"
  on public.permissions for select to authenticated
  using (true);

-- 15. role_permissions
create policy "Authenticated users can view role permissions"
  on public.role_permissions for select to authenticated
  using (
    exists (
      select 1 from public.roles r
      where r.id = role_id
        and (r.organization_id is null or private.is_org_member(r.organization_id))
    )
  );

create policy "Org admins can manage custom role permissions"
  on public.role_permissions for insert to authenticated
  with check (
    exists (
      select 1 from public.roles r
      where r.id = role_id
        and r.organization_id is not null
        and r.is_system = false
        and private.has_org_permission(r.organization_id, 'memberships.manage')
    )
  );

create policy "Org admins can remove custom role permissions"
  on public.role_permissions for delete to authenticated
  using (
    exists (
      select 1 from public.roles r
      where r.id = role_id
        and r.organization_id is not null
        and r.is_system = false
        and private.has_org_permission(r.organization_id, 'memberships.manage')
    )
  );

-- 16. user_organization_memberships
create policy "Users can view own memberships or org members if permitted"
  on public.user_organization_memberships for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.has_org_permission(organization_id, 'memberships.read')
    or private.is_platform_admin()
  );

create policy "Access managers can add non-platform memberships"
  on public.user_organization_memberships for insert to authenticated
  with check (
    private.has_org_permission(organization_id, 'memberships.manage')
    and exists (
      select 1 from public.roles r
      where r.id = role_id
        and r.code not in ('platform_owner', 'saas_admin')
        and (r.organization_id is null or r.organization_id = organization_id)
    )
  );

create policy "Access managers can update non-platform memberships"
  on public.user_organization_memberships for update to authenticated
  using (private.has_org_permission(organization_id, 'memberships.manage'))
  with check (
    private.has_org_permission(organization_id, 'memberships.manage')
    and exists (
      select 1 from public.roles r
      where r.id = role_id
        and r.code not in ('platform_owner', 'saas_admin')
        and (r.organization_id is null or r.organization_id = organization_id)
    )
  );

create policy "Access managers can delete memberships"
  on public.user_organization_memberships for delete to authenticated
  using (private.has_org_permission(organization_id, 'memberships.manage'));

-- 17. user_branch_assignments
create policy "Members can view own or org branch assignments"
  on public.user_branch_assignments for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.has_org_permission(organization_id, 'memberships.read')
  );

create policy "Access managers can assign branches within organization"
  on public.user_branch_assignments for insert to authenticated
  with check (
    private.has_org_permission(organization_id, 'memberships.manage')
    and exists (
      select 1 from public.branches b
      where b.id = branch_id and b.organization_id = organization_id
    )
  );

create policy "Access managers can remove branch assignments"
  on public.user_branch_assignments for delete to authenticated
  using (private.has_org_permission(organization_id, 'memberships.manage'));

-- 18. approval_workflows
create policy "Members can view approval workflows"
  on public.approval_workflows for select to authenticated
  using (private.is_org_member(organization_id));

create policy "Workflow managers can create workflows"
  on public.approval_workflows for insert to authenticated
  with check (private.has_org_permission(organization_id, 'workflows.manage'));

create policy "Workflow managers can update workflows"
  on public.approval_workflows for update to authenticated
  using (private.has_org_permission(organization_id, 'workflows.manage'))
  with check (private.has_org_permission(organization_id, 'workflows.manage'));

create policy "Workflow managers can delete workflows"
  on public.approval_workflows for delete to authenticated
  using (private.has_org_permission(organization_id, 'workflows.manage'));

-- 19. approval_steps
create policy "Members can view approval steps"
  on public.approval_steps for select to authenticated
  using (private.is_org_member(organization_id));

create policy "Workflow managers can create approval steps"
  on public.approval_steps for insert to authenticated
  with check (private.has_org_permission(organization_id, 'workflows.manage'));

create policy "Workflow managers can update approval steps"
  on public.approval_steps for update to authenticated
  using (private.has_org_permission(organization_id, 'workflows.manage'))
  with check (private.has_org_permission(organization_id, 'workflows.manage'));

create policy "Workflow managers can delete approval steps"
  on public.approval_steps for delete to authenticated
  using (private.has_org_permission(organization_id, 'workflows.manage'));

-- 20. audit_logs (immutable append-only for members; read restricted by permission)
create policy "Authorized auditors and admins can view audit logs"
  on public.audit_logs for select to authenticated
  using (
    (organization_id is not null and private.has_org_permission(organization_id, 'audit_logs.read'))
    or private.is_platform_admin()
  );

create policy "Active org members can append actor-attributed audit logs"
  on public.audit_logs for insert to authenticated
  with check (
    organization_id is not null
    and actor_user_id = (select auth.uid())
    and private.is_org_member(organization_id)
  );

-- 21. organization_invitations
create policy "Access managers can view org invitations"
  on public.organization_invitations for select to authenticated
  using (private.has_org_permission(organization_id, 'memberships.read'));

create policy "Access managers can create non-platform org invitations"
  on public.organization_invitations for insert to authenticated
  with check (
    private.has_org_permission(organization_id, 'memberships.manage')
    and invited_by = (select auth.uid())
    and exists (
      select 1 from public.roles r
      where r.id = role_id
        and r.code not in ('platform_owner', 'saas_admin')
        and (r.organization_id is null or r.organization_id = organization_id)
    )
  );

create policy "Access managers can update org invitations"
  on public.organization_invitations for update to authenticated
  using (private.has_org_permission(organization_id, 'memberships.manage'))
  with check (private.has_org_permission(organization_id, 'memberships.manage'));
