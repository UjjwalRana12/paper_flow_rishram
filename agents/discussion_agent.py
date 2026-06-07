"""Discussion agent."""

from agents.base import BaseSectionAgent


class DiscussionAgent(BaseSectionAgent):
    section_id = "discussion"
    section_title = "Discussion"
    target_words = 600

    context_sections = ("introduction", "related_work", "results")

    def system_prompt(self) -> str:
        return (
            "You are an expert academic writer interpreting results. Explain "
            "what the findings mean, how they relate back to the thesis and to "
            "prior work, and why they matter. Be candid about limitations and "
            "threats to validity, and outline concrete directions for future "
            "work. Do not merely restate the results — interpret them."
        )
