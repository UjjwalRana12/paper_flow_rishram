"""Razorpay Standard Checkout — order creation and signature verification."""

from __future__ import annotations

import hashlib
import hmac
import logging
import uuid
from typing import Any

import razorpay
from razorpay.errors import BadRequestError, ServerError

from core.config import settings
from storage.supabase_client import get_supabase, supabase_enabled
from services.wallet_store import topup_user

log = logging.getLogger(__name__)

MIN_AMOUNT_PAISE = 100


def razorpay_configured() -> bool:
    return bool(settings.razorpay_key_id and settings.razorpay_key_secret)


def _client() -> razorpay.Client:
    if not razorpay_configured():
        raise RuntimeError("Razorpay is not configured")
    return razorpay.Client(auth=(settings.razorpay_key_id, settings.razorpay_key_secret))


def inr_to_paise(amount_inr: float) -> int:
    return int(round(amount_inr * 100))


def create_wallet_order(user_id: str, amount_inr: float) -> dict[str, Any]:
    """Create a Razorpay order for wallet top-up. Amount in INR (min ₹1)."""
    if not razorpay_configured():
        raise RuntimeError("Razorpay is not configured")

    amount_paise = inr_to_paise(amount_inr)
    if amount_paise < MIN_AMOUNT_PAISE:
        raise ValueError(f"Minimum top-up is ₹{MIN_AMOUNT_PAISE / 100:.0f}")

    receipt = f"wallet_{user_id}_{uuid.uuid4().hex[:12]}"
    try:
        order = _client().order.create(
            {
                "amount": amount_paise,
                "currency": "INR",
                "receipt": receipt[:40],
                "notes": {"user_id": user_id, "purpose": "wallet_topup"},
            }
        )
    except BadRequestError as exc:
        log.warning("Razorpay create order bad request: %s", exc)
        raise
    except ServerError as exc:
        log.error("Razorpay server error: %s", exc)
        raise

    return {
        "order_id": order["id"],
        "amount": order["amount"],
        "currency": order.get("currency", "INR"),
        "amount_inr": amount_paise / 100,
    }


def verify_signature(order_id: str, payment_id: str, signature: str) -> bool:
    payload = f"{order_id}|{payment_id}"
    expected = hmac.new(
        settings.razorpay_key_secret.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature)


def payment_already_credited(payment_id: str) -> bool:
    if not supabase_enabled():
        return False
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
        log.warning("payment_already_credited check failed: %s", exc)
        return False


def fetch_order(order_id: str) -> dict[str, Any] | None:
    try:
        return _client().order.fetch(order_id)
    except Exception as exc:
        log.warning("fetch_order failed: %s", exc)
        return None


def credit_wallet_from_payment(
    user_id: str,
    order_id: str,
    payment_id: str,
    signature: str,
) -> dict[str, Any]:
    """Verify payment and credit wallet. Raises ValueError on invalid input."""
    if not order_id or not payment_id or not signature:
        raise ValueError("Missing payment fields")

    if not verify_signature(order_id, payment_id, signature):
        raise ValueError("Invalid payment signature")

    if payment_already_credited(payment_id):
        from services.wallet_store import get_balance

        return {
            "success": True,
            "already_credited": True,
            "wallet_balance": get_balance(user_id),
        }

    order = fetch_order(order_id)
    if not order:
        raise ValueError("Could not fetch order")

    notes = order.get("notes") or {}
    if str(notes.get("user_id", "")) != user_id:
        raise ValueError("Order does not belong to this user")

    amount_paise = int(order.get("amount") or 0)
    if amount_paise < MIN_AMOUNT_PAISE:
        raise ValueError("Invalid order amount")

    amount_inr = amount_paise / 100
    note = f"Razorpay {payment_id} order {order_id} razorpay:{payment_id}"
    balance = topup_user(user_id, amount_inr, note)
    if balance is None:
        raise RuntimeError("Wallet top-up failed")

    return {
        "success": True,
        "already_credited": False,
        "wallet_balance": balance,
        "amount_inr": amount_inr,
    }
