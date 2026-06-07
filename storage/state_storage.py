"""Persist paper state for section re-edit."""

from __future__ import annotations

import json
import pathlib
from dataclasses import asdict, is_dataclass

from core.paths import STATE_DIR


def _json_default(obj):
    if is_dataclass(obj):
        return asdict(obj)
    if hasattr(obj, "__dict__"):
        return obj.__dict__
    return str(obj)


def save_paper_state(job_id: str, state: dict, meta: dict) -> pathlib.Path:
    from storage.supabase_store import save_paper_state_db

    save_paper_state_db(job_id, state, meta)
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    payload = {"state": state, "meta": meta}
    path = STATE_DIR / f"{job_id}.json"
    path.write_text(json.dumps(payload, default=_json_default, indent=2), encoding="utf-8")
    return path


def load_paper_state(job_id: str) -> tuple[dict, dict]:
    from storage.supabase_store import load_paper_state_db

    if db := load_paper_state_db(job_id):
        return db
    path = STATE_DIR / f"{job_id}.json"
    if not path.exists():
        raise FileNotFoundError(f"No saved state for job {job_id}")
    payload = json.loads(path.read_text(encoding="utf-8"))
    return payload.get("state") or {}, payload.get("meta") or {}
