"""Figure agent — auto figures in first sections + optional prompt-based extras."""

from __future__ import annotations

import pathlib
import re
import uuid

from core.config import settings
from core.paths import FIGURES_DIR
from core.sections import SectionSpec, plan_from_state
from core.state import PaperState
from writing.image_gen import generate_image

AUTO_FIGURE_MAX = 2


class FigureAgent:
    section_title = "Figures"

    def __init__(self, llm=None) -> None:
        self._llm = llm  # kept for API compatibility; auto figures do not need LLM

    def __call__(self, state: PaperState) -> dict:
        if not settings.enable_images:
            print("  🖼️  Figure agent skipped (ENABLE_IMAGES=false)")
            return {}

        contents: dict = dict(state.get("section_contents") or {})
        plan = plan_from_state(state)
        with_content = [s for s in plan if contents.get(s.id)]
        if not with_content:
            return {}

        targets: list[tuple[SectionSpec, str]] = []

        # First two body sections always get a figure (custom prompt used when provided).
        auto_added = 0
        for spec in with_content:
            if auto_added >= AUTO_FIGURE_MAX:
                break
            text = contents.get(spec.id, "")
            if self._has_figure(text):
                auto_added += 1
                continue
            targets.append((spec, "auto"))
            auto_added += 1

        auto_ids = {s.id for s, _ in targets}

        # Later sections: extra figure when the user added a description (or checked extra).
        for spec in with_content[AUTO_FIGURE_MAX:]:
            if spec.id in auto_ids:
                continue
            if self._has_figure(contents.get(spec.id, "")):
                continue
            if not (spec.figure_prompt or "").strip() and not spec.include_figure:
                continue
            targets.append((spec, "extra"))

        print(f"  🖼️  Figure agent — {len(targets)} target(s) (auto up to {AUTO_FIGURE_MAX})…")
        updates: dict = {}
        fig_no = sum(
            1 for s in with_content if self._has_figure(contents.get(s.id, ""))
        ) + 1

        for spec, mode in targets:
            text = contents.get(spec.id, "")
            body = self._strip_figures(text) if (spec.figure_prompt or "").strip() else text
            prompt = self._resolve_prompt(state, spec, body, mode)
            if not prompt:
                continue

            path = FIGURES_DIR / f"fig-{uuid.uuid4().hex[:8]}.png"
            saved = generate_image(self._enrich_prompt(prompt, state), path)
            if not saved:
                continue

            caption = self._clean(f"Schematic illustrating {spec.title.lower()}")
            alt = caption.replace("[", " ").replace("]", " ")
            img_ref = self._markdown_image_ref(saved)
            block = f"\n\n![{alt}]({img_ref})\n\n*Figure {fig_no}: {caption}*"
            updates[spec.id] = body.rstrip() + block
            tag = "custom" if (spec.figure_prompt or "").strip() else mode
            print(f"     ✅ Figure {fig_no} → {spec.title} ({tag})")
            fig_no += 1

        if not updates:
            print("     (no figures generated)")
            return {}

        return {"section_contents": {**contents, **updates}}

    def generate_section_figure(
        self, state: PaperState, spec: SectionSpec, text: str, prompt: str
    ) -> str | None:
        """Generate ONE figure from an explicit prompt (re-edit / optional section)."""
        if not settings.enable_images or not (prompt or "").strip():
            return None
        path = FIGURES_DIR / f"fig-{uuid.uuid4().hex[:8]}.png"
        saved = generate_image(self._enrich_prompt(prompt.strip(), state), path)
        if not saved:
            return None
        caption = self._clean(f"Schematic illustrating {spec.title.lower()}")
        alt = caption.replace("[", " ").replace("]", " ")
        body = self._strip_figures(text)
        block = f"\n\n![{alt}]({self._markdown_image_ref(saved)})\n\n*Figure: {caption}*"
        return body.rstrip() + block

    @staticmethod
    def _markdown_image_ref(path: pathlib.Path) -> str:
        return path.name

    @staticmethod
    def _has_figure(text: str) -> bool:
        return bool(re.search(r"!\[[^\]]*\]\([^)]+\)", text))

    @staticmethod
    def _strip_figures(text: str) -> str:
        text = re.sub(r"\n*!\[[^\]]*\]\([^)]*\)\n*", "\n", text)
        text = re.sub(r"\n*\*Figure[^\n]*\*\n*", "\n", text)
        return text.strip()

    def _resolve_prompt(
        self, state: PaperState, spec: SectionSpec, text: str, mode: str
    ) -> str:
        user_prompt = (spec.figure_prompt or "").strip()
        if user_prompt:
            return user_prompt
        if mode in ("auto", "extra"):
            return (
                f"Clean professional schematic diagram for the **{spec.title}** section "
                f"of a {state.get('domain') or 'research'} paper about "
                f"{state.get('title') or state.get('topic')}. "
                f"Focus: {spec.purpose[:400]}. "
                f"Context excerpt: {text[:800]}"
            )
        return ""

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
