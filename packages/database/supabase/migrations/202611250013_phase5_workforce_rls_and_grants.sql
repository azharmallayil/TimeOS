-- Phase 5 Migration 13: RLS Policies and Least-Privilege Grants for HR & Workforce Tables

-- Enforce least-privilege table grants
revoke all on
  public.shift_templates,
  public.shift_patterns,
  public.roster_entries,
  public.roster_history,
  public.shift_swap_requests,
  public.leave_types,
  public.leave_balances,
  public.leave_accrual_logs,
  public.leave_requests,
  public.overtime_rules,
  public.overtime_requests,
  public.holidays,
  public.announcements
from anon, authenticated;

grant select, insert, update, delete on
  public.shift_templates,
  public.shift_patterns,
  public.roster_entries,
  public.leave_types,
  public.overtime_rules,
  public.holidays,
  public.announcements
to authenticated;

grant select on public.roster_history to authenticated;
grant select on public.leave_balances to authenticated;
grant select on public.leave_accrual_logs to authenticated;
grant select, insert, update on
  public.shift_swap_requests,
  public.leave_requests,
  public.overtime_requests
to authenticated;

grant all on
  public.shift_templates,
  public.shift_patterns,
  public.roster_entries,
  public.roster_history,
  public.shift_swap_requests,
  public.leave_types,
  public.leave_balances,
  public.leave_accrual_logs,
  public.leave_requests,
  public.overtime_rules,
  public.overtime_requests,
  public.holidays,
  public.announcements
to service_role;

alter table public.shift_templates enable row level security;
alter table public.shift_patterns enable row level security;
alter table public.roster_entries enable row level security;
alter table public.roster_history enable row level security;
alter table public.shift_swap_requests enable row level security;
alter table public.leave_types enable row level security;
alter table public.leave_balances enable row level security;
alter table public.leave_accrual_logs enable row level security;
alter table public.leave_requests enable row level security;
alter table public.overtime_rules enable row level security;
alter table public.overtime_requests enable row level security;
alter table public.holidays enable row level security;
alter table public.announcements enable row level security;

-- Shared org-management helper expression replicated cleanly per table
-- 1. shift_templates
create policy "Members can view accessible shift templates"
  on public.shift_templates for select to authenticated
  using (
    (private.is_org_member(organization_id) and (branch_id is null or private.can_access_branch(organization_id, branch_id)))
    or private.is_platform_admin()
  );

