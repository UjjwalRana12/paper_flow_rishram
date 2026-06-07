"""Dynamic section planning — domain-aware paper structure.

The outline agent designs sections per topic (architecture, CS, medicine, etc.)
instead of forcing a fixed IMRaD template.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field


@dataclass(frozen=True)
class SectionSpec:
    id: str
    title: str
    purpose: str
    target_words: int = 500
    include_figure: bool = False
    figure_prompt: str = ""

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "title": self.title,
            "purpose": self.purpose,
            "target_words": self.target_words,
            "include_figure": self.include_figure,
            "figure_prompt": self.figure_prompt,
        }

    @classmethod
    def from_dict(cls, raw: dict) -> SectionSpec:
        sid = _slugify_id(raw.get("id") or raw.get("title") or "section")
        return cls(
            id=sid,
            title=str(raw.get("title") or sid.replace("_", " ").title()).strip(),
            purpose=str(raw.get("purpose") or "").strip(),
            target_words=max(200, min(1200, int(raw.get("target_words") or 500))),
            include_figure=bool(raw.get("include_figure", False)),
            figure_prompt=str(raw.get("figure_prompt") or "").strip(),
        )


def _slugify_id(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")
    return slug[:48] or "section"


def default_imrad_plan() -> list[SectionSpec]:
    """Fallback when the outline model returns unstructured text."""
    return [
        SectionSpec("introduction", "Introduction", "Motivate the problem and state the thesis.", 600),
        SectionSpec("related_work", "Related Work", "Survey prior work and identify the gap.", 550),
        SectionSpec("methodology", "Methodology", "Explain the approach or framework.", 550, True),
        SectionSpec("results", "Results", "Present findings, analysis, or design outcomes.", 550, True),
        SectionSpec("discussion", "Discussion", "Interpret results and limitations.", 500),
        SectionSpec("conclusion", "Conclusion", "Summarise contributions and future work.", 400),
    ]


def parse_outline_response(text: str, fallback_title: str) -> dict:
    """Parse structured JSON (preferred) or legacy TITLE/OUTLINE text."""
    text = text.strip()
    payload = _extract_json(text)

    if payload:
        title = str(payload.get("title") or fallback_title).strip() or fallback_title
        domain = str(payload.get("domain") or "interdisciplinary").strip()
        paper_type = str(payload.get("paper_type") or "research article").strip()
        thesis = str(payload.get("thesis") or "").strip()
        unique_angle = str(payload.get("unique_angle") or "").strip()
        writing_voice = str(payload.get("writing_voice") or "").strip()

        raw_sections = payload.get("sections") or []
        plan: list[SectionSpec] = []
        seen: set[str] = set()
        for item in raw_sections:
            if not isinstance(item, dict):
                continue
            spec = SectionSpec.from_dict(item)
            if spec.id in seen:
                spec = SectionSpec.from_dict({**item, "id": f"{spec.id}_{len(seen)}"})
            seen.add(spec.id)
            plan.append(spec)

        if not plan:
            plan = default_imrad_plan()

        outline_lines = [
            f"Domain: {domain}",
            f"Paper type: {paper_type}",
        ]
        if thesis:
            outline_lines.append(f"Thesis: {thesis}")
        if unique_angle:
            outline_lines.append(f"Unique angle: {unique_angle}")
        if writing_voice:
            outline_lines.append(f"Writing voice: {writing_voice}")
        outline_lines.append("")
        outline_lines.append("Sections:")
        for s in plan:
            outline_lines.append(f"- {s.title}: {s.purpose}")

        return {
            "title": title,
            "domain": domain,
            "paper_type": paper_type,
            "thesis": thesis,
            "unique_angle": unique_angle,
            "writing_voice": writing_voice,
            "sections_plan": [s.to_dict() for s in plan],
            "outline": "\n".join(outline_lines),
        }

    return _parse_legacy_text(text, fallback_title)


def _extract_json(text: str) -> dict | None:
    # Fenced ```json block
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    if fence:
        try:
            return json.loads(fence.group(1))
        except json.JSONDecodeError:
            pass

    # Raw JSON object
    brace = re.search(r"\{.*\}", text, re.DOTALL)
    if brace:
        try:
            return json.loads(brace.group(0))
        except json.JSONDecodeError:
            pass
    return None


def _parse_legacy_text(text: str, fallback_title: str) -> dict:
    title = fallback_title
    lines = text.splitlines()
    body = text
    if lines and lines[0].upper().startswith("TITLE:"):
        title = lines[0].split(":", 1)[1].strip() or fallback_title
        body = "\n".join(lines[1:]).strip()
        if body.upper().startswith("OUTLINE:"):
            body = body.split(":", 1)[1].strip()

    plan = default_imrad_plan()
    return {
        "title": title,
        "domain": "general",
        "paper_type": "research article",
        "thesis": "",
        "unique_angle": "",
        "writing_voice": "",
        "sections_plan": [s.to_dict() for s in plan],
        "outline": body,
    }


def plan_from_state(state: dict) -> list[SectionSpec]:
    raw = state.get("sections_plan") or []
    return [SectionSpec.from_dict(item) for item in raw if isinstance(item, dict)]


def ordered_section_text(state: dict) -> list[tuple[str, str, str]]:
    """Return (id, title, text) for every written body section in plan order."""
    contents: dict = state.get("section_contents") or {}
    out: list[tuple[str, str, str]] = []
    for spec in plan_from_state(state):
        text = contents.get(spec.id)
        if text:
            out.append((spec.id, spec.title, text))
    return out
