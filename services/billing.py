"""Per-paper pricing with referral discounts and referrer rewards."""

from __future__ import annotations

from services.pricing_settings_store import get_list_price_inr, get_sale_price_inr
from services.referral_settings_store import get_referral_settings
from services.referrals_store import finalize_referral_usage, normalize_code, resolve_referral
from services.wallet_store import charge_paper, get_balance, refund_paper


def paper_cost_inr() -> float:
    """Current sale price — always read from admin pricing settings."""
    return get_sale_price_inr()


def effective_cost(referral_code: str | None, user_id: str | None = None) -> tuple[float, dict | None]:
    base = paper_cost_inr()
    ref = resolve_referral(referral_code, user_id) if referral_code else None
    return _price_from_ref(base, ref), ref


def _price_from_ref(base: float, ref: dict | None) -> float:
    if not ref:
        return base
    pct = int(ref.get("discount_percent") or 0)
    fixed = float(ref.get("discount_amount") or 0)
    price = base
    if pct:
        price = base * (1 - pct / 100)
    if fixed:
        price = max(0, price - fixed)
    return round(max(1.0, price), 2)


def pricing_info(referral_code: str | None = None, user_id: str | None = None) -> dict:
    base = paper_cost_inr()
    list_price = get_list_price_inr()
    price, ref = effective_cost(referral_code, user_id)
    cfg = get_referral_settings()
    promo_save = round(max(0, list_price - base), 2)
    ref_save = round(base - price, 2) if ref else 0
    saved = round(list_price - price, 2) if ref else promo_save
    return {
        "list_price_inr": list_price,
        "paper_cost_inr": base,
        "sale_price_inr": base,
        "effective_cost_inr": price,
        "currency": "INR",
        "promo_save_inr": promo_save,
        "referral_applied": ref.get("code") if ref else None,
        "referral_type": ref.get("type") if ref else None,
        "discount_percent": ref.get("discount_percent") if ref else 0,
        "discount_amount": ref.get("discount_amount") if ref else 0,
        "you_save_inr": saved,
        "referral_save_inr": ref_save,
        "referrer_bonus_inr": float(cfg.get("referrer_bonus_inr") or 0) if ref and ref.get("owner_user_id") else 0,
    }


def check_can_run(
    profile: dict,
    referral_code: str | None = None,
    *,
    email: str | None = None,
) -> str | None:
    # Admins never pay — match the charge step's email-aware test so an
    # ADMIN_EMAILS user (is_admin column still false) isn't blocked here.
    from services.admin_store import is_admin_user

    if is_admin_user(profile, email):
        return None

    uid = profile.get("id")
    price, ref = effective_cost(referral_code, uid)
    if referral_code and normalize_code(referral_code) and not ref:
        return "Invalid code, already used, or you cannot use your own share code."

    balance = float(profile.get("wallet_balance") or get_balance(uid))
    if balance < price:
        short = price - balance
        return (
            f"Insufficient balance. This paper costs ₹{price:,.0f} "
            f"(you have ₹{balance:,.0f}). Add ₹{short:,.0f} to continue."
        )
    return None


def charge_for_paper(user_id: str, job_id: str, referral_code: str | None) -> tuple[float, bool]:
    price, ref = effective_cost(referral_code, user_id)
    ok = charge_paper(user_id, job_id, price, referral_code=ref.get("code") if ref else None)
    return price, ok


def finalize_referral(
    referral_code: str | None,
    user_id: str,
    *,
    job_id: str | None = None,
    paper_topic: str | None = None,
    cost_charged: float | None = None,
) -> None:
    if not referral_code or not user_id:
        return
    base = paper_cost_inr()
    charged = float(cost_charged) if cost_charged is not None else base
    discount = max(0, round(base - charged, 2))
    finalize_referral_usage(
        referral_code,
        user_id,
        job_id=job_id,
        paper_topic=paper_topic,
        referee_discount_inr=discount,
    )


def refund_for_paper(user_id: str, job_id: str, amount: float) -> bool:
    if amount <= 0:
        return True
    return refund_paper(user_id, job_id, amount)
