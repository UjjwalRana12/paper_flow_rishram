"""Referral codes: admin vouchers + personal share codes with referrer rewards."""

from __future__ import annotations

import logging
import re
import secrets
from datetime import datetime

from core.config import settings
from services.pricing_settings_store import get_sale_price_inr
from services.referral_settings_store import get_referral_settings
from storage.supabase_client import db_client, get_supabase, has_service_role, supabase_enabled
from services.wallet_store import adjust_balance

log = logging.getLogger(__name__)

_CODE_RE = re.compile(r"^[A-Za-z0-9]{5}(?:-[A-Za-z0-9]{5}){7}$")
_ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def normalize_code(code: str | None) -> str | None:
    if not code:
        return None
    c = code.strip()
    return c if _CODE_RE.match(c) else None


def _random_code(groups: int = 8, group_size: int = 5) -> str:
    parts = [
        "".join(secrets.choice(_ALPHABET) for _ in range(group_size))
        for _ in range(groups)
    ]
    return "-".join(parts)


def _is_voucher_usable(ref: dict) -> bool:
    if not ref.get("active"):
        return False
    max_uses = ref.get("max_uses")
    uses = int(ref.get("uses_count") or 0)
    if max_uses is not None and uses >= int(max_uses):
        return False
    return True


def _get_voucher(code: str) -> dict | None:
    if not supabase_enabled():
        return None
    try:
        res = (
            get_supabase()
            .table("paper_flow_referral_codes")
            .select("*")
            .eq("code", code)
            .maybe_single()
            .execute()
        )
        if res.data and _is_voucher_usable(res.data):
            return res.data
    except Exception as exc:
        log.warning("_get_voucher failed: %s", exc)
    return None


def _get_personal_owner(code: str) -> dict | None:
    if not supabase_enabled():
        return None
    try:
        res = (
            get_supabase()
            .table("paper_flow_profiles")
            .select("id, email, full_name, personal_referral_code")
            .eq("personal_referral_code", code)
            .maybe_single()
            .execute()
        )
        return res.data
    except Exception as exc:
        log.warning("_get_personal_owner failed: %s", exc)
        return None


def resolve_referral(code: str | None, applying_user_id: str | None = None) -> dict | None:
    """
    Lookup voucher or personal share code.
    Returns unified dict with type, discounts, owner_user_id.
    """
    norm = normalize_code(code)
    if not norm:
        return None

    cfg = get_referral_settings()

    voucher = _get_voucher(norm)
    if voucher:
        owner = voucher.get("owner_user_id")
        if applying_user_id and owner and str(owner) == str(applying_user_id):
            return None
        pct = int(voucher.get("discount_percent") or 0)
        fixed = float(voucher.get("discount_amount") or 0)
        if pct == 0 and fixed == 0:
            pct = int(cfg.get("voucher_discount_percent") or 0)
            fixed = float(cfg.get("voucher_discount_amount") or 0)
        return {
            "code": norm,
            "type": "voucher",
            "discount_percent": pct,
            "discount_amount": fixed,
            "owner_user_id": str(owner) if owner else None,
            "max_uses": voucher.get("max_uses"),
            "uses_count": int(voucher.get("uses_count") or 0),
            "active": True,
        }

    owner_profile = _get_personal_owner(norm)
    if owner_profile:
        owner_id = str(owner_profile["id"])
        if applying_user_id and owner_id == str(applying_user_id):
            return None
        return {
            "code": norm,
            "type": "personal",
            "discount_percent": int(cfg.get("referee_discount_percent") or 0),
            "discount_amount": float(cfg.get("referee_discount_amount") or 0),
            "owner_user_id": owner_id,
            "owner_email": owner_profile.get("email"),
            "owner_name": owner_profile.get("full_name"),
            "max_uses": None,
            "uses_count": 0,
            "active": True,
        }

    if not supabase_enabled() and _CODE_RE.match(norm):
        return {
            "code": norm,
            "type": "voucher",
            "discount_percent": int(cfg.get("voucher_discount_percent") or 20),
            "discount_amount": 0,
            "owner_user_id": None,
            "max_uses": 1,
            "uses_count": 0,
            "active": True,
        }
    return None


def get_referral(code: str, applying_user_id: str | None = None) -> dict | None:
    return resolve_referral(code, applying_user_id)


