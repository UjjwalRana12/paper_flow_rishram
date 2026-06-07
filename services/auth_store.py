"""Direct email/password auth — no confirmation email or magic link."""

from __future__ import annotations

import logging

import httpx
from fastapi import HTTPException

from core.config import settings
from storage.supabase_client import get_supabase, has_service_role

log = logging.getLogger(__name__)


def _require_service_role() -> None:
    if not has_service_role():
        raise HTTPException(
            503,
            "Direct sign-in requires SUPABASE_SERVICE_ROLE_KEY "
            "(the service_role secret, not the publishable key).",
        )


def _grant_error(resp: httpx.Response) -> str:
    try:
        data = resp.json()
        return (
            data.get("error_description")
            or data.get("msg")
            or data.get("message")
            or data.get("error")
            or "Authentication failed"
        )
    except Exception:
        return resp.text or "Authentication failed"


def _password_grant(email: str, password: str) -> httpx.Response:
    if not settings.supabase_url or not settings.supabase_anon_key:
        raise HTTPException(503, "Supabase auth not configured")
    url = f"{settings.supabase_url.rstrip('/')}/auth/v1/token?grant_type=password"
    return httpx.post(
        url,
        headers={
            "apikey": settings.supabase_anon_key,
            "Content-Type": "application/json",
        },
        json={"email": email.strip(), "password": password},
        timeout=30.0,
    )


def _find_user_id_by_email(email: str) -> str | None:
    sb = get_supabase()
    target = email.strip().lower()
    page = 1
    while page <= 20:
        batch = sb.auth.admin.list_users(page=page, per_page=200)
        if not batch:
            break
        for user in batch:
            if (user.email or "").lower() == target:
                return user.id
        if len(batch) < 200:
            break
        page += 1
    return None


def ensure_email_confirmed(email: str) -> bool:
    """Mark an existing account as confirmed (no email sent)."""
    _require_service_role()
    uid = _find_user_id_by_email(email)
    if not uid:
        return False
    get_supabase().auth.admin.update_user_by_id(uid, {"email_confirm": True})
    return True


def signup_direct(email: str, password: str) -> dict:
    """Create a confirmed user and return a Supabase session."""
    _require_service_role()
    sb = get_supabase()
    email = email.strip()

    try:
        sb.auth.admin.create_user(
            {
                "email": email,
                "password": password,
                "email_confirm": True,
            }
        )
    except Exception as exc:
        msg = str(exc).lower()
        if any(x in msg for x in ("already", "exists", "registered", "duplicate")):
            ensure_email_confirmed(email)
        else:
            log.warning("signup_direct create_user failed: %s", exc)
            raise HTTPException(400, str(exc)) from exc

    return signin_direct(email, password)


def signin_direct(email: str, password: str) -> dict:
    """Password sign-in; auto-confirms existing unverified accounts."""
    _require_service_role()
    email = email.strip()

    resp = _password_grant(email, password)
    if resp.status_code == 200:
        return resp.json()

    err = _grant_error(resp).lower()
    if "confirm" in err or "verified" in err:
        if ensure_email_confirmed(email):
            retry = _password_grant(email, password)
            if retry.status_code == 200:
                return retry.json()

    raise HTTPException(401, _grant_error(resp))
