-- Paper Flow Studio — AUTH + profiles (run AFTER schema.sql)
-- Enables login/signup, onboarding data, RLS, paid-plan fields

-- ── User profiles (1:1 with auth.users) ─────────────────────────────────────
create table if not exists paper_flow_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  -- Who they are
  user_role text check (user_role in (
    'undergraduate', 'masters_student', 'phd_researcher', 'faculty',
    'industry_professional', 'independent', 'other'
  )),
  institution text,
  country text,
  -- Why they use the service
  purpose text check (purpose in (
    'thesis_dissertation', 'journal_article', 'coursework_assignment',
    'grant_proposal', 'conference_paper', 'literature_review', 'other'
  )),
  purpose_detail text,
  field_of_study text,
  expected_volume text check (expected_volume in ('1-2', '3-5', '6-10', '10+')),
  referral_source text,
  onboarding_complete boolean not null default false,
  -- Billing (paid service prep)
  plan text not null default 'free' check (plan in ('free', 'pro', 'team')),
  plan_status text not null default 'active' check (plan_status in ('active', 'past_due', 'canceled')),
  stripe_customer_id text,
  papers_this_month int not null default 0,
  papers_total int not null default 0,
  month_reset_at timestamptz not null default date_trunc('month', now()),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists paper_flow_profiles_plan_idx on paper_flow_profiles (plan);

-- Auto-create profile on signup
create or replace function paper_flow_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.paper_flow_profiles (id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists paper_flow_on_auth_user_created on auth.users;
create trigger paper_flow_on_auth_user_created
  after insert on auth.users
  for each row execute function paper_flow_handle_new_user();

-- ── Link existing tables to users ───────────────────────────────────────────
alter table paper_flow_jobs add column if not exists user_id uuid references auth.users (id) on delete cascade;
alter table paper_flow_workflows add column if not exists user_id uuid references auth.users (id) on delete cascade;

create index if not exists paper_flow_jobs_user_idx on paper_flow_jobs (user_id);
create index if not exists paper_flow_workflows_user_idx on paper_flow_workflows (user_id);

-- ── Row Level Security ──────────────────────────────────────────────────────
alter table paper_flow_profiles enable row level security;
alter table paper_flow_jobs enable row level security;
alter table paper_flow_states enable row level security;
alter table paper_flow_workflows enable row level security;
alter table paper_flow_shares enable row level security;

-- Profiles: users read/update own row only
drop policy if exists profiles_select_own on paper_flow_profiles;
create policy profiles_select_own on paper_flow_profiles
  for select using (auth.uid() = id);

drop policy if exists profiles_update_own on paper_flow_profiles;
create policy profiles_update_own on paper_flow_profiles
  for update using (auth.uid() = id);

drop policy if exists profiles_insert_own on paper_flow_profiles;
create policy profiles_insert_own on paper_flow_profiles
  for insert with check (auth.uid() = id);

-- Jobs: own data only
drop policy if exists jobs_select_own on paper_flow_jobs;
create policy jobs_select_own on paper_flow_jobs
  for select using (auth.uid() = user_id);

drop policy if exists jobs_insert_own on paper_flow_jobs;
create policy jobs_insert_own on paper_flow_jobs
  for insert with check (auth.uid() = user_id);

drop policy if exists jobs_update_own on paper_flow_jobs;
create policy jobs_update_own on paper_flow_jobs
  for update using (auth.uid() = user_id);

-- States: via job ownership
drop policy if exists states_select_own on paper_flow_states;
create policy states_select_own on paper_flow_states
  for select using (
    exists (
      select 1 from paper_flow_jobs j
      where j.id = paper_flow_states.job_id and j.user_id = auth.uid()
    )
  );

drop policy if exists states_upsert_own on paper_flow_states;
create policy states_upsert_own on paper_flow_states
  for all using (
    exists (
      select 1 from paper_flow_jobs j
      where j.id = paper_flow_states.job_id and j.user_id = auth.uid()
    )
  );

-- Saved workflows: own only
drop policy if exists workflows_select_own on paper_flow_workflows;
create policy workflows_select_own on paper_flow_workflows
  for select using (auth.uid() = user_id);

drop policy if exists workflows_mutate_own on paper_flow_workflows;
create policy workflows_mutate_own on paper_flow_workflows
  for all using (auth.uid() = user_id);

-- Share links: anyone can read (public import), only authenticated insert via service
drop policy if exists shares_public_read on paper_flow_shares;
create policy shares_public_read on paper_flow_shares
  for select using (true);
