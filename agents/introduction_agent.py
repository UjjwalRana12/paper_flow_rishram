"""Introduction agent."""

from agents.base import BaseSectionAgent


class IntroductionAgent(BaseSectionAgent):
    section_id = "introduction"
    section_title = "Introduction"
    target_words = 600

    # First body section — only the topic and outline are available yet.
    context_sections = ()

    def system_prompt(self) -> str:
        return (
            "You are an expert academic writer specialising in introductions. "
            "Your job is to motivate the problem, establish why it matters, "
            "summarise the gap in current understanding, state the paper's "
            "central thesis/research question, and briefly preview the "
            "contributions and structure of the paper. Open with a strong, "
            "specific hook rather than a generic platitude."
        )
