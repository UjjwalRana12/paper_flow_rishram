"""Admin queries — all papers, users, referral management."""

from __future__ import annotations

import logging

from storage.supabase_client import get_supabase, supabase_enabled

log = logging.getLogger(__name__)


def is_admin_user(profile: dict | None, email: str | None) -> bool:
    if profile and profile.get("is_admin"):
        return True
    from core.config import settings

    if email and email.lower() in settings.admin_emails:
        return True
    return False


def list_all_papers(*, limit: int = 200) -> list[dict]:
    """Completed and in-progress papers with user info for admin panel."""
    if not supabase_enabled():
        return []
    try:
        res = (
            get_supabase()
            .table("paper_flow_jobs")
            .select(
                "id, status, topic, user_name, user_email, user_id, referral_code, "
                "cost_charged, started_at, created_at, updated_at, elapsed, "
                "result, md_path, pdf_path, error"
            )
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )
        rows = res.data or []
        out = []
        for r in rows:
            result = r.get("result") or {}
            title = result.get("title") or r.get("topic") or "Untitled"
            out.append({
                "job_id": r["id"],
                "status": r.get("status"),
                "topic": r.get("topic") or title,
                "title": title,
                "user_name": r.get("user_name"),
                "user_email": r.get("user_email"),
                "user_id": r.get("user_id"),
                "referral_code": r.get("referral_code"),
                "cost_charged": r.get("cost_charged"),
                "started_at": r.get("started_at") or r.get("created_at"),
                "completed_at": r.get("updated_at") if r.get("status") == "completed" else None,
                "elapsed": r.get("elapsed"),
                "has_pdf": bool(r.get("pdf_path")),
                "has_md": bool(r.get("md_path")),
                "error": r.get("error"),
                "pdf_download": f"/api/jobs/{r['id']}/download/pdf" if r.get("pdf_path") else None,
            })
        return out
    except Exception as exc:
        log.warning("list_all_papers failed: %s", exc)
        return []


def list_users(*, limit: int = 100) -> list[dict]:
    if not supabase_enabled():
        return []
    try:
        res = (
            get_supabase()
            .table("paper_flow_profiles")
            .select(
                "id, email, full_name, user_role, institution, wallet_balance, "
                "personal_referral_code, papers_total, referrals_count, "
                "referral_earnings, is_admin, created_at"
            )
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )
        return res.data or []
    except Exception as exc:
        log.warning("list_users failed: %s", exc)
        return []
