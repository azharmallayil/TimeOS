-- Phase 3 Migration 8: Row Level Security and Least-Privilege Grants for Device Tables

revoke all on all tables in schema public from anon;

grant select on public.device_models to authenticated;
grant select, insert, update, delete on public.devices to authenticated;
grant select on public.device_capabilities to authenticated;
grant select, insert, update on public.device_credentials to authenticated;
grant select on public.device_heartbeats to authenticated;
grant select, insert, update on public.device_sync_jobs to authenticated;
grant select on public.device_sync_logs to authenticated;
grant select, insert, update, delete on public.device_employee_mappings to authenticated;
grant select on public.device_raw_transactions to authenticated;
grant select, insert, update on public.device_commands to authenticated;
grant select on public.device_command_results to authenticated;

grant all on all tables in schema public to service_role;
grant usage, select on sequence public.device_command_seq to authenticated, service_role;

-- Enable RLS on ALL 11 Phase 3 tables
alter table public.device_models enable row level security;
alter table public.devices enable row level security;
alter table public.device_capabilities enable row level security;
alter table public.device_credentials enable row level security;
alter table public.device_heartbeats enable row level security;
alter table public.device_sync_jobs enable row level security;
alter table public.device_sync_logs enable row level security;
alter table public.device_employee_mappings enable row level security;
alter table public.device_raw_transactions enable row level security;
alter table public.device_commands enable row level security;
alter table public.device_command_results enable row level security;

-- 1. device_models (global compatibility catalog, read-only to authenticated users)
create policy "Authenticated users can view active device models"
  on public.device_models for select to authenticated
  using (is_active = true or private.is_platform_admin());

-- 2. devices (organization & branch scoped)
create policy "Members with devices.read can view accessible devices"
  on public.devices for select to authenticated
  using (
    (
      private.has_org_permission(organization_id, 'devices.read')
      and (branch_id is null or private.can_access_branch(organization_id, branch_id))
    )
    or private.is_platform_admin()
  );

create policy "Device managers can register devices in accessible branches"
  on public.devices for insert to authenticated
  with check (
    private.has_org_permission(organization_id, 'devices.manage')
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

create policy "Device managers can update devices in accessible branches"
  on public.devices for update to authenticated
  using (
    private.has_org_permission(organization_id, 'devices.manage')
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  )
  with check (
    private.has_org_permission(organization_id, 'devices.manage')
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

create policy "Device managers can delete devices"
  on public.devices for delete to authenticated
  using (
    private.has_org_permission(organization_id, 'devices.manage')
    and (branch_id is null or private.can_access_branch(organization_id, branch_id))
  );

-- 3. device_capabilities
create policy "Users can view global model capabilities or org device capabilities"
  on public.device_capabilities for select to authenticated
  using (
    organization_id is null
    or private.has_org_permission(organization_id, 'devices.read')
    or private.is_platform_admin()
  );

-- 4. device_credentials (strictly limited to devices.manage)
create policy "Device managers can view credential metadata"
  on public.device_credentials for select to authenticated
  using (
    private.has_org_permission(organization_id, 'devices.manage')
    or private.is_platform_admin()
  );

create policy "Device managers can issue credentials"
  on public.device_credentials for insert to authenticated
  with check (private.has_org_permission(organization_id, 'devices.manage'));

create policy "Device managers can revoke or rotate credentials"
  on public.device_credentials for update to authenticated
  using (private.has_org_permission(organization_id, 'devices.manage'))
  with check (private.has_org_permission(organization_id, 'devices.manage'));

-- 5. device_heartbeats (immutable telemetry)
create policy "Authorized members can view device heartbeats"
  on public.device_heartbeats for select to authenticated
  using (
    private.has_org_permission(organization_id, 'devices.read')
    or private.is_platform_admin()
  );

-- 6. device_sync_jobs
create policy "Authorized members can view device sync jobs"
  on public.device_sync_jobs for select to authenticated
  using (
    private.has_org_permission(organization_id, 'devices.read')
    or private.is_platform_admin()
  );

create policy "Device managers can create or update device sync jobs"
  on public.device_sync_jobs for insert to authenticated
  with check (private.has_org_permission(organization_id, 'devices.manage'));

create policy "Device managers can update device sync jobs"
  on public.device_sync_jobs for update to authenticated
  using (private.has_org_permission(organization_id, 'devices.manage'))
  with check (private.has_org_permission(organization_id, 'devices.manage'));

-- 7. device_sync_logs
create policy "Authorized members can view org device sync logs"
  on public.device_sync_logs for select to authenticated
  using (
    (organization_id is not null and private.has_org_permission(organization_id, 'devices.read'))
    or private.is_platform_admin()
  );

-- 8. device_employee_mappings
create policy "Authorized members can view device employee mappings"
  on public.device_employee_mappings for select to authenticated
  using (
    private.has_org_permission(organization_id, 'devices.read')
    or private.is_platform_admin()
  );

create policy "Device managers can insert device employee mappings"
  on public.device_employee_mappings for insert to authenticated
  with check (private.has_org_permission(organization_id, 'devices.manage'));

create policy "Device managers can update device employee mappings"
  on public.device_employee_mappings for update to authenticated
  using (private.has_org_permission(organization_id, 'devices.manage'))
  with check (private.has_org_permission(organization_id, 'devices.manage'));

create policy "Device managers can delete device employee mappings"
  on public.device_employee_mappings for delete to authenticated
  using (private.has_org_permission(organization_id, 'devices.manage'));

-- 9. device_raw_transactions (strictly append-only from gateway; read-only to org users)
create policy "Authorized members can view org raw attendance transactions"
  on public.device_raw_transactions for select to authenticated
  using (
    private.has_org_permission(organization_id, 'devices.read')
    or private.has_org_permission(organization_id, 'attendance.read')
    or private.is_platform_admin()
  );

-- 10. device_commands
create policy "Authorized members can view org device commands"
  on public.device_commands for select to authenticated
  using (
    private.has_org_permission(organization_id, 'devices.read')
    or private.is_platform_admin()
  );

create policy "Device managers can queue non-template device commands"
  on public.device_commands for insert to authenticated
  with check (
    private.has_org_permission(organization_id, 'devices.manage')
    and issued_by = (select auth.uid())
  );

create policy "Device managers can cancel or expire pending commands"
  on public.device_commands for update to authenticated
  using (private.has_org_permission(organization_id, 'devices.manage'))
  with check (private.has_org_permission(organization_id, 'devices.manage'));

-- 11. device_command_results (immutable command execution receipts)
create policy "Authorized members can view device command results"
  on public.device_command_results for select to authenticated
  using (
    private.has_org_permission(organization_id, 'devices.read')
    or private.is_platform_admin()
  );
