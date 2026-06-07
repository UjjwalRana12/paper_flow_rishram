-- Concurrency + idempotency fixes (run after schema_pricing_settings.sql)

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

-- One active or completed paper per user + topic (failed jobs free the slot)
create unique index if not exists paper_flow_jobs_user_topic_active_uidx
  on paper_flow_jobs (user_id, topic_normalized)
  where status in ('queued', 'running', 'completed')
    and user_id is not null
    and topic_normalized is not null
    and topic_normalized <> '';

-- Razorpay payment idempotency (prevents double wallet credit)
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
