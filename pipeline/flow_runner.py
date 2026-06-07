"""Execute a user-designed node graph (from the visual UI)."""

from __future__ import annotations

import re
from collections import defaultdict, deque
from dataclasses import dataclass, field
from typing import Any, Callable

from agents import (
    AbstractAgent,
    BibliographyAgent,
    FigureAgent,
    OriginalityAgent,
    OutlineAgent,
)
from agents.reviewer import Reviewer
from agents.smart_section_agent import SmartSectionAgent, _DynamicSectionWriter
from core.authors import parse_authors
from core.config import settings
from .graph import compile_paper
from core.llm import build_judge_llm, build_writer_llm
from writing.originality import audit_section
from core.sections import SectionSpec, plan_from_state
from core.state import PaperState
from .flow_validation import sanitize_section_data
from writing.uniqueness import build_phrase_registry

ProgressFn = Callable[[str, str, dict], None]
CheckpointFn = Callable[[PaperState, dict, str], None]


@dataclass
class FlowNode:
    id: str
    kind: str
    data: dict = field(default_factory=dict)


@dataclass
class FlowEdge:
    source: str
    target: str


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")
    return slug[:48] or "section"


def topological_order(nodes: list[FlowNode], edges: list[FlowEdge]) -> list[FlowNode]:
    by_id = {n.id: n for n in nodes}
    indegree = {n.id: 0 for n in nodes}
    adj: dict[str, list[str]] = defaultdict(list)

    for edge in edges:
        if edge.source in by_id and edge.target in by_id:
            adj[edge.source].append(edge.target)
            indegree[edge.target] += 1

    queue = deque([nid for nid, deg in indegree.items() if deg == 0])
    ordered_ids: list[str] = []

    while queue:
        nid = queue.popleft()
        ordered_ids.append(nid)
        for nxt in adj[nid]:
            indegree[nxt] -= 1
            if indegree[nxt] == 0:
                queue.append(nxt)

    if len(ordered_ids) != len(nodes):
        raise ValueError("Flow has a cycle — disconnect loops before running.")

    return [by_id[nid] for nid in ordered_ids]


def _emit(progress: ProgressFn | None, stage: str, message: str, extra: dict | None = None) -> None:
    if progress:
        progress(stage, message, extra or {})


def _write_single_section(
    state: PaperState,
    spec: SectionSpec,
    writer_llm,
    reviewer: Reviewer,
    registry: set[str],
) -> tuple[str, set[str]]:
    domain = state.get("domain") or "interdisciplinary"
    paper_type = state.get("paper_type") or "research article"
    plan = plan_from_state(state)
    prior_ids = tuple(s.id for s in plan if s.id != spec.id and (state.get("section_contents") or {}).get(s.id))

    writer = _DynamicSectionWriter(
        spec=spec,
        domain=domain,
        paper_type=paper_type,
        prior_ids=prior_ids,
        phrase_registry=registry,
        llm=writer_llm,
        reviewer=reviewer,
    )
    contents = dict(state.get("section_contents") or {})
    working = writer._working_state(state, contents)
    draft = writer.write_draft(working)
    sources = working.get("sources") or []
    allowed = writer._allowed_citations(working)

    for attempt in range(1, settings.revision_rounds + 1):
        orig = audit_section(draft, sources, phrase_registry=registry)
        review = writer.reviewer.review(
            section_title=spec.title,
            context=writer._context_block(working),
            draft=draft,
            allowed_citations=allowed,
            sources=sources,
            phrase_registry=registry,
        )
        if review.approved and orig.ok:
            break
        if attempt == settings.revision_rounds:
            break
        feedback = review.feedback
        if not orig.ok:
            feedback += "\nUNIQUENESS:\n" + "\n".join(f"- {x}" for x in orig.issues)
        draft = writer.revise(working, draft, feedback)

    orig = audit_section(draft, sources, phrase_registry=registry)
    if not orig.ok and settings.enable_originality_polish and writer_llm:
        polish = OriginalityAgent(llm=writer_llm)
        draft, registry = polish.polish_section(
            spec.title,
            draft,
            sources=sources,
            registry=registry,
        )

    registry |= build_phrase_registry(draft)
    return draft, registry


