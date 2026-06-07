"""Pre-submission audit — scores, checklist, and highlight terms for the UI."""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field

from writing.bibliography import Work
from writing.originality import audit_full_paper, audit_section
from core.sections import SectionSpec, plan_from_state
from core.state import PaperState

_ISSUE_WEIGHTS: dict[str, int] = {
    "template phrase": 8,
    "lifted phrase": 15,
    "title wording": 14,
    "near-citation overlap": 14,
    "repetitive sentence": 10,
    "overused word": 6,
    "repeated block": 12,
    "repeated phrase": 12,
    "Latinate": 8,
    "sentence length": 10,
    "transition-word": 10,
    "listicle": 10,
}

_QUOTED = re.compile(r'"([^"]{4,120})"')
_CITE_TOKEN = re.compile(r"\([^)]{3,80}\)")


@dataclass
class SectionAudit:
    id: str
    title: str
    score: int
    passed: bool
    issues: list[str] = field(default_factory=list)
    highlights: list[str] = field(default_factory=list)
    severe_highlights: list[str] = field(default_factory=list)


@dataclass
class ChecklistItem:
    id: str
    label: str
    passed: bool
    detail: str


@dataclass
class PaperAuditReport:
    ready: bool
    score: int
    section_count: int
    passed_sections: int
    sections: list[SectionAudit]
    abstract: SectionAudit | None
    checklist: list[ChecklistItem]
    highlights: list[str]
    severe_highlights: list[str]
    turnitin_ready: bool

    def to_dict(self) -> dict:
        return asdict(self)


def _issue_weight(issue: str) -> int:
    low = issue.lower()
    for prefix, weight in _ISSUE_WEIGHTS.items():
        if prefix in low:
            return weight
    return 5


def compute_score(issues: list[str]) -> int:
    if not issues:
        return 100
    penalty = sum(_issue_weight(i) for i in issues)
    return max(0, min(100, 100 - penalty))


def extract_highlight_terms(issues: list[str]) -> tuple[list[str], list[str]]:
    """Return (moderate, severe) highlight phrases parsed from issue messages."""
    moderate: list[str] = []
    severe: list[str] = []
    for issue in issues:
        quoted = _QUOTED.findall(issue)
        if not quoted:
            continue
        low = issue.lower()
        bucket = severe if any(
            k in low for k in ("lifted phrase", "title wording", "near-citation", "repeated phrase")
        ) else moderate
        for term in quoted:
            term = term.strip()
            if len(term) >= 4:
                bucket.append(term)
    return _dedupe(moderate), _dedupe(severe)


