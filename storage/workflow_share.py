"""Public share links for workflow graphs."""

from __future__ import annotations

import json
import uuid
from datetime import datetime

from core.paths import SHARED_DIR as SHARE_DIR


def create_share_token(name: str, nodes: list, edges: list) -> dict:
    from storage.supabase_client import supabase_enabled
    from storage.supabase_store import create_share_db

    token = uuid.uuid4().hex[:12]
    if supabase_enabled():
        return create_share_db(token, name.strip() or "Shared workflow", nodes, edges)

    SHARE_DIR.mkdir(parents=True, exist_ok=True)
    payload = {
        "id": token,
        "name": name.strip() or "Shared workflow",
        "nodes": nodes,
        "edges": edges,
        "created_at": datetime.utcnow().isoformat() + "Z",
    }
    path = SHARE_DIR / f"{token}.json"
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return {
        "share_id": token,
        "name": payload["name"],
        "node_count": len(nodes),
    }


def load_share_token(token: str) -> dict:
    from storage.supabase_client import supabase_enabled
    from storage.supabase_store import load_share_db

    if supabase_enabled():
        if db := load_share_db(token):
            return db
        raise FileNotFoundError(f"Share link {token} not found or expired")

    path = SHARE_DIR / f"{token}.json"
    if not path.exists():
        raise FileNotFoundError(f"Share link {token} not found or expired")
    data = json.loads(path.read_text(encoding="utf-8"))
    return {
        "nodes": data["nodes"],
        "edges": data["edges"],
        "meta": {
            "id": data.get("id"),
            "name": data.get("name"),
            "created_at": data.get("created_at"),
        },
    }
