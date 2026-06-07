"""Re-edit a single section node without re-running the full pipeline."""

from __future__ import annotations

from agents.abstract_agent import AbstractAgent
from agents.figure_agent import FigureAgent
from agents.originality_agent import OriginalityAgent
from agents.reviewer import Reviewer
from .flow_runner import ProgressFn, _emit, _slugify, _write_single_section
from .graph import compile_paper
from .flow_validation import sanitize_section_data
from core.config import settings
from core.llm import build_judge_llm, build_llm, build_writer_llm
from core.sections import SectionSpec, plan_from_state
from core.state import PaperState
from writing.originality import audit_full_paper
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
    mode: str = "rewrite",
    progress: ProgressFn | None = None,
) -> PaperState:
    """Re-process one section from its canvas node, then recompile.

    mode:
      "rewrite" — rephrase the section from its node purpose (default).
      "deai"    — humanize the existing text to strip AI-detector markers.
      "figure"  — generate an image for the section from its figure prompt.
    """
    if node.get("type") != "section":
        raise ValueError("Re-edit only works on Section nodes.")

    data = sanitize_section_data(node.get("data") or {})
    title = str(data.get("title") or data.get("label") or "Section").strip()
    purpose = str(data.get("purpose") or data.get("topic") or title).strip()
    include_figure = bool(data.get("includeFigure", False))
    figure_prompt = str(data.get("figurePrompt") or "").strip()
    target_words = int(data.get("targetWords") or 500)
    nid = node.get("id", "")

    sid = _find_section_id(node, node_section_map, state)
    if not sid:
        raise ValueError(f"Could not match section node '{title}' to existing paper content.")

    contents = dict(state.get("section_contents") or {})
    registry: set[str] = set(state.get("phrase_registry") or [])
    judge_llm = build_judge_llm()

    # ---- Remove AI: humanize existing text, no full rewrite ----
    if mode == "deai":
        current = str(contents.get(sid) or "")
        if not current.strip():
            raise ValueError("This section has no content yet — generate the paper first.")
        _emit(progress, "deai", f"Removing AI markers: {title}", {"node_id": nid, "section_id": sid})
        humanize_llm = build_llm(
            temperature=0.6, model=settings.humanize_model or settings.writer_model,
        )
        agent = OriginalityAgent(llm=humanize_llm)
        new_text = agent.humanize_section(
            title, current, sources=state.get("sources") or [], registry=registry,
        )
        contents[sid] = new_text
        registry |= build_phrase_registry(new_text)
        state = {**state, "section_contents": contents, "phrase_registry": list(registry)}
        _emit(progress, "compile", "Recompiling paper…", {"node_id": nid})
        state = {**state, **compile_paper(state)}
        node_section_map[nid] = sid
        return state

    # ---- Generate image: add one figure from the node's prompt ----
    if mode == "figure":
        current = str(contents.get(sid) or "")
        prompt = figure_prompt or f"Schematic illustrating {title.lower()}"
        _emit(progress, "figure", f"Generating image: {title}", {"node_id": nid, "section_id": sid})
        spec = next(
            (s for s in plan_from_state(state) if s.id == sid),
            SectionSpec(id=sid, title=title, purpose=purpose, target_words=target_words),
        )
        new_text = FigureAgent(llm=judge_llm).generate_section_figure(state, spec, current, prompt)
        if new_text is None:
            raise ValueError(
                "Could not generate an image — check that images are enabled (ENABLE_IMAGES) "
                "and the image model is configured."
            )
        contents[sid] = new_text
        state = {**state, "section_contents": contents}
        _emit(progress, "compile", "Recompiling paper…", {"node_id": nid})
        state = {**state, **compile_paper(state)}
        node_section_map[nid] = sid
        return state

    # ---- Default: rewrite the section from its node purpose ----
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
    reviewer = Reviewer(llm=judge_llm)

    draft, registry = _write_single_section(state, spec, writer_llm, reviewer, registry)
    contents[sid] = draft

    _emit(progress, "originality", f"Uniqueness check: {title}", {"node_id": nid})
    orig = OriginalityAgent(llm=writer_llm)
    polished, registry = orig.polish_section(
        spec.title,
        draft,
        sources=state.get("sources") or [],
        registry=registry,
    )
    contents[sid] = polished
    state = {**state, "section_contents": contents, "phrase_registry": list(registry)}

    plan = plan_from_state(state)
    report = audit_full_paper(
        contents,
        state.get("abstract"),
        state.get("sources") or [],
        ordered_ids=[s.id for s in plan],
    )
    state["turnitin_ready"] = report.ok

    title_lc = title.lower()
    if sid in ("introduction", "intro") or "introduction" in title_lc:
        _emit(progress, "abstract", "Refreshing abstract…", {"node_id": nid})
        abstract_agent = AbstractAgent(llm=writer_llm, reviewer=reviewer)
        state = {**state, **abstract_agent(state)}

    _emit(progress, "compile", "Recompiling paper…", {"node_id": nid})
    state = {**state, **compile_paper(state)}

    node_section_map[nid] = sid
    return state