def run_custom_flow(
    nodes: list[dict],
    edges: list[dict],
    *,
    progress: ProgressFn | None = None,
    initial_state: PaperState | None = None,
    initial_meta: dict | None = None,
    skip_node_ids: set[str] | None = None,
    on_checkpoint: CheckpointFn | None = None,
) -> tuple[PaperState, dict]:
    """Run pipeline following the user's node graph order."""
    flow_nodes = [FlowNode(id=n["id"], kind=n["type"], data=n.get("data") or {}) for n in nodes]
    flow_edges = [FlowEdge(source=e["source"], target=e["target"]) for e in edges]
    order = topological_order(flow_nodes, flow_edges)
    skip = skip_node_ids or set()
    meta_seed = dict(initial_meta or {})

    writer_llm = build_writer_llm() if settings.api_key else None
    judge_llm = build_judge_llm() if settings.api_key else None
    reviewer = Reviewer(llm=judge_llm) if judge_llm else Reviewer()

    outline_agent = OutlineAgent(llm=writer_llm)
    bib_agent = BibliographyAgent(llm=judge_llm)
    smart_sections = SmartSectionAgent(llm=writer_llm, reviewer=reviewer)
    abstract_agent = AbstractAgent(llm=writer_llm, reviewer=reviewer)
    figure_agent = FigureAgent(llm=judge_llm)
    originality_agent = OriginalityAgent(llm=writer_llm)

    if initial_state:
        state: PaperState = dict(initial_state)
        registry: set[str] = set(state.get("phrase_registry") or [])
        section_specs: list[SectionSpec] = plan_from_state(state)
        seen_ids: set[str] = {s.id for s in section_specs}
        node_section_map: dict[str, str] = dict(meta_seed.get("node_section_map") or {})
        completed_ids: list[str] = list(meta_seed.get("completed_node_ids") or [])
    else:
        state = {"topic": "", "section_contents": {}, "phrase_registry": []}
        registry = set()
        section_specs = []
        seen_ids = set()
        node_section_map = {}
        completed_ids = []

    def _checkpoint(node_id: str) -> None:
        if node_id not in completed_ids:
            completed_ids.append(node_id)
        meta = {
            "node_section_map": node_section_map,
            "completed_node_ids": completed_ids,
        }
        if on_checkpoint:
            on_checkpoint(state, meta, node_id)

    for node in order:
        kind = node.kind
        data = node.data

        if node.id in skip:
            label = str(data.get("title") or data.get("label") or kind)
            _emit(progress, "skipped", f"Resuming after: {label}", {"node_id": node.id})
            continue

        if kind == "topic":
            topic = str(data.get("topic") or data.get("label") or "").strip()
            if not topic:
                raise ValueError("Topic node is empty — enter your research topic.")
            authors = parse_authors(data)
            state["topic"] = topic
            if authors:
                state["authors"] = authors
            _emit(progress, "topic", f"Topic set: {topic[:80]}", {"node_id": node.id})
            _checkpoint(node.id)

        elif kind == "outline":
            _emit(progress, "outline", "Designing smart paper structure…", {"node_id": node.id})
            patch = outline_agent(state)
            state = {**state, **patch}
            section_specs = plan_from_state(state)
            seen_ids = {s.id for s in section_specs}
            _checkpoint(node.id)

        elif kind == "section":
            data = sanitize_section_data(data)
            title = str(data.get("title") or data.get("label") or "Section").strip()
            purpose = str(data.get("purpose") or data.get("topic") or title).strip()
            include_figure = bool(data.get("includeFigure", False))
            figure_prompt = str(data.get("figurePrompt") or "").strip()
            target_words = int(data.get("targetWords") or 500)
            sid = _slugify(str(data.get("sectionId") or title))
            if sid in seen_ids:
                sid = f"{sid}_{len(seen_ids)}"
            seen_ids.add(sid)

            spec = SectionSpec(
                id=sid,
                title=title,
                purpose=purpose,
                target_words=target_words,
                include_figure=include_figure,
                figure_prompt=figure_prompt,
            )
            section_specs.append(spec)
            state["sections_plan"] = [s.to_dict() for s in section_specs]

            if not state.get("title"):
                state["title"] = state.get("topic") or title
            if not state.get("domain"):
                state["domain"] = str(data.get("domain") or "interdisciplinary")

            node_section_map[node.id] = sid
            _emit(progress, "section", f"Writing: {title}", {"node_id": node.id, "section_id": sid})
            draft, registry = _write_single_section(state, spec, writer_llm, reviewer, registry)
            contents = dict(state.get("section_contents") or {})
            contents[sid] = draft
            state["section_contents"] = contents
            state["phrase_registry"] = list(registry)

            if include_figure and settings.enable_images:
                _emit(progress, "figure", f"Generating figure for {title}", {"node_id": node.id})
                fig_state = {**state, "sections_plan": [s.to_dict() for s in section_specs]}
                fig_patch = figure_agent(fig_state)
                if fig_patch.get("section_contents"):
                    state["section_contents"] = fig_patch["section_contents"]
            _checkpoint(node.id)

        elif kind == "bibliography":
            _emit(progress, "bibliography", "Searching Crossref for sources…", {"node_id": node.id})
            patch = bib_agent(state)
            state = {**state, **patch}
            _checkpoint(node.id)

        elif kind == "smart_sections":
            _emit(progress, "smart_sections", "Writing all planned sections…", {"node_id": node.id})
            patch = smart_sections(state)
            state = {**state, **patch}
            registry = set(state.get("phrase_registry") or [])
            _checkpoint(node.id)

        elif kind == "abstract":
            _emit(progress, "abstract", "Writing abstract…", {"node_id": node.id})
            patch = abstract_agent(state)
            state = {**state, **patch}
            _checkpoint(node.id)

        elif kind == "figures":
            figures_prompt = str(data.get("figurePrompt") or "").strip()
            if figures_prompt:
                plan = plan_from_state(state)
                updated = []
                for spec in plan:
                    if spec.include_figure and not (spec.figure_prompt or "").strip():
                        updated.append(
                            SectionSpec(
                                id=spec.id,
                                title=spec.title,
                                purpose=spec.purpose,
                                target_words=spec.target_words,
                                include_figure=True,
                                figure_prompt=figures_prompt,
                            )
                        )
                    else:
                        updated.append(spec)
                if updated:
                    state = {**state, "sections_plan": [s.to_dict() for s in updated]}
            _emit(progress, "figures", "Adding schematic figures…", {"node_id": node.id})
            patch = figure_agent(state)
            if patch:
                state = {**state, **patch}
            _checkpoint(node.id)

        elif kind == "originality":
            _emit(progress, "originality", "Uniqueness pass…", {"node_id": node.id})
            patch = originality_agent(state)
            state = {**state, **patch}
            _checkpoint(node.id)

        elif kind == "compile":
            _emit(progress, "compile", "Compiling final paper…", {"node_id": node.id})
            patch = compile_paper(state)
            state = {**state, **patch}
            _checkpoint(node.id)

        else:
            _emit(progress, "skip", f"Unknown node type: {kind}", {"node_id": node.id})
            _checkpoint(node.id)

    if "final_paper" not in state:
        patch = compile_paper(state)
        state = {**state, **patch}

    return state, {
        "node_section_map": node_section_map,
        "completed_node_ids": completed_ids,
    }


