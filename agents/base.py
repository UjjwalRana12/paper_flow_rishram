"""Shared machinery for the per-section writer agents.

Each section of the paper is written by its OWN agent (one subclass per node).
Every agent runs a self-improving loop:

    draft  ->  reviewer judges (consistency + quality + citations)  ->  revise
           ->  ... up to `settings.revision_rounds` times ...

Because the graph runs the agents in order and merges their output into a shared
state, every agent reads the sections written before it (and the real sources
fetched by the bibliography agent), so the paper stays consistent end to end.
"""

from __future__ import annotations

from abc import ABC, abstractmethod

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_openai import ChatOpenAI

from agents.reviewer import Reviewer
from writing.bibliography import Work, render_for_writers
from core.config import settings
from core.llm import build_writer_llm
from writing.originality import ORIGINALITY_WRITING_RULES
from core.state import PaperState


class BaseSectionAgent(ABC):
    """One agent responsible for one section, with a write/judge/revise loop."""

    section_id: str = ""          # state key this agent writes (e.g. "introduction")
    section_title: str = ""       # human-readable heading (e.g. "Introduction")
    target_words: int = 500       # rough length guidance for the model

    # Already-written sections this agent should read for context.
    context_sections: tuple[str, ...] = ()

    def __init__(self, llm: ChatOpenAI | None = None, reviewer: Reviewer | None = None) -> None:
        self._llm = llm
        self._reviewer = reviewer

    @property
    def llm(self) -> ChatOpenAI:
        # Created on first use so the graph can be built without a key present.
        if self._llm is None:
            self._llm = build_writer_llm()
        return self._llm

    @property
    def reviewer(self) -> Reviewer:
        if self._reviewer is None:
            self._reviewer = Reviewer()
        return self._reviewer

    @abstractmethod
    def system_prompt(self) -> str:
        """The agent's persona and writing brief."""

    # ---- context shared by writer, reviser, and reviewer ------------------

    def _context_block(self, state: PaperState) -> str:
        parts = [f"Research topic / brief:\n{state['topic']}"]
        if state.get("title"):
            parts.append(f"Working title:\n{state['title']}")
        if state.get("outline"):
            parts.append(f"Paper outline:\n{state['outline']}")
        if state.get("unique_angle"):
            parts.append(f"Unique angle (maintain throughout):\n{state['unique_angle']}")
        if state.get("writing_voice"):
            parts.append(f"Writing voice:\n{state['writing_voice']}")
        forbidden = state.get("_forbidden_phrases_prompt")
        if forbidden:
            parts.append(forbidden)

        prior = self._format_prior_sections(state)
        if prior:
            parts.append(
                "Sections already written (build on them, do not repeat or "
                "contradict them):\n\n" + prior
            )

        sources_block = render_for_writers(state.get("sources") or [])
        if sources_block:
            parts.append(sources_block)
        return "\n\n".join(parts)

    def _format_prior_sections(self, state: PaperState) -> str:
        chunks = []
        for key in self.context_sections:
            text = state.get(key)
            if text:
                heading = key.replace("_", " ").title()
                chunks.append(f"### {heading}\n{text}")
        return "\n\n".join(chunks)

    def _allowed_citations(self, state: PaperState) -> list[str]:
        sources: list[Work] = state.get("sources") or []
        return [w.in_text() for w in sources]

    def _task_line(self) -> str:
        return (
            f"Write the **{self.section_title}** section. Aim for roughly "
            f"{self.target_words} words, in a formal academic voice. Where "
            "appropriate, cite the provided sources using their exact in-text "
            "tokens; never invent a citation.\n\n"
            f"{ORIGINALITY_WRITING_RULES}\n\n"
            "Return only the section prose in Markdown — no heading, no preamble, "
            "no meta commentary."
        )

    # ---- write / revise ---------------------------------------------------

    def write_draft(self, state: PaperState) -> str:
        messages = [
            SystemMessage(content=self.system_prompt()),
            HumanMessage(content=f"{self._context_block(state)}\n\n{self._task_line()}"),
        ]
        return self.llm.invoke(messages).content.strip()

    def revise(self, state: PaperState, draft: str, feedback: str) -> str:
        prompt = (
            f"{self._context_block(state)}\n\n"
            f"Your previous draft of the {self.section_title} section:\n"
            f'"""\n{draft}\n"""\n\n'
            f"A reviewer asked for these changes:\n{feedback}\n\n"
            f"{ORIGINALITY_WRITING_RULES}\n\n"
            "Produce an improved version that addresses every point while "
            "keeping what already works. Stay consistent with the other "
            "sections. Rephrase any wording that could fail Turnitin or AI "
            "detectors — cite ideas in fully original prose with varied "
            "sentence rhythm. Return only the revised section "
            "prose in Markdown."
        )
        messages = [
            SystemMessage(content=self.system_prompt()),
            HumanMessage(content=prompt),
        ]
        return self.llm.invoke(messages).content.strip()

    # ---- the loop ---------------------------------------------------------

    def __call__(self, state: PaperState) -> dict:
        print(f"  ✍️  {self.section_title}: drafting…")
        draft = self.write_draft(state)

        context = self._context_block(state)
        allowed = self._allowed_citations(state)
        for attempt in range(1, settings.revision_rounds + 1):
            review = self.reviewer.review(
                section_title=self.section_title,
                context=context,
                draft=draft,
                allowed_citations=allowed,
                sources=state.get("sources") or [],
            )
            if review.approved:
                print(f"     ✅ approved by reviewer (score {review.score}/10)")
                break
            print(f"     🔁 revision {attempt} (score {review.score}/10): {review.summary}")
            draft = self.revise(state, draft, review.feedback)

        return {self.section_id: draft}
