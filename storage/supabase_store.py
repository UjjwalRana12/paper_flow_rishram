"""Supabase persistence for Paper Flow Studio."""

from __future__ import annotations

import logging
from dataclasses import asdict, is_dataclass
from datetime import datetime
from typing import Any

from storage.supabase_client import get_supabase, supabase_enabled
from core.topics import normalize_topic

log = logging.getLogger(__name__)


def _json_default(obj: Any) -> Any:
    if is_dataclass(obj):
        return asdict(obj)
    if hasattr(obj, "__dict__"):
        return obj.__dict__
    return str(obj)


def _clean_json(data: Any) -> Any:
    """Ensure JSON-serializable for PostgREST."""
    import json

    return json.loads(json.dumps(data, default=_json_default))


# ── Jobs ──────────────────────────────────────────────────────────────────────

class TopicConflictError(Exception):
    """User already has a queued, running, or completed paper for this topic."""


def _is_topic_unique_violation(exc: Exception) -> bool:
    msg = str(exc).lower()
    return (
        "23505" in str(exc)
        or "duplicate key" in msg
        or "paper_flow_jobs_user_topic_active_uidx" in msg
    )


def job_to_row(job: Any) -> dict:
    row = {
        "id": job.id,
        "status": job.status,
        "notify_email": job.notify_email,
        "result": job.result,
        "error": job.error,
        "md_path": job.md_path,
        "pdf_path": job.pdf_path,
        "template_id": job.template_id or "classic",
        "elapsed": job.elapsed,
        "node_section_map": job.node_section_map or {},
        "revision": job.revision or 1,
        "last_reedit": job.last_reedit,
        "flow_nodes": job.flow_nodes or [],
        "flow_edges": job.flow_edges or [],
        "completed_node_ids": job.completed_node_ids or [],
        "failed_node_id": job.failed_node_id,
        "can_resume": bool(job.can_resume),
        "events": job.events or [],
        "updated_at": datetime.utcnow().isoformat() + "Z",
    }
    if getattr(job, "user_id", None):
        row["user_id"] = job.user_id
    for field in ("topic", "user_name", "user_email", "referral_code", "started_at"):
        val = getattr(job, field, None)
        if val:
            row[field] = val
    topic_val = getattr(job, "topic", None)
    if topic_val:
        row["topic_normalized"] = normalize_topic(str(topic_val))
    if getattr(job, "cost_charged", None) is not None:
        row["cost_charged"] = job.cost_charged
    return _clean_json(row)


def upsert_job(job: Any) -> None:
    if not supabase_enabled():
        return
    row = job_to_row(job)
    try:
        get_supabase().table("paper_flow_jobs").upsert(row).execute()
    except Exception as exc:
        if _is_topic_unique_violation(exc):
            raise TopicConflictError(str(exc)) from exc
        msg = str(exc).lower()
        if "topic_normalized" in msg:
            row.pop("topic_normalized", None)
            try:
                get_supabase().table("paper_flow_jobs").upsert(row).execute()
                log.warning(
                    "upsert_job: topic_normalized column missing — run schema_concurrency_fixes.sql"
                )
                return
            except Exception as retry_exc:
                if _is_topic_unique_violation(retry_exc):
                    raise TopicConflictError(str(retry_exc)) from retry_exc
                exc = retry_exc
        log.warning("Supabase upsert_job failed: %s", exc)
        raise


def fetch_job_row(job_id: str, user_id: str | None = None) -> dict | None:
    if not supabase_enabled():
        return None
    try:
        q = get_supabase().table("paper_flow_jobs").select("*").eq("id", job_id)
        if user_id:
            q = q.eq("user_id", user_id)
        res = q.maybe_single().execute()
        return res.data
    except Exception as exc:
        log.warning("Supabase fetch_job failed: %s", exc)
        return None


def row_to_job_fields(row: dict) -> dict:
    """Map DB row fields for Job dataclass construction."""
    return {
        "id": row["id"],
        "status": row.get("status") or "queued",
        "events": row.get("events") or [],
        "result": row.get("result"),
        "error": row.get("error"),
        "md_path": row.get("md_path"),
        "pdf_path": row.get("pdf_path"),
        "template_id": row.get("template_id") or "classic",
        "elapsed": row.get("elapsed"),
        "node_section_map": row.get("node_section_map") or {},
        "revision": row.get("revision") or 1,
        "last_reedit": row.get("last_reedit"),
        "flow_nodes": row.get("flow_nodes") or [],
        "flow_edges": row.get("flow_edges") or [],
        "completed_node_ids": row.get("completed_node_ids") or [],
        "failed_node_id": row.get("failed_node_id"),
        "can_resume": bool(row.get("can_resume")),
        "notify_email": row.get("notify_email"),
        "user_id": row.get("user_id"),
        "topic": row.get("topic"),
        "user_name": row.get("user_name"),
        "user_email": row.get("user_email"),
        "referral_code": row.get("referral_code"),
        "cost_charged": row.get("cost_charged"),
        "started_at": row.get("started_at"),
    }


def find_completed_job_by_topic(user_id: str | None, topic: str) -> dict | None:
    """First completed paper for this user + normalized topic (duplicate-run guard)."""
    needle = normalize_topic(topic)
    if not supabase_enabled() or not needle:
        return None
    try:
        q = (
            get_supabase()
            .table("paper_flow_jobs")
            .select("id, topic, status, user_id, topic_normalized")
            .eq("status", "completed")
            .eq("topic_normalized", needle)
        )
        if user_id:
            q = q.eq("user_id", user_id)
        res = q.order("updated_at", desc=True).limit(1).execute()
        rows = res.data or []
        if rows:
            return rows[0]
        # Fallback for rows not yet backfilled with topic_normalized
        q2 = (
            get_supabase()
            .table("paper_flow_jobs")
            .select("id, topic, status, user_id")
            .eq("status", "completed")
        )
        if user_id:
            q2 = q2.eq("user_id", user_id)
        res2 = q2.order("updated_at", desc=True).limit(100).execute()
        for row in res2.data or []:
            if normalize_topic(str(row.get("topic") or "")) == needle:
                return row
        return None
    except Exception as exc:
        log.warning("find_completed_job_by_topic failed: %s", exc)
        raise


