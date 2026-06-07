-- ########## schema.sql ##########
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

-- ########## schema_auth.sql ##########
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

-- ########## schema_billing.sql ##########
-- Paper Flow — per-paper billing + referral codes + admin (run AFTER schema_auth.sql)

-- ── Wallet & admin on profiles ───────────────────────────────────────────────
alter table paper_flow_profiles add column if not exists wallet_balance numeric not null default 0;
alter table paper_flow_profiles add column if not exists is_admin boolean not null default false;
alter table paper_flow_profiles add column if not exists personal_referral_code text unique;

-- ── Job audit fields (who, topic, when, cost) ───────────────────────────────
alter table paper_flow_jobs add column if not exists topic text;
alter table paper_flow_jobs add column if not exists user_name text;
alter table paper_flow_jobs add column if not exists user_email text;
alter table paper_flow_jobs add column if not exists referral_code text;
alter table paper_flow_jobs add column if not exists cost_charged numeric;
alter table paper_flow_jobs add column if not exists started_at timestamptz;

create index if not exists paper_flow_jobs_topic_idx on paper_flow_jobs (topic);
create index if not exists paper_flow_jobs_started_idx on paper_flow_jobs (started_at desc);

-- ── Referral codes (admin-created or user personal codes) ───────────────────
create table if not exists paper_flow_referral_codes (
  code text primary key,
  discount_percent int not null default 0 check (discount_percent >= 0 and discount_percent <= 100),
  discount_amount numeric not null default 0 check (discount_amount >= 0),
  max_uses int,
  uses_count int not null default 0,
  owner_user_id uuid references auth.users (id) on delete set null,
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists paper_flow_referral_active_idx on paper_flow_referral_codes (active);

-- ── Wallet transactions (audit trail) ─────────────────────────────────────────
create table if not exists paper_flow_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  job_id text references paper_flow_jobs (id) on delete set null,
  amount numeric not null,
  balance_after numeric,
  referral_code text,
  txn_type text not null check (txn_type in (
    'paper_charge', 'refund', 'topup', 'referral_bonus', 'signup_bonus'
  )),
  note text,
  created_at timestamptz not null default now()
);

create index if not exists paper_flow_txn_user_idx on paper_flow_transactions (user_id, created_at desc);
create index if not exists paper_flow_txn_job_idx on paper_flow_transactions (job_id);

-- Personal referral code on signup (trigger update)
create or replace function paper_flow_set_personal_referral()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.personal_referral_code is null then
    new.personal_referral_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  end if;
  return new;
end;
$$;

drop trigger if exists paper_flow_profile_referral_code on paper_flow_profiles;
create trigger paper_flow_profile_referral_code
  before insert on paper_flow_profiles
  for each row execute function paper_flow_set_personal_referral();

-- ########## schema_referral_v2.sql ##########
-- One-time secure referral codes (run AFTER schema_billing.sql)

alter table paper_flow_referral_codes add column if not exists used_by_user_id uuid references auth.users (id) on delete set null;
alter table paper_flow_referral_codes add column if not exists used_at timestamptz;

-- Existing admin codes: enforce single use when max_uses was null
update paper_flow_referral_codes
set max_uses = 1
where max_uses is null and uses_count = 0;

-- ########## schema_referral_program.sql ##########
-- Referral program: settings, share rewards, activity log (run AFTER schema_referral_v2.sql)

-- ── Global referral rules (admin-controlled, single row) ─────────────────────
create table if not exists paper_flow_referral_settings (
  id int primary key default 1 check (id = 1),
  -- Friend who TYPES your share code gets this discount on paper price
  referee_discount_percent int not null default 15 check (referee_discount_percent >= 0 and referee_discount_percent <= 100),
  referee_discount_amount numeric not null default 0 check (referee_discount_amount >= 0),
  -- YOU earn this wallet credit when a friend completes a paper with your code
  referrer_bonus_inr numeric not null default 200 check (referrer_bonus_inr >= 0),
  -- Admin one-time voucher default discount (can override per voucher)
  voucher_discount_percent int not null default 20 check (voucher_discount_percent >= 0 and voucher_discount_percent <= 100),
  voucher_discount_amount numeric not null default 0 check (voucher_discount_amount >= 0),
  updated_at timestamptz not null default now()
);

insert into paper_flow_referral_settings (id) values (1) on conflict (id) do nothing;

-- ── Profile referral stats ───────────────────────────────────────────────────
alter table paper_flow_profiles add column if not exists referrals_count int not null default 0;
alter table paper_flow_profiles add column if not exists referral_earnings numeric not null default 0;

