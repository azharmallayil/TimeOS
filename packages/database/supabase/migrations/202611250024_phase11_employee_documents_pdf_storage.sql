-- Phase 11 Migration 24: Private Worker / Employee ID PDF Storage & Metadata Columns

-- 1. Private Supabase Storage bucket for worker IDs, passports, iqamas, contracts, and compliance PDFs
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'employee-documents',
  'employee-documents',
  false,
  10485760,
  array['application/pdf']
)
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['application/pdf'];

-- 2. Extend public.employee_documents to record stored PDF file metadata
alter table public.employee_documents
  add column if not exists file_name varchar(255),
  add column if not exists mime_type varchar(100),
  add column if not exists file_size_bytes integer,
  add column if not exists storage_bucket varchar(100) default 'employee-documents';

alter table public.employee_documents
  drop constraint if exists employee_documents_mime_type_check;

alter table public.employee_documents
  add constraint employee_documents_mime_type_check
  check (mime_type is null or mime_type = 'application/pdf');

alter table public.employee_documents
  drop constraint if exists employee_documents_file_size_bytes_check;

alter table public.employee_documents
  add constraint employee_documents_file_size_bytes_check
  check (file_size_bytes is null or (file_size_bytes > 0 and file_size_bytes <= 10485760));
