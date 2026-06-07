"""Re-edit a single section node without re-running the full pipeline."""

from __future__ import annotations

from agents.abstract_agent import AbstractAgent
from agents.originality_agent import OriginalityAgent
from agents.reviewer import Reviewer
from .flow_runner import ProgressFn, _emit, _slugify, _write_single_section
from .graph import compile_paper
from core.llm import build_judge_llm, build_writer_llm
from core.sections import SectionSpec, plan_from_state
from core.state import PaperState
from writing.uniqueness import build_phrase_registry


def _find_section_id(node: dict, node_section_map: dict, state: PaperState) -> str | None:
    nid = node.get("id")
    if nid and nid in node_section_map:
        return node_section_map[nid]
    data = node.get("data") or {}
    if sid := data.get("linkedSectionId"):
        return str(sid)
    title = str(data.get("title") or data.get("label") or "").strip()
    if not title:
        return None
    slug = _slugify(title)
    for spec in plan_from_state(state):
        if spec.id == slug or spec.title.lower() == title.lower():
            return spec.id
    return slug


def reedit_section(
    state: PaperState,
    node: dict,
    node_section_map: dict,
    *,
    progress: ProgressFn | None = None,
) -> PaperState:
    """Rewrite one section from its canvas node, refresh abstract + compile."""
    if node.get("type") != "section":
        raise ValueError("Re-edit only works on Section nodes.")

    data = node.get("data") or {}
    title = str(data.get("title") or data.get("label") or "Section").strip()
    purpose = str(data.get("purpose") or data.get("topic") or title).strip()
    include_figure = bool(data.get("includeFigure", False))
    figure_prompt = str(data.get("figurePrompt") or "").strip()
    target_words = int(data.get("targetWords") or 500)
    nid = node.get("id", "")

    sid = _find_section_id(node, node_section_map, state)
    if not sid:
        raise ValueError(f"Could not match section node '{title}' to existing paper content.")

    _emit(progress, "reedit", f"Re-editing: {title}", {"node_id": nid, "section_id": sid})

    plan = plan_from_state(state)
    updated_plan = []
    found = False
    for spec in plan:
        if spec.id == sid:
            updated_plan.append(SectionSpec(
                id=sid,
                title=title,
                purpose=purpose,
                target_words=target_words,
                include_figure=include_figure or spec.include_figure,
                figure_prompt=figure_prompt or spec.figure_prompt,
            ))
            found = True
        else:
            updated_plan.append(spec)
    if not found:
        updated_plan.append(SectionSpec(
            id=sid, title=title, purpose=purpose,
            target_words=target_words, include_figure=include_figure,
            figure_prompt=figure_prompt,
        ))
    state = {**state, "sections_plan": [s.to_dict() for s in updated_plan]}
    spec = next(s for s in updated_plan if s.id == sid)

    writer_llm = build_writer_llm()
    judge_llm = build_judge_llm()
    reviewer = Reviewer(llm=judge_llm)
    registry: set[str] = set(state.get("phrase_registry") or [])

    draft, registry = _write_single_section(state, spec, writer_llm, reviewer, registry)
    contents = dict(state.get("section_contents") or {})
    contents[sid] = draft
    state = {**state, "section_contents": contents, "phrase_registry": list(registry)}

    _emit(progress, "originality", f"Uniqueness check: {title}", {"node_id": nid})
    orig = OriginalityAgent(llm=writer_llm)
    patch = orig(state)
    state = {**state, **patch}

    _emit(progress, "abstract", "Refreshing abstract…", {"node_id": nid})
    abstract_agent = AbstractAgent(llm=writer_llm, reviewer=reviewer)
    state = {**state, **abstract_agent(state)}

    _emit(progress, "compile", "Recompiling paper…", {"node_id": nid})
    state = {**state, **compile_paper(state)}

    node_section_map[nid] = sid
    return state