def ensure_personal_referral_code(user_id: str, *, user_jwt: str | None = None) -> str | None:
    """Assign a long share code if user doesn't have one."""
    if not supabase_enabled():
        return _random_code()
    try:
        client = db_client(user_jwt)
        res = (
            client.table("paper_flow_profiles")
            .select("personal_referral_code")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )
        data = getattr(res, "data", None) if res is not None else None
        existing = (data or {}).get("personal_referral_code")
        if existing and normalize_code(existing):
            return existing
        for _ in range(12):
            candidate = _random_code()
            if has_service_role() and (_get_personal_owner(candidate) or _get_voucher(candidate)):
                continue
            client.table("paper_flow_profiles").update({
                "personal_referral_code": candidate,
                "updated_at": datetime.utcnow().isoformat() + "Z",
            }).eq("id", user_id).execute()
            return candidate
    except Exception as exc:
        log.warning("ensure_personal_referral_code failed: %s", exc)
    return None


def create_referral_code(
    code: str,
    *,
    discount_percent: int = 0,
    discount_amount: float = 0,
    max_uses: int = 1,
    note: str | None = None,
    owner_user_id: str | None = None,
) -> dict | None:
    norm = normalize_code(code)
    if not norm:
        return None
    cfg = get_referral_settings()
    if discount_percent == 0 and discount_amount == 0:
        discount_percent = int(cfg.get("voucher_discount_percent") or 0)
        discount_amount = float(cfg.get("voucher_discount_amount") or 0)
    if not supabase_enabled():
        return {"code": norm, "discount_percent": discount_percent, "discount_amount": discount_amount}
    row = {
        "code": norm,
        "discount_percent": max(0, min(100, discount_percent)),
        "discount_amount": max(0, float(discount_amount)),
        "max_uses": max_uses,
        "note": note,
        "owner_user_id": owner_user_id,
        "active": True,
        "uses_count": 0,
    }
    try:
        get_supabase().table("paper_flow_referral_codes").insert(row).execute()
        return _get_voucher(norm)
    except Exception as exc:
        log.warning("create_referral_code failed: %s", exc)
        return None


def generate_referral_code(*, discount_percent: int = 0, discount_amount: float = 0, note: str | None = None) -> dict | None:
    for _ in range(12):
        candidate = _random_code()
        if resolve_referral(candidate):
            continue
        row = create_referral_code(
            candidate,
            discount_percent=discount_percent,
            discount_amount=discount_amount,
            max_uses=1,
            note=note,
        )
        if row:
            return row
    return None


def list_referral_codes() -> list[dict]:
    if not supabase_enabled():
        return []
    try:
        res = (
            get_supabase()
            .table("paper_flow_referral_codes")
            .select("*")
            .order("created_at", desc=True)
            .limit(200)
            .execute()
        )
        return res.data or []
    except Exception as exc:
        log.warning("list_referral_codes failed: %s", exc)
        return []


def list_referral_events(*, limit: int = 200) -> list[dict]:
    if not supabase_enabled():
        return []
    try:
        res = (
            get_supabase()
            .table("paper_flow_referral_events")
            .select("*")
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )
        return res.data or []
    except Exception as exc:
        log.warning("list_referral_events failed: %s", exc)
        return []


def _consume_voucher(code: str, user_id: str) -> None:
    if not supabase_enabled():
        return
    ref = _get_voucher(code)
    if not ref:
        return
    uses = int(ref.get("uses_count") or 0) + 1
    max_uses = int(ref.get("max_uses") or 1)
    patch = {
        "uses_count": uses,
        "used_by_user_id": user_id,
        "used_at": datetime.utcnow().isoformat() + "Z",
    }
    if uses >= max_uses:
        patch["active"] = False
    get_supabase().table("paper_flow_referral_codes").update(patch).eq("code", code).execute()


