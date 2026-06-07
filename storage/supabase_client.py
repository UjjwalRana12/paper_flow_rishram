"""Supabase client for Paper Flow Studio (standalone — not allo_backend)."""

from __future__ import annotations

from functools import lru_cache

from core.config import settings

_client = None


def is_publishable_key(key: str | None) -> bool:
    if not key:
        return False
    return key.startswith("sb_publishable_") or key.startswith("sb_anon_")


def has_service_role() -> bool:
    """True when a real service-role secret is configured (not the publishable key)."""
    key = settings.supabase_service_key
    if not key or is_publishable_key(key):
        return False
    if settings.supabase_anon_key and key == settings.supabase_anon_key:
        return False
    return True


def supabase_enabled() -> bool:
    return bool(settings.supabase_url and (has_service_role() or settings.supabase_anon_key))


@lru_cache(maxsize=1)
def get_supabase():
    """Server-side client — requires service role key (bypasses RLS)."""
    if not settings.supabase_url:
        raise RuntimeError("Set SUPABASE_URL in z_Research_paper/.env")
    if not has_service_role():
        raise RuntimeError(
            "Set SUPABASE_SERVICE_ROLE_KEY to the service_role secret "
            "(Supabase → Project Settings → API). "
            "The publishable/anon key cannot be used for server writes."
        )
    from supabase import create_client

    return create_client(settings.supabase_url, settings.supabase_service_key)


@lru_cache(maxsize=128)
def get_user_supabase(access_token: str):
    """Per-user client — respects RLS using the signed-in user's JWT."""
    if not settings.supabase_url or not settings.supabase_anon_key:
        raise RuntimeError("Set SUPABASE_URL and SUPABASE_ANON_KEY in z_Research_paper/.env")
    from supabase import create_client
    from supabase.lib.client_options import ClientOptions

    return create_client(
        settings.supabase_url,
        settings.supabase_anon_key,
        options=ClientOptions(headers={"Authorization": f"Bearer {access_token}"}),
    )


def db_client(access_token: str | None = None):
    """Prefer service role; fall back to user JWT for RLS-scoped operations."""
    if has_service_role():
        return get_supabase()
    if access_token:
        return get_user_supabase(access_token)
    raise RuntimeError("Database access requires service role key or signed-in user token")
