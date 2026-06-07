"""Abstract agent — compact body context for speed."""

from agents.base import BaseSectionAgent
from core.config import settings
from core.context_util import compact_section_excerpt
from writing.originality import ORIGINALITY_WRITING_RULES
from core.sections import plan_from_state
from core.state import PaperState


class AbstractAgent(BaseSectionAgent):
    section_id = "abstract"
    section_title = "Abstract"
    target_words = 220

    def system_prompt(self) -> str:
        domain = getattr(self, "_domain", "interdisciplinary")
        return (
            f"Expert writer composing a Turnitin-safe, AI-detector-safe abstract for a "
            f"**{domain}** paper. One dense paragraph: problem, approach, key outcome, "
            f"takeaway. No citations. Fully original wording with varied sentence rhythm.\n\n"
            f"{ORIGINALITY_WRITING_RULES}"
        )

    def _format_prior_sections(self, state: PaperState) -> str:
        contents: dict = state.get("section_contents") or {}
        per_section = max(400, settings.abstract_context_chars // max(1, len(plan_from_state(state))))
        chunks = []
        for spec in plan_from_state(state):
            text = contents.get(spec.id)
            if text:
                chunks.append(f"### {spec.title}\n{compact_section_excerpt(text, per_section)}")
        return "\n\n".join(chunks)

    def write_draft(self, state: PaperState) -> str:
        self._domain = state.get("domain") or "interdisciplinary"
        return super().write_draft(state)

    def revise(self, state: PaperState, draft: str, feedback: str) -> str:
        self._domain = state.get("domain") or "interdisciplinary"
        return super().revise(state, draft, feedback)

    def __call__(self, state: PaperState) -> dict:
        """Single-pass abstract — uniqueness pass handles polish later."""
        print("  ✍️  Abstract…")
        self._domain = state.get("domain") or "interdisciplinary"
        draft = self.write_draft(state)
        return {"abstract": draft}