def _dedupe(items: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for item in items:
        key = item.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(item)
    return out


def _coerce_sources(raw: list | None) -> list[Work]:
    out: list[Work] = []
    for item in raw or []:
        if isinstance(item, Work):
            out.append(item)
        elif isinstance(item, dict):
            out.append(Work(
                authors=item.get("authors") or [],
                year=item.get("year"),
                title=item.get("title") or "Untitled",
                venue=item.get("venue"),
                doi=item.get("doi"),
                suffix=item.get("suffix") or "",
            ))
    return out


def check_citation_integrity(state: PaperState) -> tuple[bool, list[str]]:
    """Verify in-text tokens match bibliography sources."""
    sources = _coerce_sources(state.get("sources"))
    if not sources:
        return True, []

    allowed = {w.in_text() for w in sources}
    issues: list[str] = []
    body_parts: list[str] = []
    for text in (state.get("section_contents") or {}).values():
        if text:
            body_parts.append(str(text))
    if abstract := state.get("abstract"):
        body_parts.append(str(abstract))
    body = "\n".join(body_parts)

    found = _CITE_TOKEN.findall(body)
    unknown = []
    for token in found:
        if token in allowed:
            continue
        if any(a in token for a in allowed):
            continue
        unknown.append(token)
    if unknown:
        issues.append(f"Unknown citation token(s): {', '.join(unknown[:4])}")

    if sources and not (state.get("references") or "").strip():
        issues.append("Bibliography section is empty but sources were fetched.")

    return not issues, issues


def _audit_block(
    block_id: str,
    title: str,
    text: str,
    sources: list[Work],
    registry: set[str] | None,
) -> SectionAudit:
    report = audit_section(text, sources, phrase_registry=registry)
    moderate, severe = extract_highlight_terms(report.issues)
    return SectionAudit(
        id=block_id,
        title=title,
        score=compute_score(report.issues),
        passed=report.ok,
        issues=report.issues,
        highlights=moderate,
        severe_highlights=severe,
    )


def build_submission_checklist(
    state: PaperState,
    sections: list[SectionAudit],
    abstract: SectionAudit | None,
    *,
    turnitin_ready: bool,
) -> list[ChecklistItem]:
    items: list[ChecklistItem] = []
    all_pass = all(s.passed for s in sections) and (abstract.passed if abstract else True)
    items.append(ChecklistItem(
        id="originality_guards",
        label="All sections pass similarity & AI guards",
        passed=all_pass,
        detail="No template phrases, source overlap, or rhythm flags" if all_pass
        else "Some sections still have guard violations — see audit report",
    ))
    items.append(ChecklistItem(
        id="turnitin_ready",
        label="Paper marked Turnitin-ready",
        passed=turnitin_ready,
        detail="Uniqueness pass completed with no remaining guard failures"
        if turnitin_ready else "Run Fix all flagged or Remove AI on failing sections",
    ))

    cite_ok, cite_issues = check_citation_integrity(state)
    items.append(ChecklistItem(
        id="citations",
        label="Citation tokens match bibliography",
        passed=cite_ok,
        detail="All in-text citations match fetched sources" if cite_ok
        else "; ".join(cite_issues),
    ))

    has_abstract = bool((state.get("abstract") or "").strip())
    abstract_ok = abstract.passed if abstract else has_abstract
    items.append(ChecklistItem(
        id="abstract",
        label="Abstract present and clean",
        passed=bool(has_abstract and abstract_ok),
        detail="Abstract written and passes guards"
        if has_abstract and abstract_ok
        else "Missing abstract or guard issues in abstract",
    ))

    word_count = sum(len(str(t).split()) for t in (state.get("section_contents") or {}).values())
    word_ok = word_count >= 400
    items.append(ChecklistItem(
        id="length",
        label="Body meets minimum length",
        passed=word_ok,
        detail=f"{word_count:,} words in body sections"
        if word_ok else f"Only {word_count:,} words — consider expanding sections",
    ))

    items.append(ChecklistItem(
        id="turnitin_settings",
        label="Turnitin upload reminder",
        passed=True,
        detail="Exclude bibliography & quotes in Turnitin if your institution allows it",
    ))
    return items


def build_paper_audit_report(state: PaperState) -> PaperAuditReport:
    sources = _coerce_sources(state.get("sources"))
    contents: dict = state.get("section_contents") or {}
    plan: list[SectionSpec] = plan_from_state(state)
    ordered_ids = [s.id for s in plan]

    registry: set[str] = set()
    section_audits: list[SectionAudit] = []

    for spec in plan:
        text = contents.get(spec.id)
        if not text:
            section_audits.append(SectionAudit(
                id=spec.id,
                title=spec.title,
                score=0,
                passed=False,
                issues=["Section has no content"],
            ))
            continue
        block = _audit_block(spec.id, spec.title, text, sources, registry)
        section_audits.append(block)
        from writing.uniqueness import build_phrase_registry
        registry |= build_phrase_registry(text)

    abstract_audit: SectionAudit | None = None
    abstract_text = state.get("abstract")
    if abstract_text:
        abstract_audit = _audit_block("abstract", "Abstract", str(abstract_text), sources, registry)

    full = audit_full_paper(contents, abstract_text, sources, ordered_ids=ordered_ids)
    scores = [s.score for s in section_audits]
    if abstract_audit:
        scores.append(abstract_audit.score)
    paper_score = round(sum(scores) / len(scores)) if scores else 0
    passed_sections = sum(1 for s in section_audits if s.passed)

    all_highlights: list[str] = []
    all_severe: list[str] = []
    for s in section_audits:
        all_highlights.extend(s.highlights)
        all_severe.extend(s.severe_highlights)
    if abstract_audit:
        all_highlights.extend(abstract_audit.highlights)
        all_severe.extend(abstract_audit.severe_highlights)

    turnitin_ready = bool(state.get("turnitin_ready")) and full.ok
    checklist = build_submission_checklist(
        state, section_audits, abstract_audit, turnitin_ready=turnitin_ready,
    )

    return PaperAuditReport(
        ready=full.ok,
        score=paper_score,
        section_count=len(section_audits),
        passed_sections=passed_sections,
        sections=section_audits,
        abstract=abstract_audit,
        checklist=checklist,
        highlights=_dedupe(all_highlights),
        severe_highlights=_dedupe(all_severe),
        turnitin_ready=turnitin_ready,
    )
