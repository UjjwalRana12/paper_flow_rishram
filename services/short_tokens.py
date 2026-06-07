"""Short-lived scoped tokens for SSE, previews, and downloads (not full JWTs in URLs)."""

from __future__ import annotations

import secrets
import threading
import time
from dataclasses import dataclass

from core.config import settings

_lock = threading.Lock()
_store: dict[str, "ShortTokenRecord"] = {}


@dataclass(frozen=True)
class ShortTokenRecord:
    user_id: str
    scope: str
    resource_id: str
    extra: str | None
    expires_at: float


def _ttl_for_scope(scope: str) -> int:
    if scope == "job_events":
        return settings.short_token_events_ttl_seconds
    return settings.short_token_download_ttl_seconds


def _purge() -> None:
    now = time.time()
    expired = [k for k, v in _store.items() if v.expires_at <= now]
    for k in expired:
        _store.pop(k, None)


def issue_short_token(
    user_id: str,
    scope: str,
    resource_id: str,
    *,
    extra: str | None = None,
) -> tuple[str, int]:
    """Return (token, expires_in_seconds)."""
    ttl = _ttl_for_scope(scope)
    token = secrets.token_urlsafe(32)
    record = ShortTokenRecord(
        user_id=user_id,
        scope=scope,
        resource_id=resource_id,
        extra=extra,
        expires_at=time.time() + ttl,
    )
    with _lock:
        _purge()
        _store[token] = record
    return token, ttl


def redeem_short_token(
    token: str | None,
    scope: str,
    resource_id: str,
    *,
    extra: str | None = None,
) -> str | None:
    """Return user_id if token is valid for this resource, else None."""
    if not token:
        return None
    with _lock:
        _purge()
        record = _store.get(token)
        if not record:
            return None
        if record.expires_at <= time.time():
            _store.pop(token, None)
            return None
        if record.scope != scope or record.resource_id != resource_id:
            return None
        if (record.extra or None) != (extra or None):
            return None
        # One-time for downloads; reusable for SSE/previews until expiry
        if scope not in ("job_events", "job_preview", "paper_preview"):
            _store.pop(token, None)
        return record.user_id
