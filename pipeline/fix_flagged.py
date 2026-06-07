"""Fix all sections that fail pre-submission originality guards."""

from __future__ import annotations

from typing import Callable

from agents.originality_agent import OriginalityAgent
from core.config import settings
from core.llm import build_writer_llm
from .graph import compile_paper
from core.sections import plan_from_state
from core.state import PaperState
from writing.audit_report import build_paper_audit_report
from writing.originality import audit_full_paper, failing_section_ids
from writing.uniqueness import build_phrase_registry

ProgressFn = Callable[[str, str, dict], None]


def _emit(progress: ProgressFn | None, stage: str, message: str, extra: dict | None = None) -> None:
    if progress:
        progress(stage, message, extra or {})


def fix_flagged_sections(
    state: PaperState,
    *,
    progress: ProgressFn | None = None,
) -> PaperState:
    """Polish every section (and abstract) that fails audit guards."""
    report = build_paper_audit_report(state)
    if report.ready:
        _emit(progress, "fix_flagged", "All sections already pass guards", {})
        return state

    if not settings.api_key:
        raise RuntimeError("API key required to fix flagged sections.")

    agent = OriginalityAgent(llm=build_writer_llm())
    sources = state.get("sources") or []
    contents = dict(state.get("section_contents") or {})
    registry: set[str] = set(state.get("phrase_registry") or [])
    plan = plan_from_state(state)
    ordered_ids = [s.id for s in plan]

    failing = {s.id for s in report.sections if not s.passed}
    if report.abstract and not report.abstract.passed:
        failing.add("abstract")

    for spec in plan:
        if spec.id not in failing:
            continue
        text = contents.get(spec.id)
        if not text:
            continue
        _emit(progress, "fix_flagged", f"Polishing: {spec.title}", {"section_id": spec.id})
        polished, registry = agent.polish_section(
            spec.title, text, sources=sources, registry=registry,
        )
        contents[spec.id] = polished

    abstract_out = state.get("abstract")
    if "abstract" in failing and abstract_out:
        _emit(progress, "fix_flagged", "Polishing: Abstract", {"section_id": "abstract"})
        abstract_out, registry = agent.polish_section(
            "Abstract", str(abstract_out), sources=sources, registry=registry,
        )

    # Extra certification on anything still failing
    for _ in range(settings.originality_cert_rounds):
        full = audit_full_paper(contents, abstract_out, sources, ordered_ids=ordered_ids)
        if full.ok:
            break
        still = failing_section_ids(full.issues)
        if not still:
            break
        for spec in plan:
            if spec.id not in still:
                continue
            text = contents.get(spec.id)
            if not text:
                continue
            _emit(progress, "fix_flagged", f"Re-polishing: {spec.title}", {"section_id": spec.id})
            polished, registry = agent.polish_section(
                spec.title, text, sources=sources, registry=registry,
            )
            contents[spec.id] = polished
        if "abstract" in still and abstract_out:
            abstract_out, registry = agent.polish_section(
                "Abstract", str(abstract_out), sources=sources, registry=registry,
            )

    result: PaperState = {
        **state,
        "section_contents": contents,
        "phrase_registry": list(registry),
    }
    if abstract_out is not None:
        result["abstract"] = abstract_out

    result = {**result, **compile_paper(result)}
    final_audit = audit_full_paper(
        contents, abstract_out, sources, ordered_ids=ordered_ids,
    )
    result["turnitin_ready"] = final_audit.ok
    _emit(
        progress,
        "fix_flagged",
        "All sections pass guards" if final_audit.ok else f"{len(final_audit.issues)} issue(s) remain",
        {"turnitin_ready": final_audit.ok},
    )
    return result
