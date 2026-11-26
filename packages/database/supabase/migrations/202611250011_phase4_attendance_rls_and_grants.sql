-- Phase 4 Migration 11: Row Level Security and Least-Privilege Grants for Attendance Engine Tables

-- Helper for employee self-service visibility (uses active org & auth.uid())
create or replace function private.is_self_employee(p_org_id uuid, p_employee_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_employee_id is not null and exists (
    select 1
    from public.employees e
    where e.id = p_employee_id
      and e.organization_id = p_org_id
      and e.user_id = (select auth.uid())
  );
$$;

revoke all on function private.is_self_employee(uuid, uuid) from public, anon;
grant execute on function private.is_self_employee(uuid, uuid) to authenticated, service_role;

-- Enforce least-privilege grants (neutralize Supabase default authenticated DML grants on new tables)
revoke all on
  public.attendance_rule_sets,
  public.attendance_calculation_runs,
  public.attendance_events,
  public.attendance_daily_summaries,
  public.attendance_segments,
  public.attendance_exceptions,
  public.attendance_adjustments
from anon, authenticated;

-- Policy/rule management for authorized admins/HR; read-only derived calculation tables
grant select, insert, update, delete on public.attendance_rule_sets to authenticated;
grant select on public.attendance_calculation_runs to authenticated;
grant select on public.attendance_events to authenticated;
grant select on public.attendance_daily_summaries to authenticated;
grant select on public.attendance_segments to authenticated;
grant select on public.attendance_exceptions to authenticated;
grant select, insert, update on public.attendance_adjustments to authenticated;

grant all on
  public.attendance_rule_sets,
  public.attendance_calculation_runs,
  public.attendance_events,
  public.attendance_daily_summaries,
  public.attendance_segments,
  public.attendance_exceptions,
  public.attendance_adjustments
to service_role;

-- Enable Row Level Security on all 7 Phase 4 tables
alter table public.attendance_rule_sets enable row level security;
alter table public.attendance_calculation_runs enable row level security;
alter table public.attendance_events enable row level security;
alter table public.attendance_daily_summaries enable row level security;
alter table public.attendance_segments enable row level security;
alter table public.attendance_exceptions enable row level security;
alter table public.attendance_adjustments enable row level security;

-- 1. attendance_rule_sets (Org/Branch/Employee scoped policies; read for attendance.read, write for attendance.approve or organizations.manage)
create policy "Authorized members can view attendance rule sets"
  on public.attendance_rule_sets for select to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'attendance.read')
      and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    )
    or private.is_platform_admin()
  );

create policy "HR or org managers can create attendance rule sets"
  on public.attendance_rule_sets for insert to authenticated
  with check (
    (
      private.has_org_permission(organization_id, 'attendance.approve')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    and (
      branch_id is null
      or exists (
        select 1 from public.branches b
        where b.id = branch_id and b.organization_id = attendance_rule_sets.organization_id
      )
    )
    and (
      department_id is null
      or exists (
        select 1 from public.departments d
        where d.id = department_id and d.organization_id = attendance_rule_sets.organization_id
      )
    )
    and (
      employee_id is null
      or exists (
        select 1 from public.employees e
        where e.id = employee_id and e.organization_id = attendance_rule_sets.organization_id
      )
    )
  );

create policy "HR or org managers can update attendance rule sets"
  on public.attendance_rule_sets for update to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'attendance.approve')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  )
  with check (
    (
      private.has_org_permission(organization_id, 'attendance.approve')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    and (
      branch_id is null
      or exists (
        select 1 from public.branches b
        where b.id = branch_id and b.organization_id = attendance_rule_sets.organization_id
      )
    )
    and (
      department_id is null
      or exists (
        select 1 from public.departments d
        where d.id = department_id and d.organization_id = attendance_rule_sets.organization_id
      )
    )
    and (
      employee_id is null
      or exists (
        select 1 from public.employees e
        where e.id = employee_id and e.organization_id = attendance_rule_sets.organization_id
      )
    )
  );

create policy "HR or org managers can delete attendance rule sets"
  on public.attendance_rule_sets for delete to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'attendance.approve')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

-- 2. attendance_calculation_runs (read-only audit records)
create policy "Authorized members can view calculation runs"
  on public.attendance_calculation_runs for select to authenticated
  using (
    (
      (
        private.has_org_permission(organization_id, 'attendance.approve')
        or (
          private.has_org_permission(organization_id, 'attendance.read')
          and private.has_org_permission(organization_id, 'employees.read')
        )
      )
      and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    )
    or private.is_platform_admin()
  );

-- 3. attendance_events (immutable append-only; employee self-view or scoped attendance managers)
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
    or private.is_platform_admin()
  );

-- 4. attendance_daily_summaries (worker/backend computed; self-view or scoped attendance managers)
create policy "Authorized members can view accessible daily summaries"
  on public.attendance_daily_summaries for select to authenticated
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
    or private.is_platform_admin()
  );

-- 5. attendance_segments (worker/backend computed; self-view or scoped attendance managers)
create policy "Authorized members can view accessible attendance segments"
  on public.attendance_segments for select to authenticated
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
    or private.is_platform_admin()
  );

-- 6. attendance_exceptions (worker/backend computed; self-view or scoped attendance managers)
create policy "Authorized members can view accessible attendance exceptions"
  on public.attendance_exceptions for select to authenticated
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
    or private.is_platform_admin()
  );

-- 7. attendance_adjustments (auditable HR corrections; separate from raw punches; never hard-deleted)
create policy "Authorized members can view accessible attendance adjustments"
  on public.attendance_adjustments for select to authenticated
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
    or private.is_platform_admin()
  );

create policy "Employees can request or approvers can create attendance adjustments"
  on public.attendance_adjustments for insert to authenticated
  with check (
    requested_by = (select auth.uid())
    and exists (
      select 1 from public.employees e
      where e.id = employee_id
        and e.organization_id = attendance_adjustments.organization_id
    )
    and (
      (
        private.has_org_permission(organization_id, 'attendance.approve')
        and (branch_id is null or private.can_access_branch(organization_id, branch_id))
      )
      or (
        status = 'pending'
        and approved_by is null
        and rejected_by is null
        and reverted_by is null
        and private.has_org_permission(organization_id, 'attendance.read')
        and private.is_self_employee(organization_id, employee_id)
      )
    )
  );

create policy "Approvers can review or revert attendance adjustments in accessible branches"
  on public.attendance_adjustments for update to authenticated
  using (
    private.has_org_permission(organization_id, 'attendance.approve')
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  )
  with check (
    private.has_org_permission(organization_id, 'attendance.approve')
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );
