"""Smart section writer — optimised loop with shared LLM + fast review."""

from __future__ import annotations

from agents.base import BaseSectionAgent
from agents.originality_agent import OriginalityAgent
from agents.reviewer import Reviewer
from core.config import settings
from core.context_util import compact_section_excerpt
from writing.originality import ORIGINALITY_WRITING_RULES, audit_section
from core.sections import SectionSpec, plan_from_state
from core.state import PaperState
from writing.uniqueness import UNIQUE_WRITING_RULES, build_phrase_registry, forbidden_phrases_prompt


_STYLE_HINTS = (
    "Lead with concrete evidence and tight transitions between claims.",
    "Open paragraphs with a specific observation, not a generalisation.",
    "Favour precise verbs and nominal groups over abstract nouns.",
    "Use measured hedging where appropriate — avoid uniform certainty.",
    "Let one key metaphor or framing device run through this section only.",
    "Alternate between exposition and brief analytical asides.",
)


class _DynamicSectionWriter(BaseSectionAgent):
    def __init__(
        self,
        spec: SectionSpec,
        domain: str,
        paper_type: str,
        prior_ids: tuple[str, ...],
        phrase_registry: set[str],
        llm=None,
        reviewer: Reviewer | None = None,
    ) -> None:
        super().__init__(llm=llm, reviewer=reviewer)
        self._spec = spec
        self._domain = domain
        self._paper_type = paper_type
        self._prior_ids = prior_ids
        self._phrase_registry = phrase_registry
        self.section_id = spec.id
        self.section_title = spec.title
        self.target_words = spec.target_words

    def system_prompt(self) -> str:
        style_idx = sum(ord(c) for c in self._spec.id) % len(_STYLE_HINTS)
        style_hint = _STYLE_HINTS[style_idx]
        return (
            f"Expert academic writer in **{self._domain}** ({self._paper_type}). "
            f"Section: **{self.section_title}**. Brief: {self._spec.purpose}\n\n"
            f"Section-specific style: {style_hint}\n\n"
            f"{ORIGINALITY_WRITING_RULES}\n{UNIQUE_WRITING_RULES}"
        )

    def _format_prior_sections(self, state: PaperState) -> str:
        contents: dict = state.get("section_contents") or {}
        plan = plan_from_state(state)
        id_to_title = {s.id: s.title for s in plan}
        limit = settings.context_chars_per_section
        chunks = []
        for sid in self._prior_ids:
            text = contents.get(sid)
            if text:
                heading = id_to_title.get(sid, sid.replace("_", " ").title())
                excerpt = compact_section_excerpt(text, limit)
                chunks.append(f"### {heading}\n{excerpt}")
        return "\n\n".join(chunks)

    def _working_state(self, state: PaperState, contents: dict) -> PaperState:
        return {
            **state,
            "section_contents": contents,
            "_forbidden_phrases_prompt": forbidden_phrases_prompt(self._phrase_registry),
        }


class SmartSectionAgent:
    section_title = "Smart Sections"

    def __init__(self, llm=None, reviewer: Reviewer | None = None) -> None:
        self._llm = llm
        self._reviewer = reviewer or Reviewer()

    def __call__(self, state: PaperState) -> dict:
        plan = plan_from_state(state)
        if not plan:
            return {}

        domain = state.get("domain") or "interdisciplinary"
        paper_type = state.get("paper_type") or "research article"
        contents: dict = dict(state.get("section_contents") or {})
        registry: set[str] = set()

        for i, spec in enumerate(plan):
            print(f"  ✍️  [{i + 1}/{len(plan)}] {spec.title}…")
            writer = _DynamicSectionWriter(
                spec=spec,
                domain=domain,
                paper_type=paper_type,
                prior_ids=tuple(s.id for s in plan[:i]),
                phrase_registry=registry,
                llm=self._llm,
                reviewer=self._reviewer,
            )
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
                    print(f"     ✅ passed (score {review.score}/10)")
                    break
                if attempt == settings.revision_rounds:
                    print(f"     ⚠️  max revisions — keeping best draft")
                    break
                print(f"     🔁 revision {attempt}")
                feedback = review.feedback
                if not orig.ok:
                    feedback += "\nUNIQUENESS:\n" + "\n".join(f"- {x}" for x in orig.issues)
                draft = writer.revise(working, draft, feedback)

            orig = audit_section(draft, sources, phrase_registry=registry)
            if not orig.ok and settings.enable_originality_polish and self._llm:
                polish = OriginalityAgent(llm=self._llm)
                draft, registry = polish.polish_section(
                    spec.title,
                    draft,
                    sources=sources,
                    registry=registry,
                )

            contents[spec.id] = draft
            registry |= build_phrase_registry(draft)

        return {"section_contents": contents, "phrase_registry": list(registry)}
