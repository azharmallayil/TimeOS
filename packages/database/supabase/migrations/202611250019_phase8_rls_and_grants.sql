-- Phase 8 Migration 19: Row Level Security & Least-Privilege Grants for Workforce Intelligence & AI Assistant

revoke all on
  public.ai_provider_configs,
  public.workforce_insights,
  public.ai_assistant_sessions,
  public.ai_assistant_messages
from anon, authenticated;

grant select, insert, update on
  public.ai_provider_configs,
  public.workforce_insights,
  public.ai_assistant_sessions
to authenticated;

grant select, insert on
  public.ai_assistant_messages
to authenticated;

grant all on
  public.ai_provider_configs,
  public.workforce_insights,
  public.ai_assistant_sessions,
  public.ai_assistant_messages
to service_role;

alter table public.ai_provider_configs enable row level security;
alter table public.workforce_insights enable row level security;
alter table public.ai_assistant_sessions enable row level security;
alter table public.ai_assistant_messages enable row level security;

-- 1. ai_provider_configs
create policy "Authorized org members can view AI provider config metadata"
  on public.ai_provider_configs for select to authenticated
  using (
    private.is_org_member(organization_id)
    and (
      private.has_org_permission(organization_id, 'organizations.manage')
      or private.has_org_permission(organization_id, 'reports.read')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.is_platform_admin()
    )
  );

create policy "Org admins can configure AI providers"
  on public.ai_provider_configs for all to authenticated
  using (
    private.has_org_permission(organization_id, 'organizations.manage')
    or private.is_platform_admin()
  )
  with check (
    private.has_org_permission(organization_id, 'organizations.manage')
    or private.is_platform_admin()
  );

-- 2. workforce_insights (branch-scoped & role-filtered advisory insights)
create policy "Authorized members can inspect scoped workforce insights"
  on public.workforce_insights for select to authenticated
  using (
    (
      private.is_self_employee(organization_id, employee_id)
      or (
        (
          private.has_org_permission(organization_id, 'reports.read')
          or private.has_org_permission(organization_id, 'attendance.approve')
          or private.has_org_permission(organization_id, 'employees.read')
        )
        and (branch_id is null or private.can_access_branch(organization_id, branch_id))
      )
      or private.is_platform_admin()
    )
  );

create policy "Authorized managers or HR can update insight statuses"
  on public.workforce_insights for all to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'attendance.approve')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    or private.is_platform_admin()
  )
  with check (
    (
      private.has_org_permission(organization_id, 'attendance.approve')
      or private.has_org_permission(organization_id, 'employees.manage')
      or private.has_org_permission(organization_id, 'organizations.manage')
    )
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    or private.is_platform_admin()
  );

-- 3. ai_assistant_sessions (strictly private to owning org member)
create policy "Users can view their own AI assistant sessions"
  on public.ai_assistant_sessions for select to authenticated
  using (
    private.is_org_member(organization_id)
    and user_id = (select auth.uid())
  );

create policy "Users can create or update their own AI assistant sessions"
  on public.ai_assistant_sessions for insert to authenticated
  with check (
    private.is_org_member(organization_id)
    and user_id = (select auth.uid())
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

create policy "Users can update their own AI assistant sessions"
  on public.ai_assistant_sessions for update to authenticated
  using (
    private.is_org_member(organization_id)
    and user_id = (select auth.uid())
  )
  with check (
    private.is_org_member(organization_id)
    and user_id = (select auth.uid())
  );

-- 4. ai_assistant_messages (append-only per-user Q&A log)
create policy "Users can read their own AI assistant messages"
  on public.ai_assistant_messages for select to authenticated
  using (
    private.is_org_member(organization_id)
    and user_id = (select auth.uid())
  );

create policy "Users can append their own AI assistant messages"
  on public.ai_assistant_messages for insert to authenticated
  with check (
    private.is_org_member(organization_id)
    and user_id = (select auth.uid())
  );
