-- Global paper + Razorpay pricing (admin-controlled, single row)

create table if not exists paper_flow_pricing_settings (
  id int primary key default 1 check (id = 1),
  list_price_inr numeric not null default 2000 check (list_price_inr >= 1),
  sale_price_inr numeric not null default 1500 check (sale_price_inr >= 1),
  razorpay_default_topup_inr numeric not null default 1 check (razorpay_default_topup_inr >= 1),
  updated_at timestamptz not null default now()
);

insert into paper_flow_pricing_settings (id) values (1) on conflict (id) do nothing;
