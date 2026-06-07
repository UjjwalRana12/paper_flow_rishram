"""Wallet credits for per-paper billing."""

from __future__ import annotations

import logging

from storage.supabase_client import get_supabase, supabase_enabled

log = logging.getLogger(__name__)


def get_balance(user_id: str) -> float:
    if not supabase_enabled():
        return 10_000.0
    try:
        res = (
            get_supabase()
            .table("paper_flow_profiles")
            .select("wallet_balance")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )
        if res.data:
            return float(res.data.get("wallet_balance") or 0)
    except Exception as exc:
        log.warning("get_balance failed: %s", exc)
    return 0.0


def adjust_balance(
    user_id: str,
    delta: float,
    txn_type: str,
    *,
    job_id: str | None = None,
    referral_code: str | None = None,
    note: str | None = None,
) -> float | None:
    """Add (positive) or deduct (negative) credits atomically. Returns new balance or None."""
    if not supabase_enabled():
        return 10_000.0 + delta

    rounded = round(delta, 2)
    if rounded == 0:
        return get_balance(user_id)

    try:
        res = get_supabase().rpc(
            "paper_flow_adjust_wallet",
            {
                "p_user_id": user_id,
                "p_delta": rounded,
                "p_txn_type": txn_type,
                "p_job_id": job_id,
                "p_referral_code": referral_code,
                "p_note": note,
            },
        ).execute()
        if res.data is None:
            return None
        return float(res.data)
    except Exception as exc:
        log.warning("adjust_balance RPC failed: %s", exc)
        return None


def charge_paper(
    user_id: str,
    job_id: str,
    amount: float,
    referral_code: str | None = None,
) -> bool:
    return adjust_balance(
        user_id, -amount, "paper_charge", job_id=job_id, referral_code=referral_code,
        note="Research paper generation",
    ) is not None


def refund_paper(user_id: str, job_id: str, amount: float) -> bool:
    return adjust_balance(
        user_id, amount, "refund", job_id=job_id, note="Run failed — refund",
    ) is not None


def topup_user(user_id: str, amount: float, note: str | None = None) -> float | None:
    if amount <= 0:
        return None
    return adjust_balance(user_id, amount, "topup", note=note or "Admin top-up")


def _rpc_unavailable(exc: Exception) -> bool:
    msg = str(exc).lower()
    return (
        "pgrst202" in msg
        or "could not find the function" in msg
        or "paper_flow_razorpay_payments" in msg
    )


def razorpay_payment_credited(payment_id: str) -> bool:
    """True if this Razorpay payment_id was already credited to a wallet."""
    if not supabase_enabled() or not payment_id:
        return False
    try:
        res = (
            get_supabase()
            .table("paper_flow_razorpay_payments")
            .select("payment_id")
            .eq("payment_id", payment_id)
            .limit(1)
            .execute()
        )
        if res.data:
            return True
    except Exception as exc:
        log.debug("razorpay_payments lookup failed: %s", exc)
    marker = f"razorpay:{payment_id}"
    try:
        res = (
            get_supabase()
            .table("paper_flow_transactions")
            .select("id")
            .eq("txn_type", "topup")
            .ilike("note", f"%{marker}%")
            .limit(1)
            .execute()
        )
        return bool(res.data)
    except Exception as exc:
        log.warning("razorpay_payment_credited check failed: %s", exc)
        return False


def razorpay_topup_rpc_ready() -> bool:
    """True when the idempotent Razorpay credit RPC exists in Supabase."""
    if not supabase_enabled():
        return False
    try:
        get_supabase().rpc(
            "paper_flow_credit_razorpay_topup",
            {
                "p_user_id": "00000000-0000-0000-0000-000000000000",
                "p_payment_id": "__rpc_probe__",
                "p_order_id": "__rpc_probe__",
                "p_amount": 0,
            },
        ).execute()
        return True
    except Exception as exc:
        msg = str(exc).lower()
        if "pgrst202" in msg or "could not find the function" in msg:
            return False
        return True


def _credit_razorpay_topup_fallback(
    user_id: str,
    payment_id: str,
    amount_inr: float,
    note: str | None,
) -> float | None:
    """Credit wallet when idempotency RPC migration is not applied yet."""
    if razorpay_payment_credited(payment_id):
        return get_balance(user_id)
    txn_note = note or f"Razorpay {payment_id} razorpay:{payment_id}"
    balance = adjust_balance(user_id, amount_inr, "topup", note=txn_note)
    if balance is None:
        log.error("Razorpay fallback top-up failed for payment %s", payment_id)
    else:
        log.warning(
            "Razorpay credited via fallback (run migrations/schema_razorpay.sql for atomic idempotency)"
        )
    return balance


def credit_razorpay_topup(
    user_id: str,
    payment_id: str,
    order_id: str,
    amount_inr: float,
    note: str | None = None,
) -> float | None:
    """Atomically credit wallet once per Razorpay payment_id."""
    if not supabase_enabled():
        return 10_000.0 + amount_inr

    rounded = round(amount_inr, 2)
    if rounded <= 0:
        return None

    try:
        res = get_supabase().rpc(
            "paper_flow_credit_razorpay_topup",
            {
                "p_user_id": user_id,
                "p_payment_id": payment_id,
                "p_order_id": order_id,
                "p_amount": rounded,
                "p_note": note,
            },
        ).execute()
        if res.data is None:
            return None
        return float(res.data)
    except Exception as exc:
        if _rpc_unavailable(exc):
            return _credit_razorpay_topup_fallback(user_id, payment_id, rounded, note)
        log.warning("credit_razorpay_topup RPC failed: %s", exc)
        return None