def default_flow_template() -> dict[str, Any]:
    """Starter graph shown when the UI loads."""
    return {
        "nodes": [
            {"id": "topic-1", "type": "topic", "position": {"x": 60, "y": 220},
             "data": {"label": "Research Topic", "topic": "",
                      "authors": [{"name": "", "email": ""}]}},
            {"id": "outline-1", "type": "outline", "position": {"x": 400, "y": 220},
             "data": {"label": "Smart Outline"}},
            {"id": "bib-1", "type": "bibliography", "position": {"x": 760, "y": 80},
             "data": {"label": "Bibliography"}},
            {"id": "sec-intro", "type": "section", "position": {"x": 760, "y": 280},
             "data": {"label": "Introduction", "title": "Introduction",
                      "purpose": "Motivate the problem and state the thesis.", "includeFigure": False}},
            {"id": "sec-method", "type": "section", "position": {"x": 1140, "y": 180},
             "data": {"label": "Methodology", "title": "Methodology",
                      "purpose": "Explain the approach or framework.", "includeFigure": True}},
            {"id": "sec-results", "type": "section", "position": {"x": 1140, "y": 380},
             "data": {"label": "Results", "title": "Results",
                      "purpose": "Present findings and analysis.", "includeFigure": True}},
            {"id": "abstract-1", "type": "abstract", "position": {"x": 1520, "y": 280},
             "data": {"label": "Abstract"}},
            {"id": "orig-1", "type": "originality", "position": {"x": 1880, "y": 280},
             "data": {"label": "Uniqueness Pass"}},
            {"id": "compile-1", "type": "compile", "position": {"x": 2240, "y": 280},
             "data": {"label": "Export PDF"}},
        ],
        "edges": [
            {"id": "e1", "source": "topic-1", "target": "outline-1"},
            {"id": "e2", "source": "outline-1", "target": "bib-1"},
            {"id": "e3", "source": "outline-1", "target": "sec-intro"},
            {"id": "e4", "source": "bib-1", "target": "sec-method"},
            {"id": "e5", "source": "sec-intro", "target": "sec-method"},
            {"id": "e6", "source": "sec-method", "target": "sec-results"},
            {"id": "e7", "source": "sec-results", "target": "abstract-1"},
            {"id": "e8", "source": "abstract-1", "target": "orig-1"},
            {"id": "e9", "source": "orig-1", "target": "compile-1"},
        ],
    }
