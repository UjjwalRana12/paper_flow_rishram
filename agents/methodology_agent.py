"""Methodology agent."""

from agents.base import BaseSectionAgent


class MethodologyAgent(BaseSectionAgent):
    section_id = "methodology"
    section_title = "Methodology"
    target_words = 700

    context_sections = ("introduction", "related_work")

    def system_prompt(self) -> str:
        return (
            "You are an expert academic writer describing research methodology. "
            "Lay out the approach clearly enough to be reproducible: the study "
            "design, data or materials, the procedure/algorithm, variables, and "
            "how results are evaluated. Justify the key design choices and note "
            "assumptions. Use subsections (e.g. '**Data**', '**Procedure**', "
            "'**Evaluation**') where it improves clarity."
        )
