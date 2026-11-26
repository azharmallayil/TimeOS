-- Phase 2 Migration 2: System Roles, Permissions, Subscription Plans, and Auth User Sync Trigger

-- System roles matching shared UserRole hierarchy
insert into public.roles (organization_id, code, name, description, hierarchy_level, is_system)
values
  (null, 'platform_owner', 'Platform Owner', 'Full SaaS platform owner', 100, true),
  (null, 'saas_admin', 'SaaS Administrator', 'SaaS platform operations administrator', 90, true),
  (null, 'company_admin', 'Company Administrator', 'Full organization administrator', 70, true),
  (null, 'branch_admin', 'Branch Administrator', 'Administrator scoped to assigned branches', 60, true),
  (null, 'hr_manager', 'HR Manager', 'Human resources and workforce management', 50, true),
  (null, 'department_manager', 'Department Manager', 'Department team & approval lead', 40, true),
  (null, 'approver', 'Approver', 'Workflow request approver', 30, true),
  (null, 'employee', 'Employee', 'Self-service employee access', 10, true),
  (null, 'auditor', 'Read-only Auditor', 'Read-only audit and compliance inspection', 5, true)
on conflict (code) where organization_id is null do nothing;

-- System permissions
insert into public.permissions (code, module, description)
values
  ('organizations.read', 'organizations', 'View organization details and settings'),
  ('organizations.manage', 'organizations', 'Update organization settings'),
  ('branches.read', 'branches', 'View branches and locations'),
  ('branches.manage', 'branches', 'Create and manage branches and locations'),
  ('departments.read', 'departments', 'View departments and cost centers'),
  ('departments.manage', 'departments', 'Create and manage departments and cost centers'),
  ('employees.read', 'employees', 'View employee records and documents'),
  ('employees.manage', 'employees', 'Create and update employee records'),
  ('memberships.read', 'access', 'View organization members and roles'),
  ('memberships.manage', 'access', 'Invite members and manage role/branch assignments'),
  ('workflows.read', 'workflows', 'View approval workflows'),
  ('workflows.manage', 'workflows', 'Create and configure approval workflows'),
  ('devices.read', 'devices', 'View registered devices'),
  ('devices.manage', 'devices', 'Register and manage devices'),
  ('attendance.read', 'attendance', 'View attendance logs and summaries'),
  ('attendance.approve', 'attendance', 'Approve attendance corrections and requests'),
  ('reports.read', 'reports', 'View and export reports'),
  ('audit_logs.read', 'audit', 'Inspect organization audit logs')
on conflict (code) do nothing;

