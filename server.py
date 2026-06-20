"""FastAPI server for the visual node-flow research paper UI."""

from __future__ import annotations

import asyncio
import logging
import os
import pathlib
import threading
import time
import uuid
from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Any

from fastapi import Depends, FastAPI, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from pipeline.flow_runner import default_flow_template
from pipeline.flow_validation import extract_topic, merge_reedit_section_node, validate_flow_for_run
from export.paper_catalog import list_printable_papers
from export.paper_templates import get_print_template, list_print_templates
from pipeline.runner import persist_job_state, run_flow_pipeline, update_paper_files
from pipeline.flow_runner import FlowPaused
from pipeline.fix_flagged import fix_flagged_sections
from pipeline.reedit_runner import _find_section_id, reedit_section
from export.render import render_preview_html, save_pdf
from storage.state_storage import load_paper_state, save_paper_state
from writing.audit_report import build_paper_audit_report
from services.auth import AuthUser, require_admin, require_user, resolve_scoped_user
from services.auth_store import signin_direct, signup_direct
from services.short_tokens import issue_short_token
from services.admin_store import is_admin_user, list_all_papers, list_users
from services.billing import (
    charge_for_paper,
    check_can_run,
    finalize_referral,
    pricing_info,
    refund_for_paper,
)
from services.pricing_settings_store import (
    get_pricing_settings,
    get_razorpay_default_topup_inr,
    update_pricing_settings,
)
from services.referral_settings_store import get_referral_settings, update_referral_settings
from services.referrals_store import (
    generate_referral_code,
    get_user_referral_info,
    list_referral_codes,
    list_referral_events,
    normalize_code,
)
from services.wallet_store import topup_user
from services import razorpay_service
from services.reedit_rate_limit import (
    check_reedit_allowed,
    limits_for_job,
    record_reedit,
    section_lock,
    unrecord_reedit,
)
from services.run_limits import (
    active_run_limit_reached,
    claim_local_topic,
    release_local_topic,
    user_has_active_run,
    user_has_active_run_db,
)
from core.config import settings
from core.paths import ROOT
from core.topics import normalize_topic
from services.notifications import notify_job_finished
from services.profiles_store import ensure_profile, get_profile, increment_paper_usage, update_onboarding
from storage.supabase_client import supabase_enabled
from storage.supabase_store import (
    TopicConflictError,
    fetch_job_row,
    find_completed_job_by_topic,
    list_user_jobs,
    row_to_job_fields,
    upsert_job,
)
from storage.workflow_share import create_share_token, load_share_token
from storage.workflow_storage import list_saved_workflows, load_workflow, save_workflow
from storage.workflow_templates import get_workflow_template, list_workflow_templates

UI_DIST = ROOT / "ui" / "dist"
log = logging.getLogger(__name__)

# In-memory job cache — durable state lives in Supabase + checkpoint files.
JOB_CACHE_MAX = int(os.getenv("JOB_CACHE_MAX", "256"))
JOB_CACHE_TTL_SECONDS = int(os.getenv("JOB_CACHE_TTL_SECONDS", "7200"))
_ACTIVE_JOB_STATUSES = frozenset({"queued", "running"})


@dataclass
class Job:
    id: str
    status: str = "queued"
    events: list[dict] = field(default_factory=list)
    result: dict | None = None
    error: str | None = None
    md_path: str | None = None
    pdf_path: str | None = None
    template_id: str = "classic"
    elapsed: float | None = None
    node_section_map: dict = field(default_factory=dict)
    revision: int = 1
    last_reedit: dict | None = None
    flow_nodes: list = field(default_factory=list)
    flow_edges: list = field(default_factory=list)
    completed_node_ids: list = field(default_factory=list)
    failed_node_id: str | None = None
    notify_email: str | None = None
    can_resume: bool = False
    pause_requested: bool = False
    user_id: str | None = None
    topic: str | None = None
    user_name: str | None = None
    user_email: str | None = None
    referral_code: str | None = None
    cost_charged: float | None = None
    started_at: str | None = None


jobs: OrderedDict[str, Job] = OrderedDict()
_job_access: dict[str, float] = {}
jobs_lock = threading.Lock()


def _is_pinned_job(job: Job) -> bool:
    return job.status in _ACTIVE_JOB_STATUSES


def _touch_job_access(job_id: str) -> None:
    if job_id in jobs:
        jobs.move_to_end(job_id)
    _job_access[job_id] = time.time()


def _evict_job_cache_unlocked() -> None:
    now = time.time()
    for job_id in list(_job_access):
        job = jobs.get(job_id)
        if job and _is_pinned_job(job):
            continue
        if now - _job_access[job_id] > JOB_CACHE_TTL_SECONDS:
            jobs.pop(job_id, None)
            _job_access.pop(job_id, None)
    while len(jobs) > JOB_CACHE_MAX:
        evicted = False
        for job_id in list(jobs.keys()):
            job = jobs[job_id]
            if _is_pinned_job(job):
                continue
            jobs.pop(job_id, None)
            _job_access.pop(job_id, None)
            evicted = True
            break
        if not evicted:
            break


def _put_job_unlocked(job: Job) -> None:
    if job.id in jobs:
        jobs.move_to_end(job.id)
    jobs[job.id] = job
    _touch_job_access(job.id)
    _evict_job_cache_unlocked()


def _put_job(job: Job) -> None:
    with jobs_lock:
        _put_job_unlocked(job)


def _persist_job(job: Job) -> None:
    """Write job snapshot to Supabase; logs failures instead of swallowing them."""
    last_exc: Exception | None = None
    for attempt in range(2):
        try:
            upsert_job(job)
            return
        except TopicConflictError:
            raise
        except Exception as exc:
            last_exc = exc
            if attempt == 0:
                time.sleep(0.2)
    if last_exc:
        log.error("persist_job failed for %s after retry: %s", job.id, last_exc)


def _job_from_row(row: dict) -> Job:
    return Job(**row_to_job_fields(row))


def _assert_job_access(job: Job, user: AuthUser) -> None:
    if not settings.auth_required:
        return
    if user.id == "local-dev":
        return
    if not job.user_id or job.user_id != user.id:
        raise HTTPException(403, "You do not have access to this run.")


def _lookup_job(job_id: str) -> Job | None:
    """Find a job by id or md stem — no user filter (call _assert_job_access after)."""
    with jobs_lock:
        if job_id in jobs:
            jobs.move_to_end(job_id)
            _touch_job_access(job_id)
            return jobs[job_id]
        for job in jobs.values():
            if job.id == job_id:
                jobs.move_to_end(job.id)
                _touch_job_access(job.id)
                return job
            if job.md_path and pathlib.Path(job.md_path).stem == job_id:
                jobs.move_to_end(job.id)
                _touch_job_access(job.id)
                return job
    row = fetch_job_row(job_id, None)
    if not row:
        return None
    job = _job_from_row(row)
    _put_job(job)
    return job


def _get_job(job_id: str, user: AuthUser | None = None) -> Job | None:
    uid = user.id if user and settings.auth_required and user.id != "local-dev" else None
    with jobs_lock:
        if job_id in jobs:
            job = jobs[job_id]
            if uid and job.user_id and job.user_id != uid:
                return None
            _touch_job_access(job_id)
            return job
    row = fetch_job_row(job_id, uid)
    if not row:
        return None
    job = _job_from_row(row)
    _put_job(job)
    return job


