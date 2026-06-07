"""Standalone configuration for the research-paper writer."""

import os
from dataclasses import dataclass

from dotenv import load_dotenv

from core.paths import ROOT

_ENV_PATH = ROOT / ".env"
load_dotenv(_ENV_PATH)


def _resolve_supabase_keys() -> tuple[str | None, str | None]:
    anon = (
        os.getenv("SUPABASE_ANON_KEY")
        or os.getenv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")
        or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY")
        or None
    )
    service = os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("SUPABASE_KEY") or None
    if service and (
        service.startswith("sb_publishable_")
        or service.startswith("sb_anon_")
        or (anon and service == anon)
    ):
        service = None
    return service, anon


@dataclass(frozen=True)
class Settings:
    api_key: str | None
    base_url: str
    model: str
    writer_model: str
    judge_model: str | None
    humanize_model: str | None
    temperature: float
    revision_rounds: int
    max_sources: int
    crossref_mailto: str
    enable_images: bool
    image_model: str
    enable_originality_polish: bool
    originality_rounds: int
    originality_cert_rounds: int
    turnitin_strict: bool
    # Performance / cost optimisations (quality preserved via deterministic guards).
    fast_review: bool
    humanize_only_if_needed: bool
    context_chars_per_section: int
    abstract_context_chars: int
    quality_mode: bool
    # Notifications
    app_base_url: str
    notify_webhook_url: str | None
    notify_default_email: str | None
    smtp_host: str | None
    smtp_port: int
    smtp_user: str | None
    smtp_password: str | None
    smtp_from: str | None
    smtp_use_tls: bool
    # Supabase (Paper Flow only — separate from allo_backend)
    supabase_url: str | None
    supabase_service_key: str | None
    supabase_anon_key: str | None
    auth_required: bool
    paper_cost_inr: float
    admin_emails: frozenset[str]
    referee_discount_percent: int
    referee_discount_amount: float
    referrer_bonus_inr: float
    voucher_discount_percent: int
    voucher_discount_amount: float
    short_token_download_ttl_seconds: int
    short_token_events_ttl_seconds: int
    razorpay_key_id: str | None
    razorpay_key_secret: str | None
    razorpay_default_topup_inr: float
    reedit_cooldown_seconds: int
    reedit_max_per_section: int
    reedit_window_seconds: int
    max_concurrent_runs: int

    @property
    def use_openrouter(self) -> bool:
        return bool(os.getenv("OPENROUTER_API_KEY"))

    @property
    def notifications_enabled(self) -> bool:
        return bool(
            self.notify_webhook_url
            or self.smtp_host
            or self.notify_default_email
        )


def _quality_default(env_key: str, quality_val: str, fast_val: str) -> str:
    """When QUALITY_MODE=true, prefer thorough settings."""
    if os.getenv("QUALITY_MODE", "true").lower() in ("1", "true", "yes"):
        return os.getenv(env_key, quality_val)
    return os.getenv(env_key, fast_val)


_service_key, _anon_key = _resolve_supabase_keys()

