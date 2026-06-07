"""Admin-controlled referral program rules."""

from __future__ import annotations

import logging
from datetime import datetime

from core.config import settings
from storage.supabase_client import get_supabase, supabase_enabled

log = logging.getLogger(__name__)

_DEFAULTS = {
    "referee_discount_percent": settings.referee_discount_percent,
    "referee_discount_amount": settings.referee_discount_amount,
    "referrer_bonus_inr": settings.referrer_bonus_inr,
    "voucher_discount_percent": settings.voucher_discount_percent,
    "voucher_discount_amount": settings.voucher_discount_amount,
}


def get_referral_settings() -> dict:
    if not supabase_enabled():
        return dict(_DEFAULTS)
    try:
        res = (
            get_supabase()
            .table("paper_flow_referral_settings")
            .select("*")
            .eq("id", 1)
            .maybe_single()
            .execute()
        )
        if res.data:
            return {**_DEFAULTS, **res.data}
    except Exception as exc:
        log.warning("get_referral_settings failed: %s", exc)
    return dict(_DEFAULTS)


def update_referral_settings(patch: dict) -> dict | None:
    allowed = {
        "referee_discount_percent",
        "referee_discount_amount",
        "referrer_bonus_inr",
        "voucher_discount_percent",
        "voucher_discount_amount",
    }
    row = {k: v for k, v in patch.items() if k in allowed and v is not None}
    if not row:
        return get_referral_settings()
    row["updated_at"] = datetime.utcnow().isoformat() + "Z"
    if not supabase_enabled():
        return {**get_referral_settings(), **row}
    try:
        get_supabase().table("paper_flow_referral_settings").update(row).eq("id", 1).execute()
        return get_referral_settings()
    except Exception as exc:
        log.warning("update_referral_settings failed: %s", exc)
        return None
