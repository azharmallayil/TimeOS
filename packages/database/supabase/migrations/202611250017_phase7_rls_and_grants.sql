-- Phase 7 Migration 17: Row Level Security & Least-Privilege Grants for Payroll, Reports, Integrations & Notifications

revoke all on
  public.payroll_policies,
  public.payroll_periods,
  public.payroll_summaries,
  public.report_export_jobs,
  public.integration_api_keys,
  public.webhook_subscriptions,
  public.integration_logs,
  public.notification_provider_configs,
  public.notification_templates,
  public.notification_preferences,
  public.notification_deliveries
from anon, authenticated;

grant select, insert, update on
  public.payroll_policies,
  public.payroll_periods,
  public.payroll_summaries,
  public.integration_api_keys,
  public.webhook_subscriptions,
  public.notification_provider_configs,
  public.notification_templates,
  public.notification_preferences
to authenticated;

grant delete on
  public.payroll_periods,
  public.payroll_summaries,
  public.webhook_subscriptions,
  public.notification_templates
to authenticated;

grant select, insert on
  public.report_export_jobs,
  public.integration_logs,
  public.notification_deliveries
to authenticated;

grant all on
  public.payroll_policies,
  public.payroll_periods,
  public.payroll_summaries,
  public.report_export_jobs,
  public.integration_api_keys,
  public.webhook_subscriptions,
  public.integration_logs,
  public.notification_provider_configs,
  public.notification_templates,
  public.notification_preferences,
  public.notification_deliveries
to service_role;

alter table public.payroll_policies enable row level security;
alter table public.payroll_periods enable row level security;
alter table public.payroll_summaries enable row level security;
alter table public.report_export_jobs enable row level security;
alter table public.integration_api_keys enable row level security;
alter table public.webhook_subscriptions enable row level security;
alter table public.integration_logs enable row level security;
alter table public.notification_provider_configs enable row level security;
alter table public.notification_templates enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.notification_deliveries enable row level security;

-- 1. payroll_policies
create policy "Org members with reports or payroll read can view payroll policies"
  on public.payroll_policies for select to authenticated
  using (
    private.is_org_member(organization_id)
    and (
      private.has_org_permission(organization_id, 'reports.read')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
      or private.is_platform_admin()
    )
  );

create policy "Org or HR admins can configure payroll policies"
  on public.payroll_policies for all to authenticated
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

-- 2. payroll_periods
create policy "Authorized members can view payroll periods"
  on public.payroll_periods for select to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'reports.read')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    or private.is_platform_admin()
  );

