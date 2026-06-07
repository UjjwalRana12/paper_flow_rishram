"""Topic normalization for duplicate-paper guards."""

from __future__ import annotations

import re


def normalize_topic(topic: str) -> str:
    """Case-insensitive, collapsed whitespace key for one-paper-per-topic checks."""
    return re.sub(r"\s+", " ", (topic or "").strip().casefold())


def display_topic(topic: str, *, fallback: str = "Untitled research paper") -> str:
    cleaned = re.sub(r"\s+", " ", (topic or "").strip())
    return cleaned or fallback
