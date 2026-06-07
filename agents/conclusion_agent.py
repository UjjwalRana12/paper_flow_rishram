"""Conclusion agent."""

from agents.base import BaseSectionAgent


class ConclusionAgent(BaseSectionAgent):
    section_id = "conclusion"
    section_title = "Conclusion"
    target_words = 350

    context_sections = ("introduction", "results", "discussion")

    def system_prompt(self) -> str:
        return (
            "You are an expert academic writer crafting a conclusion. Concisely "
            "restate the problem, summarise the key contributions and findings, "
            "and end with the broader significance and a forward-looking note. "
            "Be crisp and avoid introducing new claims or evidence."
        )