class FlowRunRequest(BaseModel):
    nodes: list[dict]
    edges: list[dict]
    notify_email: str | None = None
    referral_code: str | None = None


def _extract_topic(nodes: list[dict]) -> str:
    return extract_topic(nodes)


def _reedit_section_node_ids(job: Job) -> list[str]:
    ids: list[str] = []
    for n in job.flow_nodes or []:
        if n.get("type") == "section" and n.get("id"):
            ids.append(str(n["id"]))
    if not ids and job.node_section_map:
        ids = list(job.node_section_map.keys())
    return ids


def _load_reedit_limits(job_id: str, job: Job) -> dict[str, dict]:
    try:
        _, meta = load_paper_state(job_id)
        usage = meta.get("reedit_usage") or {}
    except FileNotFoundError:
        usage = {}
    return limits_for_job(usage, _reedit_section_node_ids(job))


class ShortTokenRequest(BaseModel):
    scope: str
    resource_id: str
    extra: str | None = None


_SHORT_TOKEN_SCOPES = frozenset({
    "job_events", "job_download", "job_preview", "paper_preview", "paper_download",
})

_scoped_bearer = HTTPBearer(auto_error=False)


class ReferralValidateRequest(BaseModel):
    code: str


class GenerateReferralRequest(BaseModel):
    discount_percent: int = 0
    discount_amount: float = 0
    note: str | None = None


class ReferralSettingsRequest(BaseModel):
    referee_discount_percent: int | None = None
    referee_discount_amount: float | None = None
    referrer_bonus_inr: float | None = None
    voucher_discount_percent: int | None = None
    voucher_discount_amount: float | None = None


class PricingSettingsRequest(BaseModel):
    list_price_inr: float | None = None
    sale_price_inr: float | None = None
    razorpay_default_topup_inr: float | None = None


class TopupRequest(BaseModel):
    user_id: str
    amount: float
    note: str | None = None


class CreateOrderRequest(BaseModel):
    amount_inr: float | None = None


class VerifyPaymentRequest(BaseModel):
    razorpay_payment_id: str = Field(min_length=1)
    razorpay_order_id: str = Field(min_length=1)
    razorpay_signature: str = Field(min_length=1)


class ShareWorkflowRequest(BaseModel):
    name: str = "Shared workflow"
    nodes: list[dict]
    edges: list[dict]


class JobResponse(BaseModel):
    job_id: str


class ExportRequest(BaseModel):
    template_id: str = "classic"


class SaveWorkflowRequest(BaseModel):
    name: str
    nodes: list[dict]
    edges: list[dict]
    workflow_id: str | None = None


class ReeditRequest(BaseModel):
    node_id: str
    nodes: list[dict]
    edges: list[dict]
    mode: str = "rewrite"  # rewrite | deai | figure


_REEDIT_MODES = frozenset({"rewrite", "deai", "figure"})


class EmailAuthRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=128)


class OnboardingRequest(BaseModel):
    full_name: str
    user_role: str
    institution: str | None = None
    country: str | None = None
    purpose: str
    purpose_detail: str | None = None
    field_of_study: str | None = None
    expected_volume: str | None = None
    referral_source: str | None = None


def _cors_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS", "").strip()
    if raw:
        return [o.strip() for o in raw.split(",") if o.strip()]
    origins = {
        settings.app_base_url.rstrip("/"),
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8765",
        "http://127.0.0.1:8765",
    }
    return sorted(origins)


