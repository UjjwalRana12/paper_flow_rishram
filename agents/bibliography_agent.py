"""Bibliography agent — the internet-access node.

Runs right after the outline. It asks the LLM for good search queries, hits the
Crossref API for real papers, and stores both the structured sources (for the
writer agents to cite) and the formatted References section.
"""

from langchain_core.messages import HumanMessage, SystemMessage

from writing.bibliography import gather_sources, render_references
from core.config import settings
from core.llm import build_llm
from core.state import PaperState

_QUERY_SYSTEM = (
    "You generate precise academic literature-search queries. Given a paper "
    "topic and outline, you list the search phrases most likely to surface the "
    "key prior work a strong related-work section would cite."
)

_QUERY_TEMPLATE = """Topic:
{topic}

Domain: {domain}

Outline:
{outline}

List {n} concise search queries (2-6 words each) for finding real, citable
academic papers relevant to this work in this field. One query per line, no
numbering, no extra text."""


class BibliographyAgent:
    section_title = "Bibliography (internet search)"

    def __init__(self, llm=None) -> None:
        self._llm = llm

    @property
    def llm(self):
        if self._llm is None:
            self._llm = build_llm(temperature=0.2)
        return self._llm

    def __call__(self, state: PaperState) -> dict:
        print("  🌐 Bibliography agent searching the web (Crossref)…")
        queries = self._make_queries(state)
        sources = gather_sources(queries, settings.max_sources)
        print(f"     📚 retrieved {len(sources)} sources from {len(queries)} queries")
        return {
            "sources": sources,
            "references": render_references(sources),
        }

    def _make_queries(self, state: PaperState) -> list[str]:
        n = max(4, settings.max_sources // 2)
        try:
            messages = [
                SystemMessage(content=_QUERY_SYSTEM),
                HumanMessage(
                    content=_QUERY_TEMPLATE.format(
                        topic=state["topic"],
                        domain=state.get("domain") or "general",
                        outline=state.get("outline", ""),
                        n=n,
                    )
                ),
            ]
            text = self.llm.invoke(messages).content
            queries = [ln.strip(" -•\t") for ln in text.splitlines() if ln.strip()]
        except Exception as exc:
            print(f"     ⚠️  query generation failed ({exc}); using the topic")
            queries = []
        return queries[:n] or [state["topic"]]
