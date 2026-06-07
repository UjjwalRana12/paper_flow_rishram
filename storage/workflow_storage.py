"""Save and load user workflow graphs (nodes + edges)."""

from __future__ import annotations

import json
import pathlib
import re
import uuid
from datetime import datetime

from core.paths import WORKFLOWS_DIR as ROOT


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:48] or "workflow"


def list_saved_workflows(user_id: str | None = None) -> list[dict]:
    from storage.supabase_client import supabase_enabled
    from storage.supabase_store import list_workflows_db

    if supabase_enabled():
        return list_workflows_db(user_id)

    ROOT.mkdir(parents=True, exist_ok=True)
    out: list[dict] = []
    for path in sorted(ROOT.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            out.append({
                "id": data.get("id") or path.stem,
                "name": data.get("name") or path.stem,
                "updated_at": data.get("updated_at") or datetime.fromtimestamp(path.stat().st_mtime).isoformat(),
                "node_count": len(data.get("nodes") or []),
            })
        except Exception:
            continue
    return out


def save_workflow(
    name: str,
    nodes: list,
    edges: list,
    workflow_id: str | None = None,
    user_id: str | None = None,
) -> dict:
    from storage.supabase_client import supabase_enabled
    from storage.supabase_store import save_workflow_db

    wid = workflow_id or uuid.uuid4().hex[:10]
    if supabase_enabled():
        return save_workflow_db(wid, name.strip() or "Untitled workflow", nodes, edges, user_id)

    ROOT.mkdir(parents=True, exist_ok=True)
    payload = {
        "id": wid,
        "name": name.strip() or "Untitled workflow",
        "nodes": nodes,
        "edges": edges,
        "updated_at": datetime.utcnow().isoformat() + "Z",
    }
    path = ROOT / f"{_slug(payload['name'])}-{wid}.json"
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return {"id": wid, "name": payload["name"], "path": str(path)}


def load_workflow(workflow_id: str, user_id: str | None = None) -> dict:
    from storage.supabase_client import supabase_enabled
    from storage.supabase_store import load_workflow_db

    if supabase_enabled():
        if db := load_workflow_db(workflow_id, user_id):
            return db
        raise FileNotFoundError(f"Workflow {workflow_id} not found")

    ROOT.mkdir(parents=True, exist_ok=True)
    for path in ROOT.glob("*.json"):
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("id") == workflow_id or path.stem.endswith(workflow_id):
            return {"nodes": data["nodes"], "edges": data["edges"], "meta": {
                "id": data.get("id"),
                "name": data.get("name"),
                "updated_at": data.get("updated_at"),
            }}
    raise FileNotFoundError(f"Workflow {workflow_id} not found")
