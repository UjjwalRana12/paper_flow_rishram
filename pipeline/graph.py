"""LangGraph pipeline — shared LLM clients, optimised node order."""

from langgraph.graph import END, START, StateGraph

from agents import (
    AbstractAgent,
    BibliographyAgent,
    FigureAgent,
    OriginalityAgent,
    OutlineAgent,
    SmartSectionAgent,
)
from agents.reviewer import Reviewer
from core.authors import format_authors_markdown
from core.config import settings
from core.llm import build_judge_llm, build_writer_llm
from core.markdown_util import strip_leading_section_heading
from core.sections import plan_from_state
from core.state import PaperState


def compile_paper(state: PaperState) -> dict:
    print("  📚 Compiling final paper…")
    title = state.get("title") or state["topic"]
    lines = [f"# {title}", ""]
    lines.extend(format_authors_markdown(state.get("authors")))

    if domain := state.get("domain"):
        if thesis := state.get("thesis"):
            lines += [f"*{domain.title()} — {thesis}*", ""]
        else:
            lines += [f"*{domain.title()}*", ""]

    if abstract := state.get("abstract"):
        body = strip_leading_section_heading(abstract, "Abstract")
        lines += ["## Abstract", "", body, ""]

    for spec in plan_from_state(state):
        if text := (state.get("section_contents") or {}).get(spec.id):
            body = strip_leading_section_heading(text, spec.title)
            lines += [f"## {spec.title}", "", body, ""]

    if refs := state.get("references"):
        lines += ["## References", "", refs, ""]

    return {"final_paper": "\n".join(lines).strip() + "\n"}


def _shared_clients():
    """Create shared LLM clients once (lazy — only when API key is set)."""
    if not settings.api_key:
        return None, None, Reviewer()
    return build_writer_llm(), build_judge_llm(), Reviewer(llm=build_judge_llm())


def build_graph():
    writer_llm, judge_llm, reviewer = _shared_clients()

    graph = StateGraph(PaperState)
    graph.add_node("outline", OutlineAgent(llm=writer_llm))
    graph.add_node("bibliography", BibliographyAgent(llm=judge_llm))
    graph.add_node("smart_sections", SmartSectionAgent(llm=writer_llm, reviewer=reviewer))
    graph.add_node("abstract", AbstractAgent(llm=writer_llm, reviewer=reviewer))
    graph.add_node("figures", FigureAgent(llm=judge_llm))
    graph.add_node("originality", OriginalityAgent(llm=writer_llm))
    graph.add_node("compile", compile_paper)

    order = [
        "outline", "bibliography", "smart_sections", "abstract",
        "figures", "originality", "compile",
    ]
    graph.add_edge(START, order[0])
    for a, b in zip(order, order[1:]):
        graph.add_edge(a, b)
    graph.add_edge("compile", END)
    return graph.compile()
