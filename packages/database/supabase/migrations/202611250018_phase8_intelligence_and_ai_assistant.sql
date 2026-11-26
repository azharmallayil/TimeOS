-- Phase 8 Migration 18: Workforce Intelligence, Anomaly Alerts, AI Provider Configs & Permission-Filtered AI Assistant

-- 1. ai_provider_configs (replaceable AI model providers per organization; defaults to free/local or deterministic fallback)
create table if not exists public.ai_provider_configs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations(id) on delete cascade,
  provider_kind text not null default 'deterministic_fallback'
    check (provider_kind in ('deterministic_fallback', 'ollama_local', 'openai_compatible')),
  display_name varchar(160) not null default 'TimeOS Deterministic Fallback',
  model_name varchar(160) not null default 'llama3.2:3b',
  endpoint_url text,
  secret_ciphertext text,
  is_enabled boolean not null default true,
  use_deterministic_fallback boolean not null default true,
  timeout_ms integer not null default 8000 check (timeout_ms >= 500 and timeout_ms <= 60000),
  temperature numeric(3,2) not null default 0.10 check (temperature >= 0 and temperature <= 1),
  updated_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ai_provider_configs_updated_by_idx
  on public.ai_provider_configs (updated_by);

create or replace trigger ai_provider_configs_set_updated_at
  before update on public.ai_provider_configs
  for each row execute function private.set_updated_at();

-- 2. workforce_insights (advisory anomalies, unusual overtime, missed punches, duplicate identities, suspicious locations, expiry notices)
-- Never silently modifies attendance_daily_summaries, attendance_events, or payroll_summaries.
create table if not exists public.workforce_insights (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  employee_id uuid references public.employees(id) on delete set null,
  category text not null
    check (
      category in (
        'attendance_anomaly',
        'unusual_overtime',
        'repeated_missed_punch',
        'duplicate_identity',
        'suspicious_location',
        'document_expiry'
      )
    ),
  severity text not null default 'medium'
    check (severity in ('info', 'low', 'medium', 'high', 'critical')),
  status text not null default 'open'
    check (status in ('open', 'acknowledged', 'dismissed', 'resolved')),
  fingerprint varchar(128) not null,
  title varchar(220) not null,
  summary text not null,
  recommendation text not null,
  is_prediction boolean not null default true,
  confidence_score numeric(4,3) not null default 0.850 check (confidence_score >= 0 and confidence_score <= 1),
  period_start date not null,
  period_end date not null,
  data_scope_label varchar(220) not null,
  evidence_json jsonb not null default '{}'::jsonb,
  provider_used varchar(120) not null default 'deterministic_fallback',
  acknowledged_by uuid references public.users(id) on delete set null,
  acknowledged_at timestamptz,
  resolution_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, fingerprint),
  constraint workforce_insights_period_check check (period_start <= period_end)
);

create index if not exists workforce_insights_org_status_idx
  on public.workforce_insights (organization_id, status, category, created_at desc);
create index if not exists workforce_insights_branch_idx
  on public.workforce_insights (branch_id);
create index if not exists workforce_insights_employee_idx
  on public.workforce_insights (employee_id);
create index if not exists workforce_insights_ack_by_idx
  on public.workforce_insights (acknowledged_by);

create or replace trigger workforce_insights_set_updated_at
  before update on public.workforce_insights
  for each row execute function private.set_updated_at();

-- 3. ai_assistant_sessions (per-user tenant-isolated conversation threads)
create table if not exists public.ai_assistant_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  title varchar(200) not null default 'Workforce Intelligence Session',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ai_assistant_sessions_org_user_idx
  on public.ai_assistant_sessions (organization_id, user_id, updated_at desc);
create index if not exists ai_assistant_sessions_branch_idx
  on public.ai_assistant_sessions (branch_id);

create or replace trigger ai_assistant_sessions_set_updated_at
  before update on public.ai_assistant_sessions
  for each row execute function private.set_updated_at();

-- 4. ai_assistant_messages (append-only Q&A audit ledger with explicit period, data scope, fallback indicator, and verified citations)
create table if not exists public.ai_assistant_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.ai_assistant_sessions(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  question text not null,
  answer text not null,
  detected_intent varchar(80) not null,
  period_start date not null,
  period_end date not null,
  data_scope_label varchar(220) not null,
  is_prediction boolean not null default false,
  provider_used varchar(120) not null,
  used_fallback boolean not null default false,
  citations jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  constraint ai_assistant_messages_period_check check (period_start <= period_end)
);

create index if not exists ai_assistant_messages_session_idx
  on public.ai_assistant_messages (session_id, created_at asc);
create index if not exists ai_assistant_messages_org_user_idx
  on public.ai_assistant_messages (organization_id, user_id, created_at desc);
