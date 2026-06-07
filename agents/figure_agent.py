"""Figure agent — adds diagrams to sections flagged in the smart outline."""

from __future__ import annotations

import json
import re
import uuid

from langchain_core.messages import HumanMessage, SystemMessage

from core.config import settings
from core.llm import build_llm
from core.paths import FIGURES_DIR
from core.sections import SectionSpec, plan_from_state
from core.state import PaperState
from writing.image_gen import generate_image

_SYSTEM = (
    "You are the figures editor for a research paper. Decide whether a section "
    "truly benefits from ONE figure. If so, write a precise prompt for a clean, "
    "professional schematic (diagram, plan, pipeline, concept chart — NOT "
    "photorealistic art) plus a concise caption. Be conservative."
)

_TEMPLATE = """Paper title: {title}
Domain: {domain}

The **{section_title}** section reads:
\"\"\"
{section_text}
\"\"\"

Respond with ONLY JSON:
{{"want": <true|false>,
 "prompt": "<detailed diagram prompt; empty if want is false>",
 "caption": "<one-sentence caption; empty if want is false>"}}"""


class FigureAgent:
    section_title = "Figures"

    def __init__(self, llm=None) -> None:
        self._llm = llm

    @property
    def llm(self):
        if self._llm is None:
            self._llm = build_llm(temperature=0.3)
        return self._llm

    def __call__(self, state: PaperState) -> dict:
        if not settings.enable_images:
            print("  🖼️  Figure agent skipped (ENABLE_IMAGES=false)")
            return {}

        contents: dict = dict(state.get("section_contents") or {})
        plan = plan_from_state(state)
        candidates = [s for s in plan if s.include_figure and contents.get(s.id)]
        if not candidates:
            # Fall back: first two body sections with substantial text
            candidates = [s for s in plan if contents.get(s.id)][:2]

        print(f"  🖼️  Figure agent assessing {len(candidates)} section(s)…")
        updates: dict = {}
        fig_no = 1

        for spec in candidates:
            text = contents.get(spec.id, "")
            spec_result = self._plan_figure(state, spec, text)
            if not spec_result.get("want") or not spec_result.get("prompt"):
                continue

            path = FIGURES_DIR / f"fig-{uuid.uuid4().hex[:8]}.png"
            saved = generate_image(self._enrich_prompt(spec_result["prompt"], state), path)
            if not saved:
                continue

            caption = self._clean(spec_result.get("caption") or "Figure")
            alt = caption.replace("[", " ").replace("]", " ")
            block = (
                f"\n\n![{alt}]({saved.resolve()})\n\n"
                f"*Figure {fig_no}: {caption}*"
            )
            updates[spec.id] = text + block
            print(f"     ✅ Figure {fig_no} → {spec.title}")
            fig_no += 1

        if not updates:
            print("     (no figures deemed necessary)")
            return {}

        merged = {**contents, **updates}
        return {"section_contents": merged}

    def generate_section_figure(
        self, state: PaperState, spec: SectionSpec, text: str, prompt: str
    ) -> str | None:
        """Generate ONE figure from an explicit prompt and return the section
        text with the figure appended (prior figures replaced). None if images
        are disabled or generation fails. Backs the per-section "Generate image".
        """
        if not settings.enable_images:
            return None
        path = FIGURES_DIR / f"fig-{uuid.uuid4().hex[:8]}.png"
        saved = generate_image(self._enrich_prompt(prompt, state), path)
        if not saved:
            return None
        caption = self._clean(f"Schematic illustrating {spec.title.lower()}")
        alt = caption.replace("[", " ").replace("]", " ")
        body = self._strip_figures(text)
        block = f"\n\n![{alt}]({saved.resolve()})\n\n*Figure: {caption}*"
        return body.rstrip() + block

    @staticmethod
    def _strip_figures(text: str) -> str:
        """Remove previously embedded figure blocks so a re-generate replaces
        rather than stacks images."""
        text = re.sub(r"\n*!\[[^\]]*\]\([^)]*\)\n*", "\n", text)
        text = re.sub(r"\n*\*Figure[^\n]*\*\n*", "\n", text)
        return text.strip()

    def _plan_figure(self, state: PaperState, spec: SectionSpec, text: str) -> dict:
        user_prompt = (spec.figure_prompt or "").strip()
        if user_prompt:
            return {
                "want": True,
                "prompt": user_prompt,
                "caption": f"Schematic illustrating {spec.title.lower()}",
            }

        try:
            messages = [
                SystemMessage(content=_SYSTEM),
                HumanMessage(
                    content=_TEMPLATE.format(
                        title=state.get("title") or state["topic"],
                        domain=state.get("domain") or "general",
                        section_title=spec.title,
                        section_text=text[:4000],
                    )
                ),
            ]
            raw = self.llm.invoke(messages).content
            match = re.search(r"\{.*\}", raw, re.DOTALL)
            return json.loads(match.group(0)) if match else {}
        except Exception as exc:
            print(f"     ⚠️  figure planning failed: {exc}")
            return {}

    @staticmethod
    def _enrich_prompt(prompt: str, state: PaperState) -> str:
        domain = state.get("domain") or "academic"
        return (
            f"{prompt}\n\nDomain: {domain}. Style: clean vector-style scientific "
            "or architectural diagram, clear labels, neutral palette, white "
            "background, suitable for a research paper figure."
        )

    @staticmethod
    def _clean(caption: str) -> str:
        return re.sub(r"\s+", " ", caption.replace("*", "")).strip()
