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
