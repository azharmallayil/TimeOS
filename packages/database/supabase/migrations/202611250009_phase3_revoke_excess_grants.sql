-- Phase 3 Migration 9: Enforce Least-Privilege Table Grants on Phase 3 Device Tables
-- (Neutralizes Supabase default schema privileges granting DML to authenticated on creation)

revoke all on
  public.device_models,
  public.devices,
  public.device_capabilities,
  public.device_credentials,
  public.device_heartbeats,
  public.device_sync_jobs,
  public.device_sync_logs,
  public.device_employee_mappings,
  public.device_raw_transactions,
  public.device_commands,
  public.device_command_results
from anon, authenticated;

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
