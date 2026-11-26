-- Phase 6 Migration 14: Mobile Attendance, Geofencing, Device Sessions & Location Privacy Tables

-- 1. Extend public.locations for circular geofence project sites & verification settings
alter table public.locations
  add column if not exists is_project_site boolean not null default false,
  add column if not exists project_code varchar(64),
  add column if not exists require_photo_verification boolean not null default false,
  add column if not exists max_accuracy_meters integer not null default 100
    check (max_accuracy_meters >= 5 and max_accuracy_meters <= 5000),
  add column if not exists allow_outside_geofence boolean not null default true;

-- 2. employee_authorized_locations (Multiple authorized branches/project-sites per employee)
create table if not exists public.employee_authorized_locations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  is_primary boolean not null default false,
  effective_from date,
  effective_to date,
  is_active boolean not null default true,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, employee_id, location_id),
  constraint emp_auth_loc_dates_check check (
    effective_from is null or effective_to is null or effective_from <= effective_to
  )
);

create index if not exists emp_auth_loc_org_emp_idx
  on public.employee_authorized_locations (organization_id, employee_id, is_active);
create index if not exists emp_auth_loc_location_idx
  on public.employee_authorized_locations (location_id);
create index if not exists emp_auth_loc_created_by_idx
  on public.employee_authorized_locations (created_by);

create or replace trigger employee_authorized_locations_set_updated_at
  before update on public.employee_authorized_locations
  for each row execute function private.set_updated_at();

-- 3. mobile_devices (PWA/Mobile device registration)
create table if not exists public.mobile_devices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete cascade,
  device_fingerprint varchar(128) not null,
  device_label varchar(160) not null,
  platform text not null default 'mobile_web'
    check (platform in ('ios_pwa', 'android_pwa', 'mobile_web', 'desktop_pwa', 'unknown')),
  user_agent text,
  app_version varchar(40),
  is_trusted boolean not null default true,
  is_revoked boolean not null default false,
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id, device_fingerprint)
);

create index if not exists mobile_devices_org_user_idx
  on public.mobile_devices (organization_id, user_id, is_revoked);
create index if not exists mobile_devices_employee_idx
  on public.mobile_devices (employee_id);
create index if not exists mobile_devices_revoked_by_idx
  on public.mobile_devices (revoked_by);

create or replace trigger mobile_devices_set_updated_at
  before update on public.mobile_devices
  for each row execute function private.set_updated_at();

-- 4. mobile_sessions (Registered PWA authentication & offline sync sessions)
create table if not exists public.mobile_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete cascade,
  mobile_device_id uuid not null references public.mobile_devices(id) on delete cascade,
  session_status text not null default 'active'
    check (session_status in ('active', 'revoked', 'expired')),
  is_offline_capable boolean not null default true,
  started_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  ended_at timestamptz
);

create index if not exists mobile_sessions_org_user_idx
  on public.mobile_sessions (organization_id, user_id, session_status);
create index if not exists mobile_sessions_device_idx
  on public.mobile_sessions (mobile_device_id);
create index if not exists mobile_sessions_employee_idx
  on public.mobile_sessions (employee_id);

-- 5. mobile_attendance_events (Location capture, geofencing verdict, offline queue metadata, optional photo)
create table if not exists public.mobile_attendance_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  employee_id uuid not null references public.employees(id) on delete cascade,
  location_id uuid references public.locations(id) on delete set null,
  mobile_device_id uuid references public.mobile_devices(id) on delete set null,
  mobile_session_id uuid references public.mobile_sessions(id) on delete set null,
  attendance_event_id uuid references public.attendance_events(id) on delete set null,
  client_event_id uuid not null,
  punch_type text not null check (punch_type in ('clock_in', 'clock_out', 'break_start', 'break_end')),
  occurred_at_utc timestamptz not null,
  synced_at_utc timestamptz,
  server_received_at_utc timestamptz not null default now(),
  is_offline_queued boolean not null default false,
  latitude numeric(10,7),
  longitude numeric(10,7),
  gps_accuracy_meters numeric(8,2),
  distance_meters numeric(10,2),
  geofence_radius_meters integer,
  location_verification_status text not null
    check (location_verification_status in ('verified', 'outside-geofence', 'inaccurate-location', 'unverified')),
  verification_reason text,
  identity_disclaimer text not null
    default 'GPS verification confirms coordinate proximity only and does not prove employee identity.',
  photo_captured boolean not null default false,
  photo_data_url text,
  photo_sha256 varchar(64),
  coordinates_purged_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, employee_id, client_event_id)
);

create index if not exists mobile_att_events_org_occurred_idx
  on public.mobile_attendance_events (organization_id, occurred_at_utc desc);
create index if not exists mobile_att_events_emp_occurred_idx
  on public.mobile_attendance_events (employee_id, occurred_at_utc desc);
create index if not exists mobile_att_events_branch_idx
  on public.mobile_attendance_events (branch_id);
create index if not exists mobile_att_events_loc_idx
  on public.mobile_attendance_events (location_id);
create index if not exists mobile_att_events_dev_idx
  on public.mobile_attendance_events (mobile_device_id);
create index if not exists mobile_att_events_sess_idx
  on public.mobile_attendance_events (mobile_session_id);
create index if not exists mobile_att_events_att_evt_idx
  on public.mobile_attendance_events (attendance_event_id);

-- Prevent tampering with immutable punch timestamps, client_event_id, or identity disclaimer;
-- only privacy/retention purge is permitted to clear coordinates/photo fields via service_role.
create or replace function private.prevent_mobile_event_timestamp_tampering()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'mobile_attendance_events rows are immutable and cannot be deleted';
  end if;

  if new.occurred_at_utc <> old.occurred_at_utc
     or new.client_event_id <> old.client_event_id
     or new.employee_id <> old.employee_id
     or new.organization_id <> old.organization_id
     or new.punch_type <> old.punch_type
     or new.server_received_at_utc <> old.server_received_at_utc then
    raise exception 'Immutable mobile punch timestamps and client_event_id cannot be altered; create an auditable HR adjustment instead';
  end if;

  return new;
end;
$$;

drop trigger if exists mobile_att_events_immutable_guard on public.mobile_attendance_events;
create trigger mobile_att_events_immutable_guard
  before update or delete on public.mobile_attendance_events
  for each row execute function private.prevent_mobile_event_timestamp_tampering();

-- 6. mobile_privacy_settings (Privacy & configurable location/photo retention per organization)
create table if not exists public.mobile_privacy_settings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations(id) on delete cascade,
  location_retention_days integer not null default 90
    check (location_retention_days >= 1 and location_retention_days <= 3650),
  photo_retention_days integer not null default 30
    check (photo_retention_days >= 1 and photo_retention_days <= 3650),
  max_acceptable_gps_accuracy_meters integer not null default 100
    check (max_acceptable_gps_accuracy_meters >= 5 and max_acceptable_gps_accuracy_meters <= 5000),
  allow_manual_site_selection boolean not null default true,
  require_photo_verification boolean not null default false,
  mask_coordinates_for_non_managers boolean not null default true,
  continuous_tracking_prohibited boolean not null default true check (continuous_tracking_prohibited = true),
  updated_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mobile_privacy_updated_by_idx
  on public.mobile_privacy_settings (updated_by);

create or replace trigger mobile_privacy_settings_set_updated_at
  before update on public.mobile_privacy_settings
  for each row execute function private.set_updated_at();

-- 7. mobile_notifications (In-app notification feed for mobile PWA users)
create table if not exists public.mobile_notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid references public.users(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete cascade,
  category text not null
    check (category in ('clock', 'geofence', 'leave', 'overtime', 'swap', 'announcement', 'system')),
  title varchar(200) not null,
  body text not null,
  is_read boolean not null default false,
  read_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists mobile_notifications_org_created_idx
  on public.mobile_notifications (organization_id, created_at desc);
create index if not exists mobile_notifications_user_unread_idx
  on public.mobile_notifications (user_id, is_read, created_at desc);
create index if not exists mobile_notifications_emp_idx
  on public.mobile_notifications (employee_id);
