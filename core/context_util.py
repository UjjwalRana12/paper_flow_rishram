"""Context compression — smaller prompts, same coherence, lower cost/latency."""

from __future__ import annotations


def truncate_text(text: str, max_chars: int, *, label: str = "") -> str:
    if not text or len(text) <= max_chars:
        return text
    head = max_chars // 3
    tail = max_chars - head - 5
    prefix = f"[{label} truncated] " if label else ""
    return f"{prefix}{text[:head].rstrip()} … {text[-tail:].lstrip()}"


def compact_section_excerpt(text: str, max_chars: int) -> str:
    """Keep the opening hook + closing argument of a prior section."""
    if len(text) <= max_chars:
        return text
    half = max_chars // 2
    return f"{text[:half].rstrip()} … {text[-half:].lstrip()}"
