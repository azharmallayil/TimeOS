-- Phase 9 Migration 21: SaaS Platform RLS, Explicit Support Access Enforcement & PII Privacy Hardening

-- 1. Security helper: verifies explicit active customer authorization grant for platform support access
create or replace function private.has_active_support_grant(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.is_platform_admin()
    and exists (
      select 1
      from public.platform_support_access_grants g
      where g.organization_id = p_org_id
        and g.status = 'active'
        and g.revoked_at is null
        and g.expires_at > pg_catalog.now()
    );
$$;

-- 2. Security helper: verifies organization operational & subscription validity
create or replace function private.is_org_subscription_active(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organizations o
    join public.organization_subscriptions s on s.organization_id = o.id
    where o.id = p_org_id
      and o.is_active = true
      and o.status = 'active'
      and s.status in ('trial', 'active')
      and (s.ends_at is null or s.ends_at > pg_catalog.now())
      and (s.status <> 'trial' or s.trial_ends_at is null or s.trial_ends_at > pg_catalog.now())
  );
$$;

revoke all on function private.has_active_support_grant(uuid) from public, anon;
revoke all on function private.is_org_subscription_active(uuid) from public, anon;
grant execute on function private.has_active_support_grant(uuid) to authenticated, service_role;
grant execute on function private.is_org_subscription_active(uuid) to authenticated, service_role;

-- 3. Least-privilege grants for Phase 9 tables
revoke all on
  public.organization_usage_snapshots,
  public.platform_audit_logs,
  public.platform_support_access_grants
from anon, authenticated;

grant select, insert, update on
  public.organization_usage_snapshots,
  public.platform_support_access_grants,
  public.subscription_plans,
  public.organization_subscriptions
to authenticated;

grant select, insert on public.platform_audit_logs to authenticated;

grant all on
  public.organization_usage_snapshots,
  public.platform_audit_logs,
  public.platform_support_access_grants
to service_role;

alter table public.organization_usage_snapshots enable row level security;
alter table public.platform_audit_logs enable row level security;
alter table public.platform_support_access_grants enable row level security;

-- subscription_plans: platform owner can manage configurable plan catalog; all authenticated users can read active catalog
drop policy if exists "Platform admins can manage subscription plans" on public.subscription_plans;
create policy "Platform admins can manage subscription plans"
  on public.subscription_plans for all to authenticated
  using (private.is_platform_admin())
  with check (private.is_platform_admin());

drop policy if exists "Platform admins can manage tenant subscriptions" on public.organization_subscriptions;
create policy "Platform admins can manage tenant subscriptions"
  on public.organization_subscriptions for all to authenticated
  using (private.is_platform_admin())
  with check (private.is_platform_admin());

-- organization_usage_snapshots: tenant admins can view own usage; platform admin can inspect/record aggregate snapshots
create policy "Authorized tenant or platform admins can view usage snapshots"
  on public.organization_usage_snapshots for select to authenticated
  using (
    private.is_platform_admin()
    or (
      private.is_org_member(organization_id)
      and (
        private.has_org_permission(organization_id, 'organizations.read')
        or private.has_org_permission(organization_id, 'reports.read')
      )
    )
  );

create policy "Platform admins can record usage snapshots"
  on public.organization_usage_snapshots for all to authenticated
  using (private.is_platform_admin())
  with check (private.is_platform_admin());

-- platform_audit_logs: platform admin append/read only
create policy "Platform admins can view platform audit logs"
  on public.platform_audit_logs for select to authenticated
  using (private.is_platform_admin());

create policy "Platform admins and authenticated callers can append platform audit events"
  on public.platform_audit_logs for insert to authenticated
  with check (
    private.is_platform_admin()
    or (
      target_organization_id is not null
      and private.has_org_permission(target_organization_id, 'organizations.manage')
    )
  );

-- platform_support_access_grants: customer org admin grants/revokes; platform admin can inspect grant existence
create policy "Customer org admins and platform admins can view support grants"
  on public.platform_support_access_grants for select to authenticated
  using (
    private.is_platform_admin()
    or private.has_org_permission(organization_id, 'organizations.manage')
  );

create policy "Customer org admins can grant or revoke explicit support access"
  on public.platform_support_access_grants for all to authenticated
  using (private.has_org_permission(organization_id, 'organizations.manage'))
  with check (private.has_org_permission(organization_id, 'organizations.manage'));

-- 4. Privacy hardening: Platform Owner/SaaS Admin inspects health & tenant metadata WITHOUT unrestricted biometric/employee PII access.
-- Replace unrestricted platform-admin select/all bypasses on sensitive customer tables with org-member/support-grant policies.
drop policy if exists "Org admins can update customer settings with explicit support authorization" on public.organization_settings;
create policy "Platform admins can inspect customer settings only with explicit active support grant"
  on public.organization_settings for select to authenticated
  using (
    private.is_org_member(organization_id)
    or private.has_active_support_grant(organization_id)
  );

create policy "Platform admins can update customer settings only with explicit write support grant"
  on public.organization_settings for update to authenticated
  using (
    private.has_org_permission(organization_id, 'organizations.manage')
    or (
      private.is_platform_admin()
      and exists (
        select 1
        from public.platform_support_access_grants g
        where g.organization_id = organization_settings.organization_id
          and g.scope = 'config_write'
          and g.status = 'active'
          and g.revoked_at is null
          and g.expires_at > pg_catalog.now()
      )
    )
  )
  with check (
    private.has_org_permission(organization_id, 'organizations.manage')
    or (
      private.is_platform_admin()
      and exists (
        select 1
        from public.platform_support_access_grants g
        where g.organization_id = organization_settings.organization_id
          and g.scope = 'config_write'
          and g.status = 'active'
          and g.revoked_at is null
          and g.expires_at > pg_catalog.now()
      )
    )
  );

drop policy if exists "Authorized members can view employees" on public.employees;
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
  );

drop policy if exists "Authorized members can view device employee mappings" on public.device_employee_mappings;
create policy "Authorized members can view device employee mappings"
  on public.device_employee_mappings for select to authenticated
  using (private.has_org_permission(organization_id, 'devices.read'));

drop policy if exists "Authorized members can view org raw attendance transactions" on public.device_raw_transactions;
create policy "Authorized members can view org raw attendance transactions"
  on public.device_raw_transactions for select to authenticated
  using (
    private.has_org_permission(organization_id, 'devices.read')
    or private.has_org_permission(organization_id, 'attendance.read')
  );

drop policy if exists "Authorized members can view accessible attendance events" on public.attendance_events;
create policy "Authorized members can view accessible attendance events"
  on public.attendance_events for select to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'attendance.read')
      and private.is_self_employee(organization_id, employee_id)
    )
    or (
      (
        private.has_org_permission(organization_id, 'attendance.approve')
        or (
          private.has_org_permission(organization_id, 'attendance.read')
          and private.has_org_permission(organization_id, 'employees.read')
        )
      )
      and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    )
  );

drop policy if exists "Self or authorized HR can view mobile attendance events" on public.mobile_attendance_events;
create policy "Self or authorized HR can view mobile attendance events"
  on public.mobile_attendance_events for select to authenticated
  using (
    private.is_self_employee(organization_id, employee_id)
    or (
      (
        private.has_org_permission(organization_id, 'attendance.approve')
        or private.has_org_permission(organization_id, 'employees.manage')
      )
      and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    )
  );

