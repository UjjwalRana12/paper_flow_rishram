"""Shared state passed between every node/agent in the graph."""

from typing import TypedDict


class PaperState(TypedDict, total=False):
    # Input
    topic: str
    authors: list  # list[dict] — {name, email}, max 6 from topic node

    # Produced by the outline agent (smart, domain-aware structure)
    title: str
    domain: str
    paper_type: str
    thesis: str
    unique_angle: str
    writing_voice: str
    outline: str
    sections_plan: list  # list[dict] — SectionSpec.to_dict()

    # Produced by the bibliography agent (real sources from Crossref)
    sources: list
    references: str

    # Dynamic body sections — key = section id from sections_plan
    section_contents: dict  # dict[str, str]

    # Written last, summarises the full body
    abstract: str

    # Phrase registry — n-grams already used (cross-section uniqueness).
    phrase_registry: list

    # True when all originality guards passed after the uniqueness pass node.
    turnitin_ready: bool

    # Final stitched-together Markdown document
    final_paper: str


# Fixed front/back matter (body order comes from sections_plan).
FIXED_SECTION_ORDER = ["abstract", "references"]
