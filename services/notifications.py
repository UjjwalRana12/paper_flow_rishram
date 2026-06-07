"""Job completion notifications — webhook and optional SMTP."""

from __future__ import annotations

import logging
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

import requests

from core.config import settings

log = logging.getLogger(__name__)


def _build_payload(
    *,
    job_id: str,
    email: str | None,
    status: str,
    title: str,
    elapsed: float | None,
    error: str | None,
    resumed: bool = False,
) -> dict:
    base = settings.app_base_url.rstrip("/")
    return {
        "event": f"job.{status}",
        "job_id": job_id,
        "email": email,
        "title": title,
        "status": status,
        "elapsed_seconds": elapsed,
        "preview_url": f"{base}/api/papers/{job_id}/preview",
        "review_url": f"{base}/?job={job_id}",
        "error": error,
        "resumed": resumed,
    }


def _send_webhook(payload: dict) -> None:
    url = settings.notify_webhook_url
    if not url:
        return
    try:
        resp = requests.post(
            url,
            json=payload,
            headers={"Content-Type": "application/json"},
            timeout=20,
        )
        resp.raise_for_status()
        log.info("Webhook notification sent for job %s", payload.get("job_id"))
    except Exception as exc:
        log.warning("Webhook notification failed: %s", exc)


def _send_smtp(email: str, subject: str, body_text: str, body_html: str) -> None:
    if not settings.smtp_host or not settings.smtp_from:
        return
    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = settings.smtp_from
    msg["To"] = email
    msg.attach(MIMEText(body_text, "plain"))
    msg.attach(MIMEText(body_html, "html"))

    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as server:
            if settings.smtp_use_tls:
                server.starttls()
            if settings.smtp_user and settings.smtp_password:
                server.login(settings.smtp_user, settings.smtp_password)
            server.sendmail(settings.smtp_from, [email], msg.as_string())
        log.info("SMTP notification sent to %s", email)
    except Exception as exc:
        log.warning("SMTP notification failed: %s", exc)


def notify_job_finished(
    *,
    job_id: str,
    email: str | None,
    status: str,
    title: str,
    elapsed: float | None = None,
    error: str | None = None,
    resumed: bool = False,
) -> dict:
    """Fire webhook and/or email when a job completes or fails."""
    payload = _build_payload(
        job_id=job_id,
        email=email,
        status=status,
        title=title,
        elapsed=elapsed,
        error=error,
        resumed=resumed,
    )

    _send_webhook(payload)

    recipient = email or settings.notify_default_email
    if recipient:
        if status == "completed":
            subject = f"Paper ready: {title[:80]}"
            text = (
                f"Your research paper is ready.\n\n"
                f"Title: {title}\n"
                f"Job: {job_id}\n"
                f"Review: {payload['review_url']}\n"
                f"Preview: {payload['preview_url']}\n"
            )
            html = (
                f"<p>Your research paper <strong>{title}</strong> is ready.</p>"
                f"<p><a href=\"{payload['review_url']}\">Review &amp; print</a> · "
                f"<a href=\"{payload['preview_url']}\">Preview</a></p>"
            )
        else:
            subject = f"Paper run failed: {title[:80]}"
            text = f"Run failed for: {title}\n\nError: {error}\n\nResume: {payload['review_url']}\n"
            html = f"<p>Run failed for <strong>{title}</strong>.</p><p>{error}</p>"

        _send_smtp(recipient, subject, text, html)

    return payload