settings = Settings(
    api_key=os.getenv("OPENROUTER_API_KEY") or os.getenv("OPENAI_API_KEY"),
    base_url=os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"),
    model=os.getenv("RESEARCH_MODEL", "anthropic/claude-sonnet-4.5"),
    writer_model=os.getenv(
        "WRITER_MODEL",
        os.getenv("RESEARCH_MODEL", "anthropic/claude-sonnet-4.5"),
    ),
    judge_model=os.getenv("JUDGE_MODEL") or None,
    humanize_model=os.getenv("HUMANIZE_MODEL") or None,
    temperature=float(os.getenv("RESEARCH_TEMPERATURE", "0.45")),
    revision_rounds=int(_quality_default("REVISION_ROUNDS", "4", "2")),
    max_sources=int(_quality_default("MAX_SOURCES", "14", "10")),
    crossref_mailto=os.getenv("CROSSREF_MAILTO", "research-bot@example.com"),
    enable_images=os.getenv("ENABLE_IMAGES", "true").lower() in ("1", "true", "yes"),
    image_model=os.getenv("IMAGE_MODEL", "google/gemini-2.5-flash-image-preview"),
    enable_originality_polish=os.getenv("ENABLE_ORIGINALITY_POLISH", "true").lower()
    in ("1", "true", "yes"),
    originality_rounds=int(_quality_default("ORIGINALITY_ROUNDS", "3", "2")),
    originality_cert_rounds=int(_quality_default("ORIGINALITY_CERT_ROUNDS", "2", "1")),
    turnitin_strict=os.getenv("TURNITIN_STRICT", "true").lower() in ("1", "true", "yes"),
    quality_mode=os.getenv("QUALITY_MODE", "true").lower() in ("1", "true", "yes"),
    fast_review=(
        False
        if os.getenv("QUALITY_MODE", "true").lower() in ("1", "true", "yes")
        and os.getenv("FAST_REVIEW") is None
        else os.getenv("FAST_REVIEW", "true").lower() in ("1", "true", "yes")
    ),
    humanize_only_if_needed=(
        False
        if os.getenv("QUALITY_MODE", "true").lower() in ("1", "true", "yes")
        and os.getenv("HUMANIZE_ONLY_IF_NEEDED") is None
        else os.getenv("HUMANIZE_ONLY_IF_NEEDED", "true").lower() in ("1", "true", "yes")
    ),
    context_chars_per_section=int(_quality_default("CONTEXT_CHARS_PER_SECTION", "2400", "1800")),
    abstract_context_chars=int(_quality_default("ABSTRACT_CONTEXT_CHARS", "16000", "12000")),
    app_base_url=os.getenv("APP_BASE_URL", "http://localhost:8765"),
    notify_webhook_url=os.getenv("NOTIFY_WEBHOOK_URL") or os.getenv("EMAIL_WEBHOOK_URL") or None,
    notify_default_email=os.getenv("NOTIFY_DEFAULT_EMAIL") or None,
    smtp_host=os.getenv("SMTP_HOST") or None,
    smtp_port=int(os.getenv("SMTP_PORT", "587")),
    smtp_user=os.getenv("SMTP_USER") or None,
    smtp_password=os.getenv("SMTP_PASSWORD") or None,
    smtp_from=os.getenv("SMTP_FROM") or os.getenv("SMTP_USER") or None,
    smtp_use_tls=os.getenv("SMTP_USE_TLS", "true").lower() in ("1", "true", "yes"),
    supabase_url=(
        os.getenv("SUPABASE_URL")
        or os.getenv("NEXT_PUBLIC_SUPABASE_URL")
        or None
    ),
    supabase_service_key=_service_key,
    supabase_anon_key=_anon_key,
    auth_required=os.getenv("AUTH_REQUIRED", "true").lower() in ("1", "true", "yes"),
    paper_cost_inr=float(os.getenv("PAPER_COST_INR", "1500")),
    admin_emails=frozenset(
        e.strip().lower()
        for e in (os.getenv("ADMIN_EMAILS") or "").split(",")
        if e.strip()
    ),
    referee_discount_percent=int(os.getenv("REFEREE_DISCOUNT_PERCENT", "15")),
    referee_discount_amount=float(os.getenv("REFEREE_DISCOUNT_AMOUNT", "0")),
    referrer_bonus_inr=float(os.getenv("REFERRER_BONUS_INR", "200")),
    voucher_discount_percent=int(os.getenv("VOUCHER_DISCOUNT_PERCENT", "20")),
    voucher_discount_amount=float(os.getenv("VOUCHER_DISCOUNT_AMOUNT", "0")),
    short_token_download_ttl_seconds=int(os.getenv("SHORT_TOKEN_DOWNLOAD_TTL", "300")),
    short_token_events_ttl_seconds=int(os.getenv("SHORT_TOKEN_EVENTS_TTL", "7200")),
    razorpay_key_id=os.getenv("RAZORPAY_KEY_ID") or os.getenv("VITE_RAZORPAY_KEY_ID") or None,
    razorpay_key_secret=os.getenv("RAZORPAY_KEY_SECRET") or None,
    razorpay_default_topup_inr=float(os.getenv("RAZORPAY_DEFAULT_TOPUP_INR", "1")),
    reedit_cooldown_seconds=int(os.getenv("REEDIT_COOLDOWN_SECONDS", "300")),
    reedit_max_per_section=int(os.getenv("REEDIT_MAX_PER_SECTION", "6")),
    reedit_window_seconds=int(os.getenv("REEDIT_WINDOW_SECONDS", "86400")),
    max_concurrent_runs=int(os.getenv("MAX_CONCURRENT_RUNS", "5")),
)
