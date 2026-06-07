"""Server-side workflow validation — do not trust client graph shape alone."""

from __future__ import annotations

from core.config import settings
from core.topics import display_topic, normalize_topic

MIN_TARGET_WORDS = 200
MAX_TARGET_WORDS = 5000
MAX_FIGURE_PROMPT_CHARS = 4000
MAX_PURPOSE_CHARS = 8000


def extract_topic(nodes: list[dict]) -> str:
    for n in nodes:
        if n.get("type") == "topic":
            data = n.get("data") or {}
            raw = str(data.get("topic") or data.get("label") or "")
            if normalize_topic(raw):
                return display_topic(raw)
    return display_topic("")


def sanitize_section_data(data: dict) -> dict:
    out = dict(data)
    try:
        words = int(out.get("targetWords") or 500)
    except (TypeError, ValueError):
        words = 500
    out["targetWords"] = max(MIN_TARGET_WORDS, min(MAX_TARGET_WORDS, words))
    fp = str(out.get("figurePrompt") or "").strip()
    out["figurePrompt"] = fp[:MAX_FIGURE_PROMPT_CHARS]
    purpose = str(out.get("purpose") or out.get("topic") or "").strip()
    out["purpose"] = purpose[:MAX_PURPOSE_CHARS]
    out["includeFigure"] = bool(out.get("includeFigure", False))
    return out


def validate_flow_for_run(nodes: list[dict], edges: list[dict]) -> str:
    """Return canonical topic or raise ValueError."""
    if not nodes:
        raise ValueError("Add at least one node to the canvas.")

    topic = extract_topic(nodes)
    if not normalize_topic(topic):
        raise ValueError("Enter a research topic in the Topic node before running.")

    types = {str(n.get("type") or "") for n in nodes}
    if "topic" not in types:
        raise ValueError("Workflow must include a Research Topic node.")

    if settings.enable_originality_polish and "originality" not in types:
        raise ValueError(
            "Workflow must include a Uniqueness Pass node — similarity removal cannot be skipped."
        )

    if not edges and len(nodes) > 1:
        raise ValueError("Connect your workflow nodes left → right before running.")

    return topic


def merge_reedit_section_node(stored: dict | None, client: dict) -> dict:
    """Prefer stored job node; overlay only editable section fields from client."""
    if not stored or stored.get("type") != "section":
        return client
    node = dict(stored)
    data = sanitize_section_data(dict(node.get("data") or {}))
    client_data = (client.get("data") or {}) if client.get("type") == "section" else {}
    for key in ("purpose", "title", "label", "targetWords", "includeFigure", "figurePrompt"):
        if key in client_data:
            data[key] = client_data[key]
    node["data"] = sanitize_section_data(data)
    return node
