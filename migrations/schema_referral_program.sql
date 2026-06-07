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