-- ── Activity log (who referred whom, admin visibility) ───────────────────────
create table if not exists paper_flow_referral_events (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  code_type text not null check (code_type in ('personal', 'voucher')),
  referrer_user_id uuid references auth.users (id) on delete set null,
  referrer_email text,
  referrer_name text,
  referee_user_id uuid not null references auth.users (id) on delete cascade,
  referee_email text,
  referee_name text,
  job_id text references paper_flow_jobs (id) on delete set null,
  paper_topic text,
  referee_discount_inr numeric not null default 0,
  referrer_bonus_inr numeric not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists paper_flow_ref_events_created_idx on paper_flow_referral_events (created_at desc);
create index if not exists paper_flow_ref_events_referrer_idx on paper_flow_referral_events (referrer_user_id);

-- === schema_wallet_rpc.sql ===
-- Atomic wallet adjust (prevents read-modify-write races on paper_flow_profiles).

create or replace function paper_flow_adjust_wallet(
  p_user_id uuid,
  p_delta numeric,
  p_txn_type text,
  p_job_id text default null,
  p_referral_code text default null,
  p_note text default null
) returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  new_bal numeric;
begin
  update paper_flow_profiles
  set wallet_balance = wallet_balance + p_delta,
      updated_at = now()
  where id = p_user_id
    and wallet_balance + p_delta >= 0
  returning wallet_balance into new_bal;

  if not found then
    return null;
  end if;

  insert into paper_flow_transactions (
    user_id, job_id, amount, balance_after, referral_code, txn_type, note
  ) values (
    p_user_id, p_job_id, p_delta, new_bal, p_referral_code, p_txn_type, p_note
  );

  return new_bal;
end;
$$;

-- Lock down: only the server (service_role) may move money. The anon key is
-- shipped to the browser, so a public EXECUTE grant on a SECURITY DEFINER
-- function would let anyone credit any wallet.
revoke execute on function paper_flow_adjust_wallet(uuid, numeric, text, text, text, text) from public, anon, authenticated;
grant  execute on function paper_flow_adjust_wallet(uuid, numeric, text, text, text, text) to service_role;

-- ########## schema_pricing_settings.sql ##########
create table if not exists paper_flow_pricing_settings (
  id int primary key default 1 check (id = 1),
  list_price_inr numeric not null default 2000 check (list_price_inr >= 1),
  sale_price_inr numeric not null default 1500 check (sale_price_inr >= 1),
  razorpay_default_topup_inr numeric not null default 1 check (razorpay_default_topup_inr >= 1),
  updated_at timestamptz not null default now()
);

insert into paper_flow_pricing_settings (id) values (1) on conflict (id) do nothing;

-- ########## schema_concurrency_fixes.sql ##########
-- Normalized topic for duplicate-run guards (matches Python normalize_topic casefold)
alter table paper_flow_jobs add column if not exists topic_normalized text;

update paper_flow_jobs
set topic_normalized = lower(regexp_replace(trim(coalesce(topic, '')), '\s+', ' ', 'g'))
where topic is not null
  and topic <> ''
  and (topic_normalized is null or topic_normalized = '');

create index if not exists paper_flow_jobs_topic_norm_idx
  on paper_flow_jobs (user_id, topic_normalized)
  where topic_normalized is not null;

create unique index if not exists paper_flow_jobs_user_topic_active_uidx
  on paper_flow_jobs (user_id, topic_normalized)
  where status in ('queued', 'running', 'completed')
    and user_id is not null
    and topic_normalized is not null
    and topic_normalized <> '';

create table if not exists paper_flow_razorpay_payments (
  payment_id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  order_id text not null,
  amount_inr numeric not null check (amount_inr > 0),
  created_at timestamptz not null default now()
);

create index if not exists paper_flow_razorpay_payments_user_idx
  on paper_flow_razorpay_payments (user_id, created_at desc);

alter table paper_flow_razorpay_payments disable row level security;

create or replace function paper_flow_credit_razorpay_topup(
  p_user_id uuid,
  p_payment_id text,
  p_order_id text,
  p_amount numeric,
  p_note text default null
) returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  new_bal numeric;
  note text;
  inserted int;
begin
  if p_amount is null or p_amount <= 0 then
    return null;
  end if;

  insert into paper_flow_razorpay_payments (payment_id, user_id, order_id, amount_inr)
  values (p_payment_id, p_user_id, p_order_id, p_amount)
  on conflict (payment_id) do nothing;

  get diagnostics inserted = row_count;
  if inserted = 0 then
    select wallet_balance into new_bal
    from paper_flow_profiles
    where id = p_user_id;
    return new_bal;
  end if;

  note := coalesce(p_note, 'Razorpay ' || p_payment_id || ' order ' || p_order_id);
  new_bal := paper_flow_adjust_wallet(
    p_user_id, p_amount, 'topup', null, null, note
  );
  return new_bal;
end;
$$;

revoke execute on function paper_flow_credit_razorpay_topup(uuid, text, text, numeric, text)
  from public, anon, authenticated;
grant execute on function paper_flow_credit_razorpay_topup(uuid, text, text, numeric, text)
  to service_role;

