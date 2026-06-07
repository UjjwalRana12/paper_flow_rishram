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
