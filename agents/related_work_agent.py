"""Related Work agent."""

from agents.base import BaseSectionAgent


class RelatedWorkAgent(BaseSectionAgent):
    section_id = "related_work"
    section_title = "Related Work"
    target_words = 700

    context_sections = ("introduction",)

    def system_prompt(self) -> str:
        return (
            "You are an expert academic writer who surveys prior research. "
            "Organise the related work into 2-4 thematic strands, summarise "
            "what each line of work established, and critically position this "
            "paper against them — making the gap it fills explicit. Refer to "
            "representative works using author-year style placeholders such as "
            "(Smith et al., 2021); the References agent will format the list. "
            "Be specific about methods and findings rather than vague."
        )