app = FastAPI(title="Research Paper Flow Studio", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins(),
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict:
    from storage.supabase_client import has_service_role
    from services.wallet_store import razorpay_topup_rpc_ready

    return {
        "ok": True,
        "database": "supabase" if supabase_enabled() else "local_files",
        "auth_required": settings.auth_required,
        "service_role_configured": has_service_role(),
        "max_concurrent_runs": settings.max_concurrent_runs,
        "razorpay_configured": razorpay_service.razorpay_configured(),
        "razorpay_mode": razorpay_service.razorpay_mode_label(),
        "razorpay_idempotency_rpc": razorpay_topup_rpc_ready(),
    }


@app.get("/api/auth/config")
def auth_config() -> dict:
    from storage.supabase_client import has_service_role

    return {
        "supabase_url": settings.supabase_url,
        "supabase_anon_key": settings.supabase_anon_key,
        "auth_required": settings.auth_required,
        "direct_email_auth": has_service_role(),
    }


@app.post("/api/auth/signup")
def auth_signup(req: EmailAuthRequest) -> dict:
    """Create account with email confirmed — no verification link."""
    return signup_direct(req.email, req.password)


@app.post("/api/auth/signin")
def auth_signin(req: EmailAuthRequest) -> dict:
    """Sign in with email/password — auto-confirms if needed."""
    return signin_direct(req.email, req.password)


@app.get("/api/auth/me")
def auth_me(user: AuthUser = Depends(require_user)) -> dict:
    jwt = user.access_token
    profile = ensure_profile(user.id, user.email, user_jwt=jwt) or get_profile(
        user.id, user_jwt=jwt,
    )
    if not profile:
        raise HTTPException(500, "Could not load profile")
    admin = is_admin_user(profile, user.email)
    referral = get_user_referral_info(user.id) if user.id != "local-dev" else None
    return {
        "user": {"id": user.id, "email": user.email},
        "profile": {**profile, "is_admin": admin},
        "pricing": pricing_info(user_id=user.id if user.id != "local-dev" else None),
        "referral": referral,
        "is_admin": admin,
    }


@app.post("/api/auth/onboarding")
def complete_onboarding(req: OnboardingRequest, user: AuthUser = Depends(require_user)) -> dict:
    profile = update_onboarding(user.id, req.model_dump(), user_jwt=user.access_token)
    if not profile:
        raise HTTPException(500, "Could not save onboarding")
    return {"profile": profile}


@app.get("/api/billing/pricing")
def billing_pricing(
    referral_code: str | None = None,
    user: AuthUser = Depends(require_user),
) -> dict:
    uid = user.id if user.id != "local-dev" else None
    return pricing_info(referral_code, uid)


@app.post("/api/auth/short-token")
def create_short_token(req: ShortTokenRequest, user: AuthUser = Depends(require_user)) -> dict:
    if req.scope not in _SHORT_TOKEN_SCOPES:
        raise HTTPException(400, "Invalid token scope.")

    if req.scope.startswith("job_"):
        job = _get_job(req.resource_id, user)
        if not job:
            raise HTTPException(404, "Job not found")
        _assert_job_access(job, user)
    else:
        try:
            _, job = _resolve_paper(req.resource_id, user)
            if job:
                _assert_job_access(job, user)
        except HTTPException:
            raise

    token, ttl = issue_short_token(
        user.id,
        req.scope,
        req.resource_id,
        extra=req.extra,
    )
    return {"token": token, "expires_in": ttl}


@app.get("/api/referral/me")
def my_referral(user: AuthUser = Depends(require_user)) -> dict:
    if user.id == "local-dev":
        return get_user_referral_info("local-dev")
    return get_user_referral_info(user.id)


@app.post("/api/billing/validate-referral")
def validate_referral(req: ReferralValidateRequest, user: AuthUser = Depends(require_user)) -> dict:
    from services.referrals_store import resolve_referral

    raw = req.code.strip()
    code = normalize_code(raw)
    if not code:
        raise HTTPException(
            400,
            "Invalid code. Type the full code exactly — 8 groups of 5 characters separated by hyphens.",
        )
    uid = user.id if user.id != "local-dev" else None
    ref = resolve_referral(code, uid)
    if not ref:
        raise HTTPException(404, "Code not found, already used, or cannot use your own code.")
    return {"valid": True, "pricing": pricing_info(code, uid), "type": ref.get("type")}


@app.get("/api/admin/referral-settings")
def admin_get_referral_settings(_admin: AuthUser = Depends(require_admin)) -> dict:
    return {"settings": get_referral_settings()}


@app.put("/api/admin/referral-settings")
def admin_update_referral_settings(
    req: ReferralSettingsRequest,
    _admin: AuthUser = Depends(require_admin),
) -> dict:
    updated = update_referral_settings(req.model_dump(exclude_none=True))
    if not updated:
        raise HTTPException(500, "Could not save referral settings.")
    return {"settings": updated}


@app.get("/api/admin/pricing-settings")
def admin_get_pricing_settings(_admin: AuthUser = Depends(require_admin)) -> dict:
    return {"settings": get_pricing_settings()}


@app.put("/api/admin/pricing-settings")
def admin_update_pricing_settings(
    req: PricingSettingsRequest,
    _admin: AuthUser = Depends(require_admin),
) -> dict:
    try:
        updated = update_pricing_settings(req.model_dump(exclude_none=True))
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    if not updated:
        raise HTTPException(500, "Could not save pricing settings.")
    return {"settings": updated}


@app.get("/api/admin/referral-events")
def admin_referral_events(_admin: AuthUser = Depends(require_admin)) -> dict:
    return {"events": list_referral_events()}


@app.get("/api/admin/papers")
def admin_papers(_admin: AuthUser = Depends(require_admin)) -> dict:
    return {"papers": list_all_papers()}


@app.get("/api/admin/users")
def admin_users(_admin: AuthUser = Depends(require_admin)) -> dict:
    return {"users": list_users()}


@app.get("/api/admin/referral-codes")
def admin_list_referrals(_admin: AuthUser = Depends(require_admin)) -> dict:
    return {"codes": list_referral_codes()}


@app.post("/api/admin/referral-codes/generate")
def admin_generate_referral(req: GenerateReferralRequest, _admin: AuthUser = Depends(require_admin)) -> dict:
    row = generate_referral_code(
        discount_percent=req.discount_percent,
        discount_amount=req.discount_amount,
        note=req.note,
    )
    if not row:
        raise HTTPException(500, "Could not generate referral code.")
    return {"code": row}


@app.post("/api/admin/wallet/topup")
def admin_topup(req: TopupRequest, _admin: AuthUser = Depends(require_admin)) -> dict:
    if req.amount <= 0:
        raise HTTPException(400, "Amount must be positive.")
    bal = topup_user(req.user_id, req.amount, req.note)
    if bal is None:
        raise HTTPException(500, "Top-up failed.")
    return {"user_id": req.user_id, "wallet_balance": bal}


@app.post("/api/create-order")
def create_razorpay_order(req: CreateOrderRequest, user: AuthUser = Depends(require_user)) -> dict:
    if not razorpay_service.razorpay_configured():
        raise HTTPException(503, "Payments are not configured.")
    amount_inr = req.amount_inr if req.amount_inr is not None else get_razorpay_default_topup_inr()
    if amount_inr is not None and amount_inr < 1:
        raise HTTPException(400, "Minimum top-up is ₹1.")
    try:
        return razorpay_service.create_wallet_order(user.id, amount_inr)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from exc
    except Exception as exc:
        err = str(exc).lower()
        if "authentication" in err or "unauthorized" in err:
            raise HTTPException(401, "Razorpay authentication failed.") from exc
        raise HTTPException(500, "Could not create payment order.") from exc


@app.post("/api/verify-payment")
def verify_razorpay_payment(req: VerifyPaymentRequest, user: AuthUser = Depends(require_user)) -> dict:
    if not razorpay_service.razorpay_configured():
        raise HTTPException(503, "Payments are not configured.")
    try:
        result = razorpay_service.credit_wallet_from_payment(
            user.id,
            req.razorpay_order_id,
            req.razorpay_payment_id,
            req.razorpay_signature,
        )
        return result
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(500, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(500, "Payment verification failed.") from exc


@app.get("/api/settings")
def app_settings() -> dict:
    """Quality-mode settings exposed for the UI (estimates, badges)."""
    pricing = get_pricing_settings()
    return {
        "quality_mode": settings.quality_mode,
        "revision_rounds": settings.revision_rounds,
        "originality_rounds": settings.originality_rounds,
        "originality_cert_rounds": settings.originality_cert_rounds,
        "max_sources": settings.max_sources,
        "enable_images": settings.enable_images,
        "turnitin_strict": settings.turnitin_strict,
        "notifications_enabled": settings.notifications_enabled,
        "app_base_url": settings.app_base_url,
        "supabase_enabled": supabase_enabled(),
        "auth_required": settings.auth_required,
        "list_price_inr": pricing["list_price_inr"],
        "paper_cost_inr": pricing["sale_price_inr"],
        "sale_price_inr": pricing["sale_price_inr"],
        "razorpay_enabled": razorpay_service.razorpay_configured(),
        "razorpay_mode": razorpay_service.razorpay_mode_label(),
        "razorpay_live": razorpay_service.razorpay_is_live(),
        "razorpay_key_id": settings.razorpay_key_id if razorpay_service.razorpay_configured() else None,
        "razorpay_default_topup_inr": pricing["razorpay_default_topup_inr"],
        "reedit_cooldown_seconds": settings.reedit_cooldown_seconds,
        "reedit_max_per_section": settings.reedit_max_per_section,
        "reedit_window_seconds": settings.reedit_window_seconds,
    }


@app.get("/api/template")
def get_template() -> dict:
    return get_workflow_template("quality-linear")


@app.get("/api/templates/workflow")
def workflow_templates() -> list[dict]:
    return list_workflow_templates()


@app.get("/api/templates/workflow/{template_id}")
def workflow_template(template_id: str) -> dict:
    return get_workflow_template(template_id)


@app.get("/api/templates/print")
def print_templates() -> list[dict]:
    return list_print_templates()


@app.get("/api/workflows/saved")
def saved_workflows(user: AuthUser = Depends(require_user)) -> list[dict]:
    uid = None if user.id == "local-dev" else user.id
    return list_saved_workflows(uid)


@app.post("/api/workflows/saved")
def save_workflow_endpoint(req: SaveWorkflowRequest, user: AuthUser = Depends(require_user)) -> dict:
    if not req.nodes:
        raise HTTPException(400, "Workflow has no nodes.")
    uid = None if user.id == "local-dev" else user.id
    return save_workflow(req.name, req.nodes, req.edges, req.workflow_id, uid)


@app.get("/api/workflows/saved/{workflow_id}")
def load_workflow_endpoint(workflow_id: str, user: AuthUser = Depends(require_user)) -> dict:
    try:
        uid = None if user.id == "local-dev" else user.id
        return load_workflow(workflow_id, uid)
    except FileNotFoundError:
        raise HTTPException(404, "Workflow not found")


@app.post("/api/workflows/share")
def share_workflow_endpoint(req: ShareWorkflowRequest, user: AuthUser = Depends(require_user)) -> dict:
    if not req.nodes:
        raise HTTPException(400, "Workflow has no nodes.")
    meta = create_share_token(req.name, req.nodes, req.edges)
    share_url = f"{settings.app_base_url.rstrip('/')}/?share={meta['share_id']}"
    return {**meta, "share_url": share_url}


@app.get("/api/workflows/share/{share_id}")
def load_share_endpoint(share_id: str) -> dict:
    try:
        return load_share_token(share_id)
    except FileNotFoundError:
        raise HTTPException(404, "Share link not found")


def _resolve_paper(paper_id: str, user: AuthUser | None = None) -> tuple[pathlib.Path, Job | None]:
    """Find markdown path by job id or output file stem."""
    job = _lookup_job(paper_id)
    if job and job.md_path:
        path = pathlib.Path(job.md_path)
        if path.exists():
            return path, job

    md = ROOT / "output" / f"{paper_id}.md"
    if md.exists():
        if job:
            return md, job
        if settings.auth_required and user and user.id != "local-dev":
            raise HTTPException(403, "You do not have access to this paper.")
        return md, None
    for candidate in (ROOT / "output").glob(f"*{paper_id}*.md"):
        if job:
            return candidate, job
        if settings.auth_required and user and user.id != "local-dev":
            raise HTTPException(403, "You do not have access to this paper.")
        return candidate, None
    raise HTTPException(404, "Paper not found")


@app.get("/api/papers")
def list_papers(user: AuthUser = Depends(require_user)) -> list[dict]:
    uid = None if user.id == "local-dev" else user.id
    with jobs_lock:
        user_jobs = {
            k: v for k, v in jobs.items()
            if not uid or (v.user_id and v.user_id == uid)
        }
        return list_printable_papers(user_jobs, uid)


@app.get("/api/papers/{paper_id}/preview")
def preview_paper(
    paper_id: str,
    template: str = "classic",
    layout: str = "single",
    highlights: bool = False,
    st: str | None = None,
    creds: HTTPAuthorizationCredentials | None = Depends(_scoped_bearer),
):
    from fastapi.responses import HTMLResponse

    user = resolve_scoped_user(
        creds, st, scope="paper_preview", resource_id=paper_id, extra=template,
    )
    md_path, job = _resolve_paper(paper_id, user)
    if job:
        _assert_job_access(job, user)
    elif settings.auth_required and user.id != "local-dev":
        raise HTTPException(403, "You do not have access to this paper.")
    text = md_path.read_text(encoding="utf-8")
    moderate: list[str] | None = None
    severe: list[str] | None = None
    if highlights and job:
        try:
            state = _load_audit_state(job.id, job)
            report = build_paper_audit_report(state)
            moderate = report.highlights
            severe = report.severe_highlights
        except HTTPException:
            pass
    return HTMLResponse(
        render_preview_html(
            text, template, layout=layout, audit_highlights=moderate, audit_severe=severe,
        )
    )


@app.post("/api/papers/{paper_id}/export")
def export_paper(paper_id: str, req: ExportRequest, user: AuthUser = Depends(require_user)) -> dict:
    md_path, job = _resolve_paper(paper_id, user)
    if job:
        _assert_job_access(job, user)
    elif settings.auth_required and user.id != "local-dev":
        raise HTTPException(403, "You do not have access to this paper.")
    paper = md_path.read_text(encoding="utf-8")
    pdf_path = md_path.with_name(f"{md_path.stem}-{req.template_id}.pdf")
    save_pdf(paper, pdf_path, template_id=req.template_id)

    if job:
        with jobs_lock:
            job.pdf_path = str(pdf_path)
            job.template_id = req.template_id

    tpl = get_print_template(req.template_id)
    return {
        "template_id": req.template_id,
        "template_name": tpl.name,
        "download": f"/api/papers/{paper_id}/download/pdf?template={req.template_id}",
    }


@app.get("/api/papers/{paper_id}/download/{fmt}")
def download_paper(
    paper_id: str,
    fmt: str,
    template: str | None = None,
    st: str | None = None,
    creds: HTTPAuthorizationCredentials | None = Depends(_scoped_bearer),
):
    user = resolve_scoped_user(
        creds, st, scope="paper_download", resource_id=paper_id, extra=template,
    )
    md_path, job = _resolve_paper(paper_id, user)
    if job:
        _assert_job_access(job, user)
    elif settings.auth_required and user.id != "local-dev":
        raise HTTPException(403, "You do not have access to this paper.")
    if fmt == "pdf":
        if template:
            path = md_path.with_name(f"{md_path.stem}-{template}.pdf")
        elif job and job.pdf_path:
            path = pathlib.Path(job.pdf_path)
        else:
            path = md_path.with_suffix(".pdf")
    else:
        path = md_path
    if not path.exists():
        raise HTTPException(404, "File not ready — export with a template first")
    media = "application/pdf" if fmt == "pdf" else "text/markdown"
    return FileResponse(path, media_type=media, filename=path.name)


@app.get("/api/node-types")
def node_types() -> list[dict]:
    return [
        {"type": "topic", "label": "Research Topic", "color": "#6366f1", "icon": "topic"},
        {"type": "bibliography", "label": "Bibliography", "color": "#10b981", "icon": "bib"},
        {"type": "section", "label": "Section", "color": "#06b6d4", "icon": "section"},
        {"type": "abstract", "label": "Abstract", "color": "#f59e0b", "icon": "abstract"},
        {"type": "originality", "label": "Uniqueness Pass", "color": "#ef4444", "icon": "shield"},
        {"type": "compile", "label": "Export PDF", "color": "#64748b", "icon": "export"},
    ]


def _has_completed_paper_for_topic(user_id: str | None, topic: str) -> bool:
    """True if this user already has a completed paper for the topic (normalized)."""
    needle = normalize_topic(topic)
    if not needle:
        return False
    with jobs_lock:
        for job in jobs.values():
            if (
                job.status == "completed"
                and normalize_topic(job.topic or "") == needle
                and (not user_id or job.user_id == user_id)
            ):
                return True
    if not supabase_enabled():
        return False
    try:
        return find_completed_job_by_topic(user_id, topic) is not None
    except Exception:
        # Fail closed when we cannot verify duplicate eligibility.
        raise HTTPException(
            503,
            "Could not verify whether this topic was already used. Try again shortly.",
        )


@app.post("/api/run", response_model=JobResponse)
def start_run(req: FlowRunRequest, user: AuthUser = Depends(require_user)) -> JobResponse:
    profile = (
        get_profile(user.id, user_jwt=user.access_token)
        if user.id != "local-dev"
        else None
    )
    is_admin = bool(profile) and is_admin_user(profile, user.email)

    try:
        topic = validate_flow_for_run(req.nodes, req.edges, admin=is_admin)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc

    ref_code = normalize_code(req.referral_code)

    if user.id != "local-dev":
        if settings.auth_required and not profile:
            raise HTTPException(403, "Could not load your profile.")
        if profile:
            if not is_admin and _has_completed_paper_for_topic(user.id, topic):
                raise HTTPException(
                    409,
                    "You already generated a paper for this topic. Re-edit its sections, "
                    "or click “Start new paper” and enter a different topic.",
                )
            if not is_admin:
                with jobs_lock:
                    user_busy = user_has_active_run(jobs, user.id)
                if not user_busy:
                    user_busy = user_has_active_run_db(user.id)
                if user_busy:
                    raise HTTPException(
                        409,
                        "You already have a paper run in progress. Wait for it to finish "
                        "before starting another.",
                    )
            if err := check_can_run(profile, ref_code, email=user.email):
                raise HTTPException(402, err)

    job_id = uuid.uuid4().hex[:12]
    cost = 0.0
    if profile and user.id != "local-dev" and not is_admin:
        cost, charged = charge_for_paper(user.id, job_id, ref_code)
        if not charged:
            raise HTTPException(402, "Payment failed — insufficient wallet balance.")

    job = Job(
        id=job_id,
        notify_email=req.notify_email or user.email,
        user_id=None if user.id == "local-dev" else user.id,
        topic=topic,
        user_name=(profile or {}).get("full_name"),
        user_email=user.email or (profile or {}).get("email"),
        referral_code=ref_code,
        cost_charged=cost if cost else None,
        started_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        flow_nodes=req.nodes,
        flow_edges=req.edges,
    )

    topic_conflict_msg = (
        "You already generated a paper for this topic, or a run is in progress. "
        "Re-edit its sections, wait for the current run, or start a new paper with a different topic."
    )

    if user.id != "local-dev" and not is_admin:
        if not claim_local_topic(user.id, topic, job_id):
            if cost:
                refund_for_paper(user.id, job_id, float(cost))
            raise HTTPException(409, topic_conflict_msg)

    with jobs_lock:
        if active_run_limit_reached(jobs):
            release_local_topic(user.id, topic, job_id)
            limit = settings.max_concurrent_runs
            slot_busy = True
        else:
            slot_busy = False
            _put_job_unlocked(job)
    if slot_busy:
        if cost:
            refund_for_paper(user.id, job_id, float(cost))
        raise HTTPException(
            503,
            f"Server busy — max {limit} paper runs at once. Try again in a few minutes.",
        )

    try:
        _persist_job(job)
    except TopicConflictError:
        release_local_topic(user.id, topic, job_id)
        with jobs_lock:
            jobs.pop(job_id, None)
            _job_access.pop(job_id, None)
        if cost:
            refund_for_paper(user.id, job_id, float(cost))
        raise HTTPException(409, topic_conflict_msg) from None

    thread = threading.Thread(
        target=_run_job,
        args=(job_id, req.nodes, req.edges),
        kwargs={"resume": False},
        daemon=True,
    )
    thread.start()
    return JobResponse(job_id=job_id)


@app.post("/api/jobs/{job_id}/resume", response_model=JobResponse)
def resume_job(job_id: str, req: FlowRunRequest, user: AuthUser = Depends(require_user)):
    job = _get_job(job_id, user)
    if not job:
        raise HTTPException(404, "Job not found")
    _assert_job_access(job, user)
    with jobs_lock:
        if job.status not in ("failed", "paused"):
            raise HTTPException(400, "Only failed or paused jobs can be resumed.")
        if not job.can_resume:
            raise HTTPException(400, "No checkpoint found for this job — start a new run.")
        if active_run_limit_reached(jobs):
            limit = settings.max_concurrent_runs
            raise HTTPException(
                503,
                f"Server busy — max {limit} paper runs at once. Try again in a few minutes.",
            )

    try:
        load_paper_state(job_id)
    except FileNotFoundError:
        raise HTTPException(404, "Checkpoint missing — cannot resume.")

    if req.notify_email:
        with jobs_lock:
            job.notify_email = req.notify_email

    thread = threading.Thread(
        target=_run_job,
        args=(job_id, req.nodes, req.edges),
        kwargs={"resume": True},
        daemon=True,
    )
    thread.start()
    return JobResponse(job_id=job_id)


@app.post("/api/jobs/{job_id}/pause", response_model=JobResponse)
def pause_job(job_id: str, user: AuthUser = Depends(require_user)):
    """Request a cooperative pause — the run stops after the current node."""
    job = _get_job(job_id, user)
    if not job:
        raise HTTPException(404, "Job not found")
    _assert_job_access(job, user)
    with jobs_lock:
        if job.status in ("completed", "failed", "paused"):
            raise HTTPException(400, "This run isn't active.")
        job.pause_requested = True
        job.events.append({
            "t": time.time(),
            "stage": "pausing",
            "message": "Pausing — finishing the current step first…",
        })
    return JobResponse(job_id=job_id)


def _section_titles(result: dict, node_section_map: dict) -> list[dict]:
    contents = result.get("section_contents") or {}
    plan = {s["id"]: s for s in (result.get("sections_plan") or []) if isinstance(s, dict)}
    out = []
    for node_id, sid in node_section_map.items():
        spec = plan.get(sid, {})
        out.append({
            "node_id": node_id,
            "section_id": sid,
            "title": spec.get("title") or sid.replace("_", " ").title(),
            "has_content": bool(contents.get(sid)),
        })
    return out


def _run_job(job_id: str, nodes: list[dict], edges: list[dict], *, resume: bool = False) -> None:
    job = jobs[job_id]
    initial_state = None
    initial_meta: dict = {}
    skip_ids: set[str] = set()

    if resume:
        try:
            initial_state, initial_meta = load_paper_state(job_id)
            skip_ids = set(initial_meta.get("completed_node_ids") or [])
        except FileNotFoundError:
            with jobs_lock:
                job.status = "failed"
                job.error = "Checkpoint not found"
            _persist_job(job)
            return

    def progress(stage: str, message: str, extra: dict) -> None:
        event = {"t": time.time(), "stage": stage, "message": message, **extra}
        with jobs_lock:
            job.events.append(event)
            job.status = stage
            if extra.get("node_id") and stage not in ("skipped", "failed", "completed"):
                job.failed_node_id = str(extra["node_id"])
        # Live events stay in memory (SSE/poll). Supabase writes happen at checkpoints + terminal states.

    def on_checkpoint(state: dict, meta: dict, node_id: str) -> None:
        persist_job_state(job_id, state, meta, nodes, edges)
        with jobs_lock:
            job.completed_node_ids = list(meta.get("completed_node_ids") or [])
            job.node_section_map = meta.get("node_section_map") or {}
            job.can_resume = True
            job.flow_nodes = nodes
            job.flow_edges = edges
        _persist_job(job)

    try:
        with jobs_lock:
            job.status = "running"
            job.error = None
            job.pause_requested = False
            if resume:
                job.events.append({
                    "t": time.time(),
                    "stage": "resume",
                    "message": f"Resuming after {len(skip_ids)} completed nodes…",
                })
        _persist_job(job)

        result, md_path, pdf_path, elapsed, meta = run_flow_pipeline(
            nodes,
            edges,
            progress=progress,
            initial_state=initial_state,
            initial_meta=initial_meta,
            skip_node_ids=skip_ids,
            on_checkpoint=on_checkpoint,
            should_pause=lambda: jobs[job_id].pause_requested,
        )
        persist_job_state(job_id, result, meta, nodes, edges)
        title = result.get("title") or result.get("topic") or "Paper"
        if job.user_id and job.user_id != "local-dev":
            increment_paper_usage(job.user_id)
            finalize_referral(
                job.referral_code,
                job.user_id,
                job_id=job.id,
                paper_topic=job.topic,
                cost_charged=job.cost_charged,
            )
        with jobs_lock:
            job.status = "completed"
            job.node_section_map = meta.get("node_section_map") or {}
            job.completed_node_ids = list(meta.get("completed_node_ids") or [])
            job.flow_nodes = nodes
            job.flow_edges = edges
            job.failed_node_id = None
            job.can_resume = False
            job.revision = 1 if not resume else job.revision
            job.result = {
                "domain": result.get("domain"),
                "title": title,
                "turnitin_ready": result.get("turnitin_ready", False),
                "sections": len(result.get("sections_plan") or []),
                "revision": job.revision,
                "section_titles": _section_titles(result, meta.get("node_section_map") or {}),
            }
            job.md_path = str(md_path)
            job.pdf_path = str(pdf_path)
            job.template_id = "classic"
            job.elapsed = elapsed
            job.events.append({
                "t": time.time(),
                "stage": "completed",
                "message": f"Done in {elapsed:.0f}s",
                "pdf": str(pdf_path.name),
            })
            notify_email = job.notify_email
        _persist_job(job)

        notify_job_finished(
            job_id=job_id,
            email=notify_email,
            status="completed",
            title=title,
            elapsed=elapsed,
            resumed=resume,
        )
    except FlowPaused:
        # Clean cooperative pause — state is checkpointed, job stays resumable.
        with jobs_lock:
            job.status = "paused"
            job.pause_requested = False
            job.can_resume = True
            job.failed_node_id = None
            job.flow_nodes = nodes
            job.flow_edges = edges
            job.events.append({
                "t": time.time(),
                "stage": "paused",
                "message": "Paused — resume whenever you're ready.",
            })
        _persist_job(job)
        return
    except Exception as exc:
        title = "Paper"
        with jobs_lock:
            if job.result and job.result.get("title"):
                title = job.result["title"]
            elif initial_state:
                title = initial_state.get("title") or initial_state.get("topic") or title
            job.status = "failed"
            job.error = str(exc)
            job.can_resume = bool(job.completed_node_ids or skip_ids)
            job.events.append({"t": time.time(), "stage": "failed", "message": str(exc)})
            notify_email = job.notify_email
            refund_uid = job.user_id
            refund_cost = job.cost_charged
            refund_jid = job.id
        if refund_uid and refund_cost and float(refund_cost) > 0:
            refund_for_paper(refund_uid, refund_jid, float(refund_cost))
            with jobs_lock:
                job.cost_charged = 0
        _persist_job(job)

        notify_job_finished(
            job_id=job_id,
            email=notify_email,
            status="failed",
            title=title,
            error=str(exc),
            resumed=resume,
        )
    finally:
        if job.user_id and job.topic:
            release_local_topic(job.user_id, job.topic, job_id)


def _load_audit_state(job_id: str, job: Job) -> dict:
    try:
        state, _meta = load_paper_state(job_id)
        return state
    except FileNotFoundError:
        if not job.md_path:
            raise HTTPException(404, "Saved paper state not found — re-run the workflow first.")
        raise HTTPException(
            404,
            "Saved paper state not found — re-run the full workflow to enable the audit report.",
        )


@app.get("/api/jobs/{job_id}/audit")
def get_job_audit(job_id: str, user: AuthUser = Depends(require_user)) -> dict:
    job = _get_job(job_id, user)
    if not job or job.status != "completed":
        raise HTTPException(400, "Audit is available after a completed paper run.")
    _assert_job_access(job, user)
    state = _load_audit_state(job_id, job)
    return build_paper_audit_report(state).to_dict()


@app.post("/api/jobs/{job_id}/audit/fix-flagged", response_model=JobResponse)
def start_fix_flagged(job_id: str, user: AuthUser = Depends(require_user)):
    job = _get_job(job_id, user)
    if not job or job.status != "completed":
        raise HTTPException(400, "Job must be completed before fixing flagged sections.")
    if not job.md_path:
        raise HTTPException(400, "No paper output for this job.")
    _assert_job_access(job, user)

    try:
        state, meta = load_paper_state(job_id)
    except FileNotFoundError:
        raise HTTPException(404, "Saved paper state not found — re-run the full workflow first.")

    fix_job_id = f"{job_id}-fix-{uuid.uuid4().hex[:6]}"
    fix_job = Job(id=fix_job_id, user_id=job.user_id)
    _put_job(fix_job)

    nodes = meta.get("nodes") or job.flow_nodes or []
    edges = meta.get("edges") or job.flow_edges or []

    thread = threading.Thread(
        target=_run_fix_flagged,
        args=(job_id, fix_job_id, state, meta, nodes, edges),
        daemon=True,
    )
    thread.start()
    return JobResponse(job_id=fix_job_id)


def _run_fix_flagged(
    parent_id: str,
    fix_job_id: str,
    state: dict,
    meta: dict,
    nodes: list[dict],
    edges: list[dict],
) -> None:
    parent = jobs[parent_id]
    fixjob = jobs[fix_job_id]

    def progress(stage: str, message: str, extra: dict) -> None:
        event = {"t": time.time(), "stage": stage, "message": message, **extra}
        with jobs_lock:
            fixjob.events.append(event)
            fixjob.status = stage

    try:
        with jobs_lock:
            fixjob.status = "running"
        t0 = time.perf_counter()
        result = fix_flagged_sections(state, progress=progress)
        elapsed = time.perf_counter() - t0
        persist_job_state(parent_id, result, meta, nodes, edges)

        md_path = pathlib.Path(parent.md_path)
        pdf_path = update_paper_files(result, md_path, template_id=parent.template_id)

        with jobs_lock:
            parent.revision += 1
            parent.result = {
                **(parent.result or {}),
                "domain": result.get("domain"),
                "title": result.get("title"),
                "turnitin_ready": result.get("turnitin_ready", False),
                "sections": len(result.get("sections_plan") or []),
                "revision": parent.revision,
                "section_titles": _section_titles(result, parent.node_section_map or {}),
            }
            parent.pdf_path = str(pdf_path)
            fixjob.status = "completed"
            fixjob.elapsed = elapsed
            fixjob.result = {**parent.result, "parent_job_id": parent_id, "fix_flagged": True}
            fixjob.md_path = str(md_path)
            fixjob.pdf_path = str(pdf_path)
            fixjob.events.append({
                "t": time.time(),
                "stage": "completed",
                "message": f"Flagged sections polished (revision {parent.revision})",
            })
        _persist_job(parent)
        _persist_job(fixjob)
    except Exception as exc:
        with jobs_lock:
            fixjob.status = "failed"
            fixjob.error = str(exc)


def _flow_node_summaries(flow_nodes: list) -> list[dict]:
    out = []
    for n in flow_nodes or []:
        data = n.get("data") or {}
        label = (
            data.get("title")
            or data.get("label")
            or data.get("topic")
            or n.get("type")
            or "Node"
        )
        out.append({
            "id": n.get("id"),
            "type": n.get("type"),
            "label": str(label)[:80],
        })
    return out


def _job_history_row(job: Job) -> dict:
    result = job.result or {}
    flow_nodes = job.flow_nodes or []
    return {
        "id": job.id,
        "status": job.status,
        "topic": job.topic,
        "title": result.get("title"),
        "started_at": job.started_at,
        "elapsed": job.elapsed,
        "error": job.error,
        "can_resume": bool(job.can_resume),
        "completed_nodes": len(job.completed_node_ids or []),
        "total_nodes": len(flow_nodes),
        "completed_node_ids": list(job.completed_node_ids or []),
        "flow_node_summaries": _flow_node_summaries(flow_nodes),
    }


def _job_history_from_row(row: dict) -> dict:
    result = row.get("result") or {}
    flow_nodes = row.get("flow_nodes") or []
    return {
        "id": row["id"],
        "status": row.get("status") or "queued",
        "topic": row.get("topic"),
        "title": result.get("title"),
        "started_at": row.get("started_at"),
        "updated_at": row.get("updated_at"),
        "elapsed": row.get("elapsed"),
        "error": row.get("error"),
        "can_resume": bool(row.get("can_resume")),
        "completed_nodes": len(row.get("completed_node_ids") or []),
        "total_nodes": len(flow_nodes),
        "completed_node_ids": list(row.get("completed_node_ids") or []),
        "flow_node_summaries": _flow_node_summaries(flow_nodes),
    }


@app.get("/api/jobs")
def list_jobs(user: AuthUser = Depends(require_user)) -> dict:
    """Recent executions — lets users return to in-progress or finished runs."""
    uid = None if user.id == "local-dev" else user.id
    seen: set[str] = set()
    rows: list[dict] = []

    with jobs_lock:
        mem_jobs = [
            j for j in jobs.values()
            if not uid or (j.user_id and j.user_id == uid)
        ]
        mem_jobs.sort(key=lambda j: j.started_at or "", reverse=True)
        for job in mem_jobs:
            if job.id in seen:
                continue
            seen.add(job.id)
            rows.append(_job_history_row(job))

    for row in list_user_jobs(uid, limit=30):
        jid = row.get("id")
        if not jid or jid in seen:
            continue
        seen.add(jid)
        rows.append(_job_history_from_row(row))

    rows.sort(
        key=lambda r: r.get("updated_at") or r.get("started_at") or "",
        reverse=True,
    )
    return {"jobs": rows[:30]}


@app.get("/api/jobs/{job_id}")
def get_job(job_id: str, user: AuthUser = Depends(require_user)) -> dict:
    job = _get_job(job_id, user)
    if not job:
        raise HTTPException(404, "Job not found")
    _assert_job_access(job, user)
    with jobs_lock:
        payload = {
            "id": job.id,
            "status": job.status,
            "events": job.events[-50:],
            "result": job.result,
            "error": job.error,
            "elapsed": job.elapsed,
            "template_id": job.template_id,
            "revision": job.revision,
            "node_section_map": job.node_section_map,
            "section_titles": (job.result or {}).get("section_titles") or [],
            "last_reedit": job.last_reedit,
            "completed_node_ids": job.completed_node_ids,
            "failed_node_id": job.failed_node_id,
            "can_resume": job.can_resume,
            "notify_email": job.notify_email,
            "topic": job.topic,
            "flow_nodes": job.flow_nodes or [],
            "flow_edges": job.flow_edges or [],
            "downloads": {
                "pdf": f"/api/jobs/{job_id}/download/pdf" if job.pdf_path else None,
                "md": f"/api/jobs/{job_id}/download/md" if job.md_path else None,
            },
        }
    payload["reedit_limits"] = _load_reedit_limits(job_id, job)
    return payload


@app.get("/api/jobs/{job_id}/preview")
def preview_job(
    job_id: str,
    template: str = "classic",
    layout: str = "single",
    highlights: bool = False,
    st: str | None = None,
    creds: HTTPAuthorizationCredentials | None = Depends(_scoped_bearer),
):
    from fastapi.responses import HTMLResponse

    user = resolve_scoped_user(
        creds, st, scope="job_preview", resource_id=job_id, extra=template,
    )
    job = _lookup_job(job_id)
    if not job or not job.md_path:
        raise HTTPException(404, "Preview not available")
    _assert_job_access(job, user)
    text = pathlib.Path(job.md_path).read_text(encoding="utf-8")
    moderate: list[str] | None = None
    severe: list[str] | None = None
    if highlights:
        try:
            state = _load_audit_state(job_id, job)
            report = build_paper_audit_report(state)
            moderate = report.highlights
            severe = report.severe_highlights
        except HTTPException:
            pass
    return HTMLResponse(
        render_preview_html(
            text, template, layout=layout, audit_highlights=moderate, audit_severe=severe,
        )
    )


@app.post("/api/jobs/{job_id}/export")
def export_with_template(job_id: str, req: ExportRequest, user: AuthUser = Depends(require_user)) -> dict:
    job = _get_job(job_id, user)
    if not job or not job.md_path:
        raise HTTPException(404, "Job not ready")
    _assert_job_access(job, user)
    md_path = pathlib.Path(job.md_path)

    paper = md_path.read_text(encoding="utf-8")
    pdf_path = md_path.with_name(f"{md_path.stem}-{req.template_id}.pdf")
    from export.render import save_pdf
    save_pdf(paper, pdf_path, template_id=req.template_id)

    with jobs_lock:
        job.pdf_path = str(pdf_path)
        job.template_id = req.template_id
    _persist_job(job)

    return {
        "template_id": req.template_id,
        "download": f"/api/jobs/{job_id}/download/pdf",
    }


@app.post("/api/jobs/{job_id}/reedit", response_model=JobResponse)
def start_reedit(job_id: str, req: ReeditRequest, user: AuthUser = Depends(require_user)):
    job = _get_job(job_id, user)
    if not job or job.status != "completed":
        raise HTTPException(400, "Job must be completed before re-editing a section.")
    if not job.md_path:
        raise HTTPException(400, "No paper output for this job.")
    _assert_job_access(job, user)

    try:
        state, meta = load_paper_state(job_id)
    except FileNotFoundError:
        raise HTTPException(404, "Saved paper state not found — re-run the full workflow first.")

    node = next((n for n in req.nodes if n.get("id") == req.node_id), None)
    if not node or node.get("type") != "section":
        raise HTTPException(400, "Select a Section node to re-edit.")

    stored = next((n for n in (job.flow_nodes or []) if n.get("id") == req.node_id), None)
    node = merge_reedit_section_node(stored, node)

    if req.mode not in _REEDIT_MODES:
        raise HTTPException(400, "Invalid re-edit mode.")
    mode = req.mode

    profile = (
        get_profile(user.id, user_jwt=user.access_token)
        if user.id != "local-dev"
        else None
    )
    is_admin = bool(profile) and is_admin_user(profile, user.email)

    with section_lock(job_id, req.node_id):
        usage = meta.get("reedit_usage") or {}
        if not is_admin:
            allowed, message, retry_after, _info = check_reedit_allowed(usage, req.node_id)
            if not allowed:
                raise HTTPException(
                    429,
                    message,
                    headers={"Retry-After": str(retry_after)},
                )
        meta["reedit_usage"] = record_reedit(usage, req.node_id)
        save_paper_state(job_id, state, meta)

    reedit_job_id = f"{job_id}-re-{uuid.uuid4().hex[:6]}"
    reedit_job = Job(id=reedit_job_id, user_id=job.user_id)
    _put_job(reedit_job)

    thread = threading.Thread(
        target=_run_reedit,
        args=(job_id, reedit_job_id, state, meta, node, req.nodes, req.edges, req.node_id),
        kwargs={"mode": mode},
        daemon=True,
    )
    thread.start()
    return JobResponse(job_id=reedit_job_id)


def _run_reedit(
    parent_id: str,
    reedit_job_id: str,
    state: dict,
    meta: dict,
    node: dict,
    nodes: list[dict],
    edges: list[dict],
    node_id: str,
    *,
    mode: str = "rewrite",
) -> None:
    parent = jobs[parent_id]
    rejob = jobs[reedit_job_id]
    node_map = dict(meta.get("node_section_map") or parent.node_section_map or {})

    def progress(stage: str, message: str, extra: dict) -> None:
        event = {"t": time.time(), "stage": stage, "message": message, **extra}
        with jobs_lock:
            rejob.events.append(event)
            rejob.status = stage

    data = node.get("data") or {}
    section_title = str(data.get("title") or data.get("label") or "Section").strip()
    sid = _find_section_id(node, node_map, state)
    before_content = ""
    if sid:
        before_content = str((state.get("section_contents") or {}).get(sid) or "")

    try:
        with jobs_lock:
            rejob.status = "running"
        t0 = time.perf_counter()
        result = reedit_section(state, node, node_map, mode=mode, progress=progress)
        elapsed = time.perf_counter() - t0
        meta["node_section_map"] = node_map
        persist_job_state(parent_id, result, meta, nodes, edges)

        md_path = pathlib.Path(parent.md_path)
        pdf_path = update_paper_files(result, md_path, template_id=parent.template_id)

        after_content = ""
        if sid:
            after_content = str((result.get("section_contents") or {}).get(sid) or "")

        last_reedit = {
            "node_id": node.get("id"),
            "section_id": sid,
            "title": section_title,
            "before": before_content,
            "after": after_content,
        }

        with jobs_lock:
            parent.revision += 1
            last_reedit["revision"] = parent.revision
            parent.last_reedit = last_reedit
            parent.node_section_map = node_map
            parent.flow_nodes = nodes
            parent.flow_edges = edges
            parent.result = {
                "domain": result.get("domain"),
                "title": result.get("title"),
                "turnitin_ready": result.get("turnitin_ready", False),
                "sections": len(result.get("sections_plan") or []),
                "revision": parent.revision,
                "section_titles": _section_titles(result, node_map),
                "last_reedit": last_reedit,
            }
            parent.pdf_path = str(pdf_path)
            rejob.status = "completed"
            rejob.elapsed = elapsed
            rejob.result = {**parent.result, "parent_job_id": parent_id, "reedited_node": node.get("id")}
            rejob.md_path = str(md_path)
            rejob.pdf_path = str(pdf_path)
            rejob.events.append({
                "t": time.time(),
                "stage": "completed",
                "message": f"Section re-edited (revision {parent.revision})",
            })
        _persist_job(parent)
        _persist_job(rejob)
    except Exception as exc:
        try:
            _state, meta_fresh = load_paper_state(parent_id)
            meta_fresh["reedit_usage"] = unrecord_reedit(
                meta_fresh.get("reedit_usage") or {}, node_id,
            )
            save_paper_state(parent_id, _state, meta_fresh)
        except Exception:
            log.warning("Could not roll back re-edit limit for job %s section %s", parent_id, node_id)
        with jobs_lock:
            rejob.status = "failed"
            rejob.error = str(exc)


@app.get("/api/jobs/{job_id}/events")
async def job_events(
    job_id: str,
    st: str | None = None,
    creds: HTTPAuthorizationCredentials | None = Depends(_scoped_bearer),
):
    """SSE stream of job progress."""
    from fastapi.responses import StreamingResponse

    user = resolve_scoped_user(creds, st, scope="job_events", resource_id=job_id)
    job = _get_job(job_id, user)
    if not job:
        raise HTTPException(404, "Job not found")
    _assert_job_access(job, user)

    async def stream():
        seen = 0
        while True:
            with jobs_lock:
                job = jobs.get(job_id)
                if not job:
                    yield "data: {\"error\":\"not found\"}\n\n"
                    break
                _touch_job_access(job_id)
                new_events = job.events[seen:]
                seen = len(job.events)
                status = job.status
                error = job.error
                result = job.result

            for ev in new_events:
                import json
                yield f"data: {json.dumps(ev)}\n\n"

            if status in ("completed", "failed", "paused"):
                import json
                payload = {"stage": status, "result": result, "error": error}
                yield f"data: {json.dumps(payload)}\n\n"
                break

            await asyncio.sleep(0.8)

    return StreamingResponse(stream(), media_type="text/event-stream")


@app.get("/api/jobs/{job_id}/download/{fmt}")
def download(
    job_id: str,
    fmt: str,
    template: str | None = None,
    st: str | None = None,
    creds: HTTPAuthorizationCredentials | None = Depends(_scoped_bearer),
):
    user = resolve_scoped_user(
        creds, st, scope="job_download", resource_id=job_id, extra=fmt,
    )
    job = _get_job(job_id, user)
    if not job:
        raise HTTPException(404, "Job not found")
    _assert_job_access(job, user)
    if fmt == "pdf" and template and job.md_path:
        path = str(pathlib.Path(job.md_path).with_name(
            f"{pathlib.Path(job.md_path).stem}-{template}.pdf"
        ))
    else:
        path = job.pdf_path if fmt == "pdf" else job.md_path
    if not path:
        raise HTTPException(404, "File not ready")
    p = pathlib.Path(path)
    if not p.exists():
        raise HTTPException(404, "File missing")
    media = "application/pdf" if fmt == "pdf" else "text/markdown"
    return FileResponse(p, media_type=media, filename=p.name)


if not UI_DIST.exists():
    @app.get("/")
    def ui_not_built():
        from fastapi.responses import HTMLResponse

        return HTMLResponse(
            """<!doctype html>
<html lang="en"><head><meta charset="utf-8"/>
<title>Paper Flow — UI not built</title>
<style>body{font-family:system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem;line-height:1.5}
code{background:#f3f4f6;padding:2px 6px;border-radius:4px}</style></head>
<body>
<h1>Backend is running — UI not built yet</h1>
<p>Build the frontend, then refresh this page:</p>
<pre><code>cd ui && npm install && npm run build</code></pre>
<p>Or run the dev UI (hot reload) in a second terminal:</p>
<pre><code>cd ui && npm run dev</code></pre>
<p>Then open <a href="http://localhost:5173">http://localhost:5173</a></p>
<p>API health: <a href="/api/health">/api/health</a></p>
</body></html>"""
        )

if UI_DIST.exists():
    app.mount("/", StaticFiles(directory=UI_DIST, html=True), name="ui")


def main() -> None:
    import uvicorn
    uvicorn.run("server:app", host="0.0.0.0", port=8765, reload=True)


if __name__ == "__main__":
    main()
