"""Markdown helpers for paper assembly."""

from __future__ import annotations

import re


def _normalize_heading(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip().lower())


def strip_leading_section_heading(text: str, title: str) -> str:
    """Remove a duplicate section title if the writer included it in the body."""
    text = text.strip()
    if not text or not title.strip():
        return text

    norm_title = _normalize_heading(title)
    match = re.match(r"^(#{1,6})\s+(.+?)(?:\n+|$)", text, re.IGNORECASE)
    if match:
        heading = _normalize_heading(match.group(2))
        if heading == norm_title or heading.startswith(norm_title) or norm_title.startswith(heading):
            return text[match.end() :].lstrip()

    escaped = re.escape(title.strip())
    text = re.sub(rf"^#+\s*{escaped}\s*\n+", "", text, count=1, flags=re.IGNORECASE)
    return text.strip()
