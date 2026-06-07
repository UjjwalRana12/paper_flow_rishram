"""Results agent."""

from agents.base import BaseSectionAgent


class ResultsAgent(BaseSectionAgent):
    section_id = "results"
    section_title = "Results"
    target_words = 600

    context_sections = ("introduction", "methodology")

    def system_prompt(self) -> str:
        return (
            "You are an expert academic writer reporting results. Present the "
            "findings that the described methodology would produce: state "
            "outcomes precisely, reference representative figures/tables in "
            "prose (e.g. 'as shown in Table 1'), and report plausible "
            "quantitative results with appropriate measures. Report findings "
            "neutrally here — save interpretation for the Discussion. Make the "
            "results clearly answer the research question from the Introduction."
        )
