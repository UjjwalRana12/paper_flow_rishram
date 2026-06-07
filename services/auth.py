"""Supabase JWT authentication for Paper Flow API."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from core.config import settings
from services.short_tokens import redeem_short_token

_bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthUser:
    id: str
    email: str | None
    access_token: str | None = None


@lru_cache(maxsize=1)
def _auth_client():
    if not settings.supabase_url or not settings.supabase_anon_key:
        raise RuntimeError("Supabase auth not configured (need SUPABASE_ANON_KEY)")
    from supabase import create_client

    return create_client(settings.supabase_url, settings.supabase_anon_key)


def verify_access_token(token: str) -> AuthUser | None:
    if not token or not settings.supabase_url or not settings.supabase_anon_key:
        return None
    try:
        res = _auth_client().auth.get_user(token)
        user = res.user
        if not user or not user.id:
            return None
        return AuthUser(id=str(user.id), email=user.email)
    except Exception:
        return None


def _user_from_bearer(creds: HTTPAuthorizationCredentials | None) -> AuthUser | None:
    if creds and creds.scheme.lower() == "bearer" and creds.credentials:
        return verify_access_token(creds.credentials)
    return None


def require_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> AuthUser:
    """API routes — Bearer JWT only (never accept session token in query string)."""
    if not settings.auth_required:
        return AuthUser(id="local-dev", email=None)

    user = _user_from_bearer(creds)
    if not user:
        raise HTTPException(401, "Sign in required.")
    token = creds.credentials if creds and creds.scheme.lower() == "bearer" else None
    return AuthUser(id=user.id, email=user.email, access_token=token)


def resolve_scoped_user(
    creds: HTTPAuthorizationCredentials | None,
    st: str | None,
    *,
    scope: str,
    resource_id: str,
    extra: str | None = None,
) -> AuthUser:
    """SSE / iframe / download — Bearer header OR short-lived ?st= token."""
    if not settings.auth_required:
        return AuthUser(id="local-dev", email=None)

    user = _user_from_bearer(creds)
    if user:
        token = creds.credentials if creds and creds.scheme.lower() == "bearer" else None
        return AuthUser(id=user.id, email=user.email, access_token=token)

    uid = redeem_short_token(st, scope, resource_id, extra=extra)
    if uid:
        return AuthUser(id=uid, email=None)

    raise HTTPException(401, "Sign in required or link expired.")


def require_admin(user: AuthUser = Depends(require_user)) -> AuthUser:
    from services.admin_store import is_admin_user
    from services.profiles_store import get_profile

    profile = (
        get_profile(user.id, user_jwt=user.access_token)
        if user.id != "local-dev"
        else None
    )
    if not is_admin_user(profile, user.email):
        raise HTTPException(403, "Admin access required.")
    return user