def _credit_referrer(referrer_id: str, bonus: float) -> None:
    if bonus <= 0:
        return
    adjust_balance(
        referrer_id, bonus, "referral_bonus",
        note="Friend completed a paper using your share code",
    )
    if not supabase_enabled():
        return
    try:
        res = (
            get_supabase()
            .table("paper_flow_profiles")
            .select("referrals_count, referral_earnings")
            .eq("id", referrer_id)
            .maybe_single()
            .execute()
        )
        prof = res.data or {}
        get_supabase().table("paper_flow_profiles").update({
            "referrals_count": int(prof.get("referrals_count") or 0) + 1,
            "referral_earnings": float(prof.get("referral_earnings") or 0) + bonus,
            "updated_at": datetime.utcnow().isoformat() + "Z",
        }).eq("id", referrer_id).execute()
    except Exception as exc:
        log.warning("_credit_referrer stats failed: %s", exc)


def finalize_referral_usage(
    code: str | None,
    referee_user_id: str,
    *,
    job_id: str | None = None,
    paper_topic: str | None = None,
    referee_discount_inr: float = 0,
) -> None:
    """After successful paper: burn voucher, pay referrer, log event."""
    ref = resolve_referral(code, referee_user_id)
    if not ref:
        return

    cfg = get_referral_settings()
    referrer_id = ref.get("owner_user_id")
    bonus = float(cfg.get("referrer_bonus_inr") or 0)

    referee_profile = None
    if supabase_enabled():
        try:
            res = (
                get_supabase()
                .table("paper_flow_profiles")
                .select("email, full_name")
                .eq("id", referee_user_id)
                .maybe_single()
                .execute()
            )
            referee_profile = res.data
        except Exception:
            pass

    referrer_email = ref.get("owner_email")
    referrer_name = ref.get("owner_name")
    if referrer_id and supabase_enabled() and not referrer_email:
        try:
            res = (
                get_supabase()
                .table("paper_flow_profiles")
                .select("email, full_name")
                .eq("id", referrer_id)
                .maybe_single()
                .execute()
            )
            if res.data:
                referrer_email = res.data.get("email")
                referrer_name = res.data.get("full_name")
        except Exception:
            pass

    if ref["type"] == "voucher":
        _consume_voucher(ref["code"], referee_user_id)

    if referrer_id and str(referrer_id) != str(referee_user_id):
        _credit_referrer(str(referrer_id), bonus)

    if supabase_enabled():
        try:
            get_supabase().table("paper_flow_referral_events").insert({
                "code": ref["code"],
                "code_type": ref["type"],
                "referrer_user_id": referrer_id,
                "referrer_email": referrer_email,
                "referrer_name": referrer_name,
                "referee_user_id": referee_user_id,
                "referee_email": (referee_profile or {}).get("email"),
                "referee_name": (referee_profile or {}).get("full_name"),
                "job_id": job_id,
                "paper_topic": paper_topic,
                "referee_discount_inr": referee_discount_inr,
                "referrer_bonus_inr": bonus if referrer_id else 0,
            }).execute()
        except Exception as exc:
            log.warning("finalize_referral_usage event failed: %s", exc)


def get_user_referral_info(user_id: str) -> dict:
    cfg = get_referral_settings()
    code = ensure_personal_referral_code(user_id)
    profile = None
    if supabase_enabled():
        try:
            res = (
                get_supabase()
                .table("paper_flow_profiles")
                .select("personal_referral_code, referrals_count, referral_earnings, full_name")
                .eq("id", user_id)
                .maybe_single()
                .execute()
            )
            profile = res.data
            if profile and profile.get("personal_referral_code"):
                code = profile["personal_referral_code"]
        except Exception:
            pass
    paper_cost = get_sale_price_inr()
    referee_pct = int(cfg.get("referee_discount_percent") or 0)
    referee_fixed = float(cfg.get("referee_discount_amount") or 0)
    friend_pays = paper_cost
    if referee_pct:
        friend_pays = paper_cost * (1 - referee_pct / 100)
    if referee_fixed:
        friend_pays = max(0, friend_pays - referee_fixed)
    return {
        "share_code": code,
        "referrals_count": int((profile or {}).get("referrals_count") or 0),
        "referral_earnings": float((profile or {}).get("referral_earnings") or 0),
        "program": {
            "referee_discount_percent": referee_pct,
            "referee_discount_amount": referee_fixed,
            "referrer_bonus_inr": float(cfg.get("referrer_bonus_inr") or 0),
            "friend_pays_inr": round(friend_pays, 2),
            "paper_cost_inr": paper_cost,
        },
    }
