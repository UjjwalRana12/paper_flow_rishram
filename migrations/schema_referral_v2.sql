-- One-time secure referral codes (run AFTER schema_billing.sql)

alter table paper_flow_referral_codes add column if not exists used_by_user_id uuid references auth.users (id) on delete set null;
alter table paper_flow_referral_codes add column if not exists used_at timestamptz;

-- Existing admin codes: enforce single use when max_uses was null
update paper_flow_referral_codes
set max_uses = 1
where max_uses is null and uses_count = 0;
