"""Per-section re-edit rate limits (stored in paper state meta)."""

from __future__ import annotations

import math
import threading
import time
from typing import Any

from core.config import settings

_lock_guard = threading.Lock()
_section_locks: dict[str, threading.Lock] = {}


def section_lock(job_id: str, node_id: str) -> threading.Lock:
    key = f"{job_id}:{node_id}"
    with _lock_guard:
        if key not in _section_locks:
            _section_locks[key] = threading.Lock()
        return _section_locks[key]


def _node_usage(usage: dict[str, Any], node_id: str) -> dict[str, Any]:
    raw = usage.get(node_id) or {}
    timestamps = [float(t) for t in (raw.get("timestamps") or []) if t]
    return {"timestamps": timestamps}


def _prune(timestamps: list[float], now: float, window: float) -> list[float]:
    cutoff = now - window
    return sorted(t for t in timestamps if t >= cutoff)


def check_reedit_allowed(
    usage: dict[str, Any],
    node_id: str,
    *,
    now: float | None = None,
) -> tuple[bool, str, int, dict[str, Any]]:
    """Return (allowed, message, retry_after_seconds, limit_info)."""
    now = now or time.time()
    cooldown = settings.reedit_cooldown_seconds
    window = settings.reedit_window_seconds
    max_per = settings.reedit_max_per_section

    entry = _node_usage(usage, node_id)
    timestamps = _prune(entry["timestamps"], now, window)

    if timestamps:
        last = timestamps[-1]
        wait = int(math.ceil(cooldown - (now - last)))
        if wait > 0:
            return (
                False,
                f"Please wait {wait}s before re-editing this section again.",
                wait,
                _limit_info(timestamps, max_per, wait),
            )

    if len(timestamps) >= max_per:
        oldest = timestamps[0]
        wait = int(math.ceil(window - (now - oldest)))
        wait = max(wait, 1)
        return (
            False,
            f"Re-edit limit reached for this section ({max_per} per "
            f"{window // 3600}h). Try again in {wait}s.",
            wait,
            _limit_info(timestamps, max_per, wait),
        )

    remaining = max(0, max_per - len(timestamps))
    return True, "", 0, _limit_info(timestamps, max_per, 0, remaining=remaining)


def record_reedit(usage: dict[str, Any], node_id: str, *, now: float | None = None) -> dict[str, Any]:
    """Append a re-edit timestamp for this section."""
    now = now or time.time()
    out = dict(usage)
    entry = _node_usage(out, node_id)
    timestamps = _prune(entry["timestamps"], now, settings.reedit_window_seconds)
    timestamps.append(now)
    out[node_id] = {"timestamps": timestamps, "last_at": now}
    return out


def unrecord_reedit(usage: dict[str, Any], node_id: str) -> dict[str, Any]:
    """Remove the most recent re-edit timestamp (e.g. after a failed run)."""
    out = dict(usage)
    entry = _node_usage(out, node_id)
    timestamps = list(entry["timestamps"])
    if timestamps:
        timestamps.pop()
    if timestamps:
        out[node_id] = {"timestamps": timestamps, "last_at": timestamps[-1]}
    else:
        out.pop(node_id, None)
    return out


def _limit_info(
    timestamps: list[float],
    max_per: int,
    retry_after: int,
    *,
    remaining: int | None = None,
) -> dict[str, Any]:
    if remaining is None:
        remaining = max(0, max_per - len(timestamps))
    return {
        "remaining": remaining,
        "used": len(timestamps),
        "max": max_per,
        "retry_after_seconds": retry_after,
        "cooldown_seconds": settings.reedit_cooldown_seconds,
    }


def limits_for_job(
    usage: dict[str, Any],
    node_ids: list[str],
    *,
    now: float | None = None,
) -> dict[str, dict[str, Any]]:
    """Summary per section node for the UI."""
    now = now or time.time()
    out: dict[str, dict[str, Any]] = {}
    for node_id in node_ids:
        allowed, _, retry_after, info = check_reedit_allowed(usage, node_id, now=now)
        out[node_id] = {**info, "allowed": allowed}
    return out
