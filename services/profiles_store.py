"""User profiles and usage tracking."""

from __future__ import annotations

import logging
from datetime import datetime

from storage.supabase_client import db_client, supabase_enabled

log = logging.getLogger(__name__)


def _row_data(res) -> dict | None:
    if res is None:
        return None
    data = getattr(res, "data", None)
    if isinstance(data, dict):
        return data
    return None


def get_profile(user_id: str, *, user_jwt: str | None = None) -> dict | None:
    if not supabase_enabled():
        return _demo_profile(user_id)
    try:
        res = (
            db_client(user_jwt)
            .table("paper_flow_profiles")
            .select("*")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )
        row = _row_data(res)
        if row:
            _maybe_assign_share_code(user_id, row, user_jwt=user_jwt)
            return row
        return ensure_profile(user_id, email=None, user_jwt=user_jwt)
    except Exception as exc:
        log.warning("get_profile failed: %s", exc)
        return None


def _maybe_assign_share_code(
    user_id: str,
    profile: dict,
    *,
    user_jwt: str | None = None,
) -> None:
    from services.referrals_store import ensure_personal_referral_code, normalize_code

    code = profile.get("personal_referral_code")
    if not code or not normalize_code(code):
        ensure_personal_referral_code(user_id, user_jwt=user_jwt)


def ensure_profile(
    user_id: str,
    email: str | None,
    *,
    user_jwt: str | None = None,
) -> dict | None:
    if not supabase_enabled():
        return _demo_profile(user_id, email)
    row = {"id": user_id, "email": email or ""}
    try:
        client = db_client(user_jwt)
        client.table("paper_flow_profiles").upsert(row).execute()
        res = (
            client.table("paper_flow_profiles")
            .select("*")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )
        data = _row_data(res)
        if data:
            _maybe_assign_share_code(user_id, data, user_jwt=user_jwt)
            return data
        return None
    except Exception as exc:
        log.warning("ensure_profile failed: %s", exc)
        return None


def update_onboarding(
    user_id: str,
    payload: dict,
    *,
    user_jwt: str | None = None,
) -> dict | None:
    if not supabase_enabled():
        return {**_demo_profile(user_id), **payload, "onboarding_complete": True}
    allowed = {
        "full_name", "user_role", "institution", "country", "purpose",
        "purpose_detail", "field_of_study", "expected_volume", "referral_source",
    }
    patch = {k: v for k, v in payload.items() if k in allowed and v is not None}
    patch["onboarding_complete"] = True
    patch["updated_at"] = datetime.utcnow().isoformat() + "Z"
    try:
        db_client(user_jwt).table("paper_flow_profiles").update(patch).eq("id", user_id).execute()
        return get_profile(user_id, user_jwt=user_jwt)
    except Exception as exc:
        log.warning("update_onboarding failed: %s", exc)
        return None


def _maybe_reset_month(profile: dict) -> dict:
    reset_at = profile.get("month_reset_at")
    if not reset_at:
        return profile
    try:
        reset_dt = datetime.fromisoformat(str(reset_at).replace("Z", "+00:00"))
        now = datetime.utcnow().replace(tzinfo=reset_dt.tzinfo)
        if now >= reset_dt:
            profile["papers_this_month"] = 0
    except Exception:
        pass
    return profile


def increment_paper_usage(user_id: str, *, user_jwt: str | None = None) -> None:
    if not supabase_enabled():
        return
    profile = get_profile(user_id, user_jwt=user_jwt)
    if not profile:
        return
    profile = _maybe_reset_month(profile)
    month = int(profile.get("papers_this_month") or 0) + 1
    total = int(profile.get("papers_total") or 0) + 1
    try:
        db_client(user_jwt).table("paper_flow_profiles").update({
            "papers_this_month": month,
            "papers_total": total,
            "updated_at": datetime.utcnow().isoformat() + "Z",
        }).eq("id", user_id).execute()
    except Exception as exc:
        log.warning("increment_paper_usage failed: %s", exc)


def _demo_profile(user_id: str, email: str | None = None) -> dict:
    return {
        "id": user_id,
        "email": email or "demo@local",
        "onboarding_complete": True,
        "papers_total": 0,
        "wallet_balance": 10000,
        "personal_referral_code": "DEMO1234",
        "is_admin": False,
    }