def list_completed_jobs(user_id: str | None = None) -> list[dict]:
    if not supabase_enabled():
        return []
    try:
        q = (
            get_supabase()
            .table("paper_flow_jobs")
            .select("*")
            .eq("status", "completed")
        )
        if user_id:
            q = q.eq("user_id", user_id)
        res = q.order("updated_at", desc=True).limit(50).execute()
        return res.data or []
    except Exception as exc:
        log.warning("Supabase list_completed_jobs failed: %s", exc)
        return []


def list_user_jobs(user_id: str | None = None, *, limit: int = 30) -> list[dict]:
    """Recent runs for execution history (all statuses)."""
    if not supabase_enabled():
        return []
    try:
        cols = (
            "id, status, topic, result, error, elapsed, started_at, updated_at, "
            "completed_node_ids, flow_nodes, can_resume"
        )
        q = get_supabase().table("paper_flow_jobs").select(cols)
        if user_id:
            q = q.eq("user_id", user_id)
        res = q.order("updated_at", desc=True).limit(limit).execute()
        return res.data or []
    except Exception as exc:
        log.warning("Supabase list_user_jobs failed: %s", exc)
        return []


# ── Paper state (checkpoints) ─────────────────────────────────────────────────

def save_paper_state_db(job_id: str, state: dict, meta: dict) -> None:
    if not supabase_enabled():
        return
    try:
        row = _clean_json({
            "job_id": job_id,
            "state": state,
            "meta": meta,
            "updated_at": datetime.utcnow().isoformat() + "Z",
        })
        get_supabase().table("paper_flow_states").upsert(row).execute()
    except Exception as exc:
        log.warning("Supabase save_paper_state failed: %s", exc)


def load_paper_state_db(job_id: str) -> tuple[dict, dict] | None:
    if not supabase_enabled():
        return None
    try:
        res = (
            get_supabase()
            .table("paper_flow_states")
            .select("state, meta")
            .eq("job_id", job_id)
            .maybe_single()
            .execute()
        )
        if not res or not getattr(res, "data", None):
            return None
        return res.data.get("state") or {}, res.data.get("meta") or {}
    except Exception as exc:
        log.warning("Supabase load_paper_state failed: %s", exc)
        return None


# ── Saved workflows ───────────────────────────────────────────────────────────

def list_workflows_db(user_id: str | None = None) -> list[dict]:
    if not supabase_enabled():
        return []
    try:
        q = get_supabase().table("paper_flow_workflows").select("id, name, updated_at, nodes")
        if user_id:
            q = q.eq("user_id", user_id)
        res = q.order("updated_at", desc=True).execute()
        rows = res.data or []
        return [
            {
                "id": r["id"],
                "name": r["name"],
                "updated_at": r["updated_at"],
                "node_count": len(r.get("nodes") or []),
            }
            for r in rows
        ]
    except Exception as exc:
        log.warning("Supabase list_workflows failed: %s", exc)
        return []


def save_workflow_db(workflow_id: str, name: str, nodes: list, edges: list, user_id: str | None = None) -> dict:
    if not supabase_enabled():
        raise RuntimeError("Supabase not configured")
    row = _clean_json({
        "id": workflow_id,
        "name": name,
        "nodes": nodes,
        "edges": edges,
        "updated_at": datetime.utcnow().isoformat() + "Z",
        **({"user_id": user_id} if user_id else {}),
    })
    get_supabase().table("paper_flow_workflows").upsert(row).execute()
    return {"id": workflow_id, "name": name}


def load_workflow_db(workflow_id: str, user_id: str | None = None) -> dict | None:
    if not supabase_enabled():
        return None
    try:
        q = get_supabase().table("paper_flow_workflows").select("*").eq("id", workflow_id)
        if user_id:
            q = q.eq("user_id", user_id)
        res = q.maybe_single().execute()
        if not res.data:
            return None
        d = res.data
        return {
            "nodes": d["nodes"],
            "edges": d["edges"],
            "meta": {"id": d["id"], "name": d["name"], "updated_at": d["updated_at"]},
        }
    except Exception as exc:
        log.warning("Supabase load_workflow failed: %s", exc)
        return None


# ── Shared workflows ──────────────────────────────────────────────────────────

def create_share_db(share_id: str, name: str, nodes: list, edges: list) -> dict:
    if not supabase_enabled():
        raise RuntimeError("Supabase not configured")
    row = _clean_json({
        "id": share_id,
        "name": name,
        "nodes": nodes,
        "edges": edges,
        "created_at": datetime.utcnow().isoformat() + "Z",
    })
    get_supabase().table("paper_flow_shares").upsert(row).execute()
    return {"share_id": share_id, "name": name, "node_count": len(nodes)}


def load_share_db(share_id: str) -> dict | None:
    if not supabase_enabled():
        return None
    try:
        res = (
            get_supabase()
            .table("paper_flow_shares")
            .select("*")
            .eq("id", share_id)
            .maybe_single()
            .execute()
        )
        if not res.data:
            return None
        d = res.data
        return {
            "nodes": d["nodes"],
            "edges": d["edges"],
            "meta": {"id": d["id"], "name": d["name"], "created_at": d["created_at"]},
        }
    except Exception as exc:
        log.warning("Supabase load_share failed: %s", exc)
        return None
