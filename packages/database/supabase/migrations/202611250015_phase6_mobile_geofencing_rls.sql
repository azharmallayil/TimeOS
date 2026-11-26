-- Phase 6 Migration 15: Row Level Security & Least-Privilege Grants for Mobile & Geofencing

revoke all on
  public.employee_authorized_locations,
  public.mobile_devices,
  public.mobile_sessions,
  public.mobile_attendance_events,
  public.mobile_privacy_settings,
  public.mobile_notifications
from anon, authenticated;

grant select, insert, update, delete on
  public.employee_authorized_locations,
  public.mobile_devices,
  public.mobile_sessions
to authenticated;

grant select, insert on public.mobile_attendance_events to authenticated;
grant select, insert, update on public.mobile_privacy_settings to authenticated;
grant select, insert, update on public.mobile_notifications to authenticated;

grant all on
  public.employee_authorized_locations,
  public.mobile_devices,
  public.mobile_sessions,
  public.mobile_attendance_events,
  public.mobile_privacy_settings,
  public.mobile_notifications
to service_role;

alter table public.employee_authorized_locations enable row level security;
alter table public.mobile_devices enable row level security;
alter table public.mobile_sessions enable row level security;
alter table public.mobile_attendance_events enable row level security;
alter table public.mobile_privacy_settings enable row level security;
alter table public.mobile_notifications enable row level security;

-- 1. employee_authorized_locations
create policy "Members can view accessible employee authorized locations"
  on public.employee_authorized_locations for select to authenticated
  using (
    private.is_self_employee(organization_id, employee_id)
    or private.has_org_permission(organization_id, 'employees.read')
    or private.has_org_permission(organization_id, 'attendance.approve')
    or private.is_platform_admin()
  );

create policy "HR managers can manage employee authorized locations"
  on public.employee_authorized_locations for all to authenticated
  using (
    private.has_org_permission(organization_id, 'employees.manage')
    or private.has_org_permission(organization_id, 'organizations.manage')
    or private.is_platform_admin()
  )
  with check (
    (
      private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
      or private.is_platform_admin()
    )
    and exists (
      select 1 from public.employees e
      where e.id = employee_id and e.organization_id = employee_authorized_locations.organization_id
    )
    and exists (
      select 1 from public.locations l
      where l.id = location_id and l.organization_id = employee_authorized_locations.organization_id
    )
  );

-- 2. mobile_devices
create policy "Users and HR can view accessible mobile devices"
  on public.mobile_devices for select to authenticated
  using (
    (private.is_org_member(organization_id) and user_id = (select auth.uid()))
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.has_org_permission(organization_id, 'attendance.approve')
    or private.is_platform_admin()
  );

create policy "Members can register own mobile devices"
  on public.mobile_devices for insert to authenticated
  with check (
    private.is_org_member(organization_id)
    and (user_id = (select auth.uid()) or private.has_org_permission(organization_id, 'employees.manage'))
  );

create policy "Owners or HR can update mobile devices"
  on public.mobile_devices for update to authenticated
  using (
    (private.is_org_member(organization_id) and user_id = (select auth.uid()))
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.is_platform_admin()
  )
  with check (
    (private.is_org_member(organization_id) and user_id = (select auth.uid()))
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.is_platform_admin()
  );

create policy "HR can remove mobile devices"
  on public.mobile_devices for delete to authenticated
  using (
    private.has_org_permission(organization_id, 'employees.manage')
    or private.is_platform_admin()
  );

-- 3. mobile_sessions
create policy "Users and HR can view mobile sessions"
  on public.mobile_sessions for select to authenticated
  using (
    (private.is_org_member(organization_id) and user_id = (select auth.uid()))
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.is_platform_admin()
  );

create policy "Members can open own mobile sessions"
  on public.mobile_sessions for insert to authenticated
  with check (
    private.is_org_member(organization_id)
    and user_id = (select auth.uid())
  );

create policy "Owners or HR can update mobile sessions"
  on public.mobile_sessions for update to authenticated
  using (
    (private.is_org_member(organization_id) and user_id = (select auth.uid()))
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.is_platform_admin()
  )
  with check (
    (private.is_org_member(organization_id) and user_id = (select auth.uid()))
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.is_platform_admin()
  );

-- 4. mobile_attendance_events (Role-restricted location visibility, immutable timestamps)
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
    or private.is_platform_admin()
  );

create policy "Self employee or HR can insert mobile attendance events"
  on public.mobile_attendance_events for insert to authenticated
  with check (
    (
      private.is_self_employee(organization_id, employee_id)
      or private.has_org_permission(organization_id, 'employees.manage')
    )
    and exists (
      select 1 from public.employees e
      where e.id = employee_id and e.organization_id = mobile_attendance_events.organization_id
    )
    and (
      location_id is null
      or exists (
        select 1 from public.locations l
        where l.id = location_id and l.organization_id = mobile_attendance_events.organization_id
      )
    )
  );

-- 5. mobile_privacy_settings
create policy "Org members can view mobile privacy settings"
  on public.mobile_privacy_settings for select to authenticated
  using (
    private.is_org_member(organization_id)
    or private.is_platform_admin()
  );

create policy "Org or HR admins can configure mobile privacy settings"
  on public.mobile_privacy_settings for all to authenticated
  using (
    private.has_org_permission(organization_id, 'organizations.manage')
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.is_platform_admin()
  )
  with check (
    private.has_org_permission(organization_id, 'organizations.manage')
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.is_platform_admin()
  );

-- 6. mobile_notifications
create policy "Users and HR can view accessible notifications"
  on public.mobile_notifications for select to authenticated
  using (
    (private.is_org_member(organization_id) and (user_id = (select auth.uid()) or private.is_self_employee(organization_id, employee_id)))
    or private.has_org_permission(organization_id, 'attendance.approve')
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.is_platform_admin()
  );

create policy "Authorized services or HR can create mobile notifications"
  on public.mobile_notifications for insert to authenticated
  with check (
    private.is_org_member(organization_id)
    and (
      user_id = (select auth.uid())
      or private.is_self_employee(organization_id, employee_id)
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'attendance.approve')
    )
  );

create policy "Recipients can mark mobile notifications read"
  on public.mobile_notifications for update to authenticated
  using (
    (private.is_org_member(organization_id) and (user_id = (select auth.uid()) or private.is_self_employee(organization_id, employee_id)))
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.is_platform_admin()
  )
  with check (
    (private.is_org_member(organization_id) and (user_id = (select auth.uid()) or private.is_self_employee(organization_id, employee_id)))
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.is_platform_admin()
  );
