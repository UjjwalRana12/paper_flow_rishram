"""Outline agent — designs a smart, domain-aware paper structure.

Given any topic (architecture, AI, medicine, policy, …) the model chooses
section titles and purposes that fit the discipline — not a one-size IMRaD mold.
"""

from langchain_core.messages import HumanMessage, SystemMessage

from core.llm import build_llm
from core.sections import parse_outline_response
from core.state import PaperState

SYSTEM_PROMPT = """You are a senior research architect and journal editor. Given a \
topic, you design an optimal academic paper structure for THAT discipline.

You adapt intelligently:
- Architecture / urban design → site analysis, design framework, spatial programme, \
case studies, sustainability, conclusion
- Computer science / AI → problem formulation, related work, method, experiments, \
analysis, limitations
- Humanities → historiography, theoretical lens, close reading, argument, implications
- Medicine / health → background, methods, findings, clinical implications
- Business / policy → context, stakeholder analysis, evidence, recommendations

Rules:
1. Choose 5–8 body sections with clear, field-appropriate titles (not generic filler).
2. Each section must advance the argument — no empty placeholders.
3. Mark 1–2 sections where a schematic figure would genuinely help (include_figure: true).
4. Always respond with ONLY valid JSON (no markdown fences, no commentary)."""

USER_TEMPLATE = """Topic / brief:
{topic}

Design the paper structure. Respond with ONLY this JSON object:

{{
  "title": "<specific academic title>",
  "domain": "<primary field, e.g. architecture, computer science, urban planning>",
  "paper_type": "<e.g. design research, empirical study, theoretical review>",
  "thesis": "<one-sentence central claim or research question>",
  "unique_angle": "<what makes THIS paper's framing distinctive — not generic>",
  "writing_voice": "<e.g. precise and analytical, narrative case-study, design-critical>",
  "sections": [
    {{
      "id": "<snake_case_slug>",
      "title": "<section heading as it should appear in the paper>",
      "purpose": "<what this section must establish, 1-2 sentences>",
      "target_words": <400-700>,
      "include_figure": <true|false>
    }}
  ]
}}

Do NOT include Abstract or References — those are added automatically.
Make sections specific to this topic, not a generic template copy-paste."""


class OutlineAgent:
    """Produces title, domain, thesis, and a custom section plan."""

    section_title = "Smart Outline"

    def __init__(self, llm=None) -> None:
        self._llm = llm

    @property
    def llm(self):
        if self._llm is None:
            self._llm = build_llm(temperature=0.5)
        return self._llm

    def __call__(self, state: PaperState) -> dict:
        print("  🗺️  Outline agent designing smart sections…")
        messages = [
            SystemMessage(content=SYSTEM_PROMPT),
            HumanMessage(content=USER_TEMPLATE.format(topic=state["topic"])),
        ]
        text = self.llm.invoke(messages).content.strip()
        result = parse_outline_response(text, fallback_title=state["topic"])
        n = len(result.get("sections_plan") or [])
        domain = result.get("domain", "general")
        print(f"     📐 {domain} paper — {n} custom sections planned")
        for spec in result.get("sections_plan") or []:
            print(f"        • {spec.get('title')}")
        return result
