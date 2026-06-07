"""Paper author metadata from the topic node."""

from __future__ import annotations

MAX_AUTHORS = 6


def parse_authors(data: dict) -> list[dict[str, str]]:
    """Normalize author rows from topic node data (max 6)."""
    raw = data.get("authors")
    out: list[dict[str, str]] = []
    if isinstance(raw, list):
        for item in raw[:MAX_AUTHORS]:
            if not isinstance(item, dict):
                continue
            name = str(item.get("name") or "").strip()
            email = str(item.get("email") or "").strip()
            if name or email:
                out.append({"name": name, "email": email})
        return out

    # Legacy single-field fallback
    name = str(data.get("authorName") or "").strip()
    email = str(data.get("authorEmail") or "").strip()
    if name or email:
        out.append({"name": name, "email": email})
    return out


def format_authors_markdown(authors: list[dict[str, str]] | None) -> list[str]:
    """Lines to insert under the title in final_paper."""
    if not authors:
        return []
    lines: list[str] = []
    for author in authors:
        name = (author.get("name") or "").strip()
        email = (author.get("email") or "").strip()
        if name and email:
            lines.append(f"**{name}** — {email}")
        elif name:
            lines.append(f"**{name}**")
        elif email:
            lines.append(email)
    return lines + [""] if lines else []
