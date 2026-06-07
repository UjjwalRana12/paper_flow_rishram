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