-- Role -> Permission assignments
with role_perm_map(role_code, perm_code) as (
  values
    -- company_admin gets all org permissions
    ('company_admin', 'organizations.read'),
    ('company_admin', 'organizations.manage'),
    ('company_admin', 'branches.read'),
    ('company_admin', 'branches.manage'),
    ('company_admin', 'departments.read'),
    ('company_admin', 'departments.manage'),
    ('company_admin', 'employees.read'),
    ('company_admin', 'employees.manage'),
    ('company_admin', 'memberships.read'),
    ('company_admin', 'memberships.manage'),
    ('company_admin', 'workflows.read'),
    ('company_admin', 'workflows.manage'),
    ('company_admin', 'devices.read'),
    ('company_admin', 'devices.manage'),
    ('company_admin', 'attendance.read'),
    ('company_admin', 'attendance.approve'),
    ('company_admin', 'reports.read'),
    ('company_admin', 'audit_logs.read'),

    -- branch_admin (branch-scoped via user_branch_assignments)
    ('branch_admin', 'organizations.read'),
    ('branch_admin', 'branches.read'),
    ('branch_admin', 'departments.read'),
    ('branch_admin', 'employees.read'),
    ('branch_admin', 'employees.manage'),
    ('branch_admin', 'memberships.read'),
    ('branch_admin', 'workflows.read'),
    ('branch_admin', 'devices.read'),
    ('branch_admin', 'devices.manage'),
    ('branch_admin', 'attendance.read'),
    ('branch_admin', 'attendance.approve'),
    ('branch_admin', 'reports.read'),

    -- hr_manager
    ('hr_manager', 'organizations.read'),
    ('hr_manager', 'branches.read'),
    ('hr_manager', 'departments.read'),
    ('hr_manager', 'departments.manage'),
    ('hr_manager', 'employees.read'),
    ('hr_manager', 'employees.manage'),
    ('hr_manager', 'memberships.read'),
    ('hr_manager', 'workflows.read'),
    ('hr_manager', 'workflows.manage'),
    ('hr_manager', 'attendance.read'),
    ('hr_manager', 'attendance.approve'),
    ('hr_manager', 'reports.read'),

    -- department_manager
    ('department_manager', 'organizations.read'),
    ('department_manager', 'branches.read'),
    ('department_manager', 'departments.read'),
    ('department_manager', 'employees.read'),
    ('department_manager', 'attendance.read'),
    ('department_manager', 'attendance.approve'),
    ('department_manager', 'reports.read'),

    -- approver
    ('approver', 'organizations.read'),
    ('approver', 'attendance.read'),
    ('approver', 'attendance.approve'),

    -- employee (self-service)
    ('employee', 'organizations.read'),
    ('employee', 'branches.read'),
    ('employee', 'departments.read'),
    ('employee', 'attendance.read'),

    -- auditor (read-only)
    ('auditor', 'organizations.read'),
    ('auditor', 'branches.read'),
    ('auditor', 'departments.read'),
    ('auditor', 'employees.read'),
    ('auditor', 'memberships.read'),
    ('auditor', 'workflows.read'),
    ('auditor', 'devices.read'),
    ('auditor', 'attendance.read'),
    ('auditor', 'reports.read'),
    ('auditor', 'audit_logs.read')
)
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from role_perm_map m
join public.roles r on r.code = m.role_code and r.organization_id is null
join public.permissions p on p.code = m.perm_code
on conflict do nothing;

-- Configurable subscription plan limits (no hard-coded prices)
insert into public.subscription_plans (code, name, description, max_employees, max_devices, max_branches, trial_days, enabled_modules)
values
  ('trial', 'Trial', 'Evaluation plan for new organizations', 25, 3, 2, 14, '{"biometric_attendance":true,"mobile_attendance":true,"leave_management":true,"shift_management":true,"reporting":true}'::jsonb),
  ('starter', 'Starter', 'Small workforce single-site attendance', 100, 10, 3, 14, '{"biometric_attendance":true,"mobile_attendance":true,"leave_management":true,"shift_management":true,"reporting":true}'::jsonb),
  ('professional', 'Professional', 'Multi-branch workforce and HR automation', 500, 50, 20, 14, '{"biometric_attendance":true,"mobile_attendance":true,"geofencing":true,"leave_management":true,"shift_management":true,"overtime_rules":true,"reporting":true}'::jsonb),
  ('enterprise', 'Enterprise', 'High-scale distributed biometric fleets', 5000, 500, 200, 30, '{"biometric_attendance":true,"mobile_attendance":true,"geofencing":true,"leave_management":true,"shift_management":true,"overtime_rules":true,"reporting":true,"api_access":true}'::jsonb)
on conflict (code) do nothing;

-- Sync new auth.users signups to public.users + public.user_profiles safely.
-- Never reads roles or authorization claims from raw_user_meta_data.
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
  v_first := pg_catalog.coalesce(pg_catalog.nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'first_name'), ''), '');
  v_last := pg_catalog.coalesce(pg_catalog.nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'last_name'), ''), '');
  v_display := pg_catalog.nullif(pg_catalog.btrim(pg_catalog.concat_ws(' ', v_first, v_last)), '');

  insert into public.users (id, email, is_platform_admin, is_active)
  values (new.id, pg_catalog.coalesce(new.email, ''), false, true)
  on conflict (id) do update
    set email = excluded.email;

  insert into public.user_profiles (id, first_name, last_name, display_name)
  values (new.id, v_first, v_last, v_display)
  on conflict (id) do nothing;

  return new;
end;
$$;

create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();
