"""Admin-controlled list/sale paper pricing and Razorpay default top-up."""

from __future__ import annotations

import logging
import os
from datetime import datetime

from core.config import settings
from storage.supabase_client import get_supabase, supabase_enabled

log = logging.getLogger(__name__)

MIN_SALE_INR = 1.0
MIN_TOPUP_INR = 1.0


def _env_defaults() -> dict:
    sale = float(os.getenv("PAPER_COST_INR", "1500"))
    list_price = float(os.getenv("LIST_PRICE_INR", "2000"))
    if list_price < sale:
        list_price = sale
    return {
        "list_price_inr": list_price,
        "sale_price_inr": max(MIN_SALE_INR, sale),
        "razorpay_default_topup_inr": max(
            MIN_TOPUP_INR,
            float(os.getenv("RAZORPAY_DEFAULT_TOPUP_INR", str(settings.razorpay_default_topup_inr))),
        ),
    }


_DEFAULTS = _env_defaults()


def get_pricing_settings() -> dict:
    if not supabase_enabled():
        return dict(_DEFAULTS)
    try:
        res = (
            get_supabase()
            .table("paper_flow_pricing_settings")
            .select("*")
            .eq("id", 1)
            .maybe_single()
            .execute()
        )
        if res.data:
            row = {**_DEFAULTS, **res.data}
            sale = max(MIN_SALE_INR, float(row.get("sale_price_inr") or _DEFAULTS["sale_price_inr"]))
            list_price = float(row.get("list_price_inr") or _DEFAULTS["list_price_inr"])
            if list_price < sale:
                list_price = sale
            return {
                "list_price_inr": list_price,
                "sale_price_inr": sale,
                "razorpay_default_topup_inr": max(
                    MIN_TOPUP_INR,
                    float(row.get("razorpay_default_topup_inr") or _DEFAULTS["razorpay_default_topup_inr"]),
                ),
            }
    except Exception as exc:
        log.warning("get_pricing_settings failed: %s", exc)
    return dict(_DEFAULTS)


def get_sale_price_inr() -> float:
    return float(get_pricing_settings()["sale_price_inr"])


def get_list_price_inr() -> float:
    cfg = get_pricing_settings()
    return float(cfg["list_price_inr"])


def get_razorpay_default_topup_inr() -> float:
    return float(get_pricing_settings()["razorpay_default_topup_inr"])


def update_pricing_settings(patch: dict) -> dict | None:
    allowed = {"list_price_inr", "sale_price_inr", "razorpay_default_topup_inr"}
    row: dict = {}
    for key in allowed:
        if key not in patch or patch[key] is None:
            continue
        val = float(patch[key])
        if key == "sale_price_inr" and val < MIN_SALE_INR:
            raise ValueError(f"Sale price must be at least ₹{MIN_SALE_INR:.0f}")
        if key == "razorpay_default_topup_inr" and val < MIN_TOPUP_INR:
            raise ValueError(f"Razorpay default top-up must be at least ₹{MIN_TOPUP_INR:.0f}")
        if key == "list_price_inr" and val < MIN_SALE_INR:
            raise ValueError(f"List price must be at least ₹{MIN_SALE_INR:.0f}")
        row[key] = val

    if not row:
        return get_pricing_settings()

    current = get_pricing_settings()
    merged = {**current, **row}
    if float(merged["list_price_inr"]) < float(merged["sale_price_inr"]):
        merged["list_price_inr"] = float(merged["sale_price_inr"])

    merged["updated_at"] = datetime.utcnow().isoformat() + "Z"
    save_row = {
        k: merged[k]
        for k in ("list_price_inr", "sale_price_inr", "razorpay_default_topup_inr", "updated_at")
    }

    if not supabase_enabled():
        return merged

    try:
        get_supabase().table("paper_flow_pricing_settings").update(save_row).eq("id", 1).execute()
        return get_pricing_settings()
    except Exception as exc:
        log.warning("update_pricing_settings failed: %s", exc)
        return None