create policy "HR or Org admins can manage payroll periods"
  on public.payroll_periods for all to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'organizations.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    or private.is_platform_admin()
  )
  with check (
    (
      private.has_org_permission(organization_id, 'organizations.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    or private.is_platform_admin()
  );

-- 3. payroll_summaries
create policy "Self or authorized HR can view payroll summaries"
  on public.payroll_summaries for select to authenticated
  using (
    private.is_self_employee(organization_id, employee_id)
    or (
      (
        private.has_org_permission(organization_id, 'reports.read')
        or private.has_org_permission(organization_id, 'employees.manage')
        or private.has_org_permission(organization_id, 'organizations.manage')
      )
      and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    )
    or private.is_platform_admin()
  );

create policy "HR or Org admins can write unlocked payroll summaries"
  on public.payroll_summaries for all to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'organizations.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    or private.is_platform_admin()
  )
  with check (
    (
      private.has_org_permission(organization_id, 'organizations.manage')
      or private.has_org_permission(organization_id, 'employees.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    or private.is_platform_admin()
  );

-- 4. report_export_jobs
create policy "Authorized report readers can view export history"
  on public.report_export_jobs for select to authenticated
  using (
    private.has_org_permission(organization_id, 'reports.read')
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.has_org_permission(organization_id, 'organizations.manage')
    or private.is_platform_admin()
  );

create policy "Authorized report readers can log export jobs"
  on public.report_export_jobs for insert to authenticated
  with check (
    private.has_org_permission(organization_id, 'reports.read')
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.has_org_permission(organization_id, 'organizations.manage')
    or private.is_platform_admin()
  );

-- 5. integration_api_keys (Admins only)
create policy "Org admins can manage integration API keys"
  on public.integration_api_keys for all to authenticated
  using (
    private.has_org_permission(organization_id, 'organizations.manage')
    or private.is_platform_admin()
  )
  with check (
    private.has_org_permission(organization_id, 'organizations.manage')
    or private.is_platform_admin()
  );

-- 6. webhook_subscriptions (Admins only)
create policy "Org admins can manage webhook subscriptions"
  on public.webhook_subscriptions for all to authenticated
  using (
    private.has_org_permission(organization_id, 'organizations.manage')
    or private.is_platform_admin()
  )
  with check (
    private.has_org_permission(organization_id, 'organizations.manage')
    or private.is_platform_admin()
  );

-- 7. integration_logs (Admins & auditors)
create policy "Org admins or auditors can read integration logs"
  on public.integration_logs for select to authenticated
  using (
    private.has_org_permission(organization_id, 'organizations.manage')
    or private.has_org_permission(organization_id, 'audit_logs.read')
    or private.is_platform_admin()
  );

create policy "Org admins can append integration logs"
  on public.integration_logs for insert to authenticated
  with check (
    private.has_org_permission(organization_id, 'organizations.manage')
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.is_platform_admin()
  );

-- 8. notification_provider_configs
create policy "Org members can view provider channel statuses"
  on public.notification_provider_configs for select to authenticated
  using (
    private.has_org_permission(organization_id, 'organizations.manage')
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.is_platform_admin()
  );

create policy "Org admins can configure notification providers"
  on public.notification_provider_configs for all to authenticated
  using (
    private.has_org_permission(organization_id, 'organizations.manage')
    or private.is_platform_admin()
  )
  with check (
    private.has_org_permission(organization_id, 'organizations.manage')
    or private.is_platform_admin()
  );

-- 9. notification_templates
create policy "Org members can view active notification templates"
  on public.notification_templates for select to authenticated
  using (
    private.is_org_member(organization_id)
    or private.is_platform_admin()
  );

create policy "Org or HR admins can manage notification templates"
  on public.notification_templates for all to authenticated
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

-- 10. notification_preferences
create policy "Users can view own or org-default notification preferences"
  on public.notification_preferences for select to authenticated
  using (
    (private.is_org_member(organization_id) and (user_id = (select auth.uid()) or user_id is null))
    or private.has_org_permission(organization_id, 'organizations.manage')
    or private.is_platform_admin()
  );

create policy "Users can upsert own notification preferences and admins org defaults"
  on public.notification_preferences for all to authenticated
  using (
    (private.is_org_member(organization_id) and user_id = (select auth.uid()))
    or private.has_org_permission(organization_id, 'organizations.manage')
    or private.is_platform_admin()
  )
  with check (
    (private.is_org_member(organization_id) and user_id = (select auth.uid()))
    or private.has_org_permission(organization_id, 'organizations.manage')
    or private.is_platform_admin()
  );

-- 11. notification_deliveries
create policy "Recipients or admins can view notification deliveries"
  on public.notification_deliveries for select to authenticated
  using (
    (private.is_org_member(organization_id) and recipient_user_id = (select auth.uid()))
    or private.has_org_permission(organization_id, 'organizations.manage')
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.is_platform_admin()
  );

create policy "Authorized services or admins can insert notification deliveries"
  on public.notification_deliveries for insert to authenticated
  with check (
    private.has_org_permission(organization_id, 'organizations.manage')
    or private.has_org_permission(organization_id, 'employees.manage')
    or private.has_org_permission(organization_id, 'attendance.approve')
    or private.is_platform_admin()
  );
