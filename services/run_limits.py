"""In-process run concurrency and topic-claim guards (single-server deployment)."""

from __future__ import annotations

import threading

from core.config import settings
from core.topics import normalize_topic

_guard = threading.Lock()
_local_topic_jobs: dict[tuple[str, str], str] = {}


def _topic_key(user_id: str, topic: str) -> tuple[str, str]:
    return user_id, normalize_topic(topic)


def claim_local_topic(user_id: str, topic: str, job_id: str) -> bool:
    """Return False if this user already has an active claim for the topic."""
    if not user_id or user_id == "local-dev":
        return True
    needle = normalize_topic(topic)
    if not needle:
        return True
    key = _topic_key(user_id, topic)
    with _guard:
        existing = _local_topic_jobs.get(key)
        if existing and existing != job_id:
            return False
        _local_topic_jobs[key] = job_id
        return True


def release_local_topic(user_id: str, topic: str, job_id: str) -> None:
    if not user_id or user_id == "local-dev":
        return
    key = _topic_key(user_id, topic)
    with _guard:
        if _local_topic_jobs.get(key) == job_id:
            _local_topic_jobs.pop(key, None)


def count_active_runs(jobs: dict) -> int:
    return sum(
        1 for job in jobs.values()
        if getattr(job, "status", None) in ("queued", "running")
    )


def active_run_limit_reached(jobs: dict) -> bool:
    limit = settings.max_concurrent_runs
    if limit <= 0:
        return False
    return count_active_runs(jobs) >= limit


def user_has_active_run(jobs: dict, user_id: str) -> bool:
    """True if this user already has a queued or running paper job."""
    if not user_id or user_id == "local-dev":
        return False
    return any(
        getattr(job, "status", None) in ("queued", "running")
        and getattr(job, "user_id", None) == user_id
        for job in jobs.values()
    )


def user_has_active_run_db(user_id: str) -> bool:
    if not user_id or user_id == "local-dev":
        return False
    try:
        from storage.supabase_client import supabase_enabled
        from storage.supabase_store import list_user_jobs

        if not supabase_enabled():
            return False
        for row in list_user_jobs(user_id, limit=12):
            if row.get("status") in ("queued", "running"):
                return True
    except Exception:
        return False
    return False
