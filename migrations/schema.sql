-- Paper Flow Studio — run once in Supabase SQL Editor
-- Project: z_Research_paper only (not allo_backend)

create extension if not exists "pgcrypto";

-- ── Jobs (runs, progress, results) ──────────────────────────────────────────
create table if not exists paper_flow_jobs (
  id text primary key,
  status text not null default 'queued',
  notify_email text,
  result jsonb,
  error text,
  md_path text,
  pdf_path text,
  template_id text not null default 'classic',
  elapsed double precision,
  node_section_map jsonb not null default '{}'::jsonb,
  revision int not null default 1,
  last_reedit jsonb,
  flow_nodes jsonb not null default '[]'::jsonb,
  flow_edges jsonb not null default '[]'::jsonb,
  completed_node_ids jsonb not null default '[]'::jsonb,
  failed_node_id text,
  can_resume boolean not null default false,
  events jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists paper_flow_jobs_status_idx on paper_flow_jobs (status);
create index if not exists paper_flow_jobs_updated_idx on paper_flow_jobs (updated_at desc);

-- ── Checkpoints (resume / re-edit state) ────────────────────────────────────
create table if not exists paper_flow_states (
  job_id text primary key,
  state jsonb not null,
  meta jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ── Saved workflows (Save / Load in UI) ─────────────────────────────────────
create table if not exists paper_flow_workflows (
  id text primary key,
  name text not null,
  nodes jsonb not null,
  edges jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists paper_flow_workflows_updated_idx on paper_flow_workflows (updated_at desc);

-- ── Shared workflow links ───────────────────────────────────────────────────
create table if not exists paper_flow_shares (
  id text primary key,
  name text not null,
  nodes jsonb not null,
  edges jsonb not null,
  created_at timestamptz not null default now()
);

-- Auto-update updated_at on jobs
create or replace function paper_flow_set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists paper_flow_jobs_updated on paper_flow_jobs;
create trigger paper_flow_jobs_updated
  before update on paper_flow_jobs
  for each row execute function paper_flow_set_updated_at();

-- RLS off for server-side access via service role / backend key
alter table paper_flow_jobs disable row level security;
alter table paper_flow_states disable row level security;
alter table paper_flow_workflows disable row level security;
alter table paper_flow_shares disable row level security;