create policy "HR or workflow managers can create shift templates"
  on public.shift_templates for insert to authenticated
  with check (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

create policy "HR or workflow managers can update shift templates"
  on public.shift_templates for update to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  )
  with check (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

create policy "HR or workflow managers can delete shift templates"
  on public.shift_templates for delete to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

-- 2. shift_patterns
create policy "Members can view accessible shift patterns"
  on public.shift_patterns for select to authenticated
  using (
    (private.is_org_member(organization_id) and (branch_id is null or private.can_access_branch(organization_id, branch_id)))
    or private.is_platform_admin()
  );

create policy "HR or workflow managers can create shift patterns"
  on public.shift_patterns for insert to authenticated
  with check (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

create policy "HR or workflow managers can update shift patterns"
  on public.shift_patterns for update to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  )
  with check (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

create policy "HR or workflow managers can delete shift patterns"
  on public.shift_patterns for delete to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

-- 3. roster_entries
create policy "Authorized members can view accessible roster entries"
  on public.roster_entries for select to authenticated
  using (
    private.is_self_employee(organization_id, employee_id)
    or (
      (
        private.has_org_permission(organization_id, 'attendance.approve')
        or (private.has_org_permission(organization_id, 'attendance.read') and private.has_org_permission(organization_id, 'employees.read'))
      )
      and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    )
    or private.is_platform_admin()
  );

create policy "HR managers can assign roster entries"
  on public.roster_entries for insert to authenticated
  with check (
    (
      private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'attendance.approve')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    and exists (select 1 from public.employees e where e.id = employee_id and e.organization_id = roster_entries.organization_id)
  );

create policy "HR managers or approvers can update roster entries"
  on public.roster_entries for update to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'attendance.approve')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  )
  with check (
    (
      private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'attendance.approve')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

create policy "HR managers can delete roster entries"
  on public.roster_entries for delete to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'workflows.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

-- 4. roster_history (append-only via backend service_role; read-only to authorized org/self viewers)
create policy "Authorized members can view roster history"
  on public.roster_history for select to authenticated
  using (
    private.is_self_employee(organization_id, employee_id)
    or private.has_org_permission(organization_id, 'employees.read')
    or private.has_org_permission(organization_id, 'attendance.approve')
    or private.is_platform_admin()
  );

-- 5. shift_swap_requests
create policy "Participants and managers can view shift swap requests"
  on public.shift_swap_requests for select to authenticated
  using (
    private.is_self_employee(organization_id, requester_employee_id)
    or private.is_self_employee(organization_id, target_employee_id)
    or (
      (private.has_org_permission(organization_id, 'attendance.approve') or private.has_org_permission(organization_id, 'employees.read'))
      and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    )
    or private.is_platform_admin()
  );

create policy "Employees can initiate shift swap requests"
  on public.shift_swap_requests for insert to authenticated
  with check (
    exists (select 1 from public.employees e where e.id = requester_employee_id and e.organization_id = shift_swap_requests.organization_id)
    and exists (select 1 from public.employees e where e.id = target_employee_id and e.organization_id = shift_swap_requests.organization_id)
    and (
      (private.has_org_permission(organization_id, 'attendance.read') and private.is_self_employee(organization_id, requester_employee_id) and status = 'pending_peer')
      or (private.has_org_permission(organization_id, 'attendance.approve') and (branch_id is null or private.can_access_branch(organization_id, branch_id)))
    )
  );

create policy "Peers can accept or managers can review shift swap requests"
  on public.shift_swap_requests for update to authenticated
  using (
    private.is_self_employee(organization_id, requester_employee_id)
    or private.is_self_employee(organization_id, target_employee_id)
    or (private.has_org_permission(organization_id, 'attendance.approve') and (branch_id is null or private.can_access_branch(organization_id, branch_id)))
  )
  with check (
    (private.has_org_permission(organization_id, 'attendance.approve') and (branch_id is null or private.can_access_branch(organization_id, branch_id)))
    or (private.is_self_employee(organization_id, requester_employee_id) and status = 'cancelled')
    or (private.is_self_employee(organization_id, target_employee_id) and status in ('pending_manager', 'rejected'))
  );

-- 6. leave_types
create policy "Members can view organization leave types"
  on public.leave_types for select to authenticated
  using (private.is_org_member(organization_id) or private.is_platform_admin());

create policy "HR managers can create leave types"
  on public.leave_types for insert to authenticated
  with check (
    private.has_org_permission(organization_id, 'workflows.manage')
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.has_org_permission(organization_id, 'organizations.manage')
  );

create policy "HR managers can update leave types"
  on public.leave_types for update to authenticated
  using (
    private.has_org_permission(organization_id, 'workflows.manage')
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.has_org_permission(organization_id, 'organizations.manage')
  )
  with check (
    private.has_org_permission(organization_id, 'workflows.manage')
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.has_org_permission(organization_id, 'organizations.manage')
  );

create policy "HR managers can delete leave types"
  on public.leave_types for delete to authenticated
  using (
    private.has_org_permission(organization_id, 'workflows.manage')
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.has_org_permission(organization_id, 'organizations.manage')
  );

-- 7. leave_balances (read-only under RLS; backend service_role mutates atomically on accrual/approval)
create policy "Employees and HR can view accessible leave balances"
  on public.leave_balances for select to authenticated
  using (
    private.is_self_employee(organization_id, employee_id)
    or private.has_org_permission(organization_id, 'employees.read')
    or private.has_org_permission(organization_id, 'attendance.approve')
    or private.is_platform_admin()
  );

-- 8. leave_accrual_logs (append-only ledger; read-only to authorized org/self viewers)
create policy "Employees and HR can view leave accrual logs"
  on public.leave_accrual_logs for select to authenticated
  using (
    private.is_self_employee(organization_id, employee_id)
    or private.has_org_permission(organization_id, 'employees.read')
    or private.has_org_permission(organization_id, 'attendance.approve')
    or private.is_platform_admin()
  );

-- 9. leave_requests
create policy "Employees and scoped managers can view leave requests"
  on public.leave_requests for select to authenticated
  using (
    private.is_self_employee(organization_id, employee_id)
    or (
      (private.has_org_permission(organization_id, 'attendance.approve') or private.has_org_permission(organization_id, 'employees.read'))
      and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    )
    or private.is_platform_admin()
  );

create policy "Employees can apply or HR can submit leave requests"
  on public.leave_requests for insert to authenticated
  with check (
    exists (select 1 from public.employees e where e.id = employee_id and e.organization_id = leave_requests.organization_id)
    and (
      (private.has_org_permission(organization_id, 'attendance.read') and private.is_self_employee(organization_id, employee_id) and status = 'pending' and final_decision_by is null)
      or (private.has_org_permission(organization_id, 'employees.manage') and (branch_id is null or private.can_access_branch(organization_id, branch_id)))
    )
  );

create policy "Approvers can review or employees can cancel own pending leave requests"
  on public.leave_requests for update to authenticated
  using (
    (private.is_self_employee(organization_id, employee_id) and status = 'pending')
    or (private.has_org_permission(organization_id, 'attendance.approve') and (branch_id is null or private.can_access_branch(organization_id, branch_id)))
  )
  with check (
    (private.is_self_employee(organization_id, employee_id) and status = 'cancelled')
    or (private.has_org_permission(organization_id, 'attendance.approve') and (branch_id is null or private.can_access_branch(organization_id, branch_id)))
  );

-- 10. overtime_rules
create policy "Members can view accessible overtime rules"
  on public.overtime_rules for select to authenticated
  using (
    (private.is_org_member(organization_id) and (branch_id is null or private.can_access_branch(organization_id, branch_id)))
    or private.is_platform_admin()
  );

create policy "HR managers can create overtime rules"
  on public.overtime_rules for insert to authenticated
  with check (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

create policy "HR managers can update overtime rules"
  on public.overtime_rules for update to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  )
  with check (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

create policy "HR managers can delete overtime rules"
  on public.overtime_rules for delete to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

-- 11. overtime_requests
create policy "Employees and scoped managers can view overtime requests"
  on public.overtime_requests for select to authenticated
  using (
    private.is_self_employee(organization_id, employee_id)
    or (
      (private.has_org_permission(organization_id, 'attendance.approve') or private.has_org_permission(organization_id, 'employees.read'))
      and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    )
    or private.is_platform_admin()
  );

create policy "Employees can request or HR can create overtime requests"
  on public.overtime_requests for insert to authenticated
  with check (
    exists (select 1 from public.employees e where e.id = employee_id and e.organization_id = overtime_requests.organization_id)
    and (
      (private.has_org_permission(organization_id, 'attendance.read') and private.is_self_employee(organization_id, employee_id) and status = 'pending' and reviewed_by is null)
      or (private.has_org_permission(organization_id, 'employees.manage') and (branch_id is null or private.can_access_branch(organization_id, branch_id)))
    )
  );

create policy "Approvers can review or employees can cancel own pending overtime requests"
  on public.overtime_requests for update to authenticated
  using (
    (private.is_self_employee(organization_id, employee_id) and status = 'pending')
    or (private.has_org_permission(organization_id, 'attendance.approve') and (branch_id is null or private.can_access_branch(organization_id, branch_id)))
  )
  with check (
    (private.is_self_employee(organization_id, employee_id) and status = 'cancelled')
    or (private.has_org_permission(organization_id, 'attendance.approve') and (branch_id is null or private.can_access_branch(organization_id, branch_id)))
  );

-- 12. holidays
create policy "Members can view applicable organization holidays"
  on public.holidays for select to authenticated
  using (
    (
      private.is_org_member(organization_id)
      and (
        scope in ('national', 'company')
        or (scope = 'branch' and private.can_access_branch(organization_id, branch_id))
        or (scope = 'employee' and (private.is_self_employee(organization_id, employee_id) or private.has_org_permission(organization_id, 'employees.read')))
      )
    )
    or private.is_platform_admin()
  );

create policy "HR managers can create holidays"
  on public.holidays for insert to authenticated
  with check (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    and (employee_id is null or exists (select 1 from public.employees e where e.id = employee_id and e.organization_id = holidays.organization_id))
  );

create policy "HR managers can update holidays"
  on public.holidays for update to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  )
  with check (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

create policy "HR managers can delete holidays"
  on public.holidays for delete to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

-- 13. announcements
create policy "Members can view active accessible announcements"
  on public.announcements for select to authenticated
  using (
    (
      private.is_org_member(organization_id)
      and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    )
    or private.is_platform_admin()
  );

create policy "HR managers can create announcements"
  on public.announcements for insert to authenticated
  with check (
    (
      private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

create policy "HR managers can update announcements"
  on public.announcements for update to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  )
  with check (
    (
      private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

create policy "HR managers can delete announcements"
  on public.announcements for delete to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'workflows.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );
