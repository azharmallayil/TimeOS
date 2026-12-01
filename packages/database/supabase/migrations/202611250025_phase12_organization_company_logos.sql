-- Phase 12 Migration 1: Client Company Logos (Public Storage Bucket + Organization Branding Columns)

-- 1. Public Storage bucket for client company logos shown on workspace shells and branded client login pages.
-- Restricted strictly to safe raster image formats (PNG, JPEG, WebP) up to 2 MiB; writes/deletes happen via service_role API.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'organization-logos',
  'organization-logos',
  true,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set public = true,
    file_size_limit = 2097152,
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

-- 2. Branding logo metadata & URL columns on public.organizations
alter table public.organizations
  add column if not exists logo_bucket varchar(100),
  add column if not exists logo_path text,
  add column if not exists logo_mime_type varchar(50)
    check (logo_mime_type is null or logo_mime_type in ('image/png', 'image/jpeg', 'image/webp')),
  add column if not exists logo_url text,
  add column if not exists logo_updated_at timestamptz;
