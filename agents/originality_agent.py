"""Uniqueness pass — only rewrites sections that fail guards (cost-efficient)."""

from __future__ import annotations

from langchain_core.messages import HumanMessage, SystemMessage

from writing.bibliography import Work
from core.config import settings
from core.context_util import truncate_text
from core.llm import build_writer_llm
from writing.originality import (
    AI_HUMANIZE_RULES,
    HUMANIZE_RULES,
    ORIGINALITY_WRITING_RULES,
    audit_full_paper,
    audit_section,
    failing_section_ids,
)
from core.sections import plan_from_state
from core.state import PaperState
from writing.uniqueness import UNIQUE_WRITING_RULES, build_phrase_registry, forbidden_phrases_prompt

_SYSTEM = (
    "Expert editor for Turnitin-safe, AI-detector-safe unique prose. Rephrase fully; "
    "keep citation tokens and facts exact."
)

_COMBINED = """{rules}
{unique}

{forbidden}

Section: **{title}**
Issues: {issues}

Rewrite uniquely (citations unchanged):
\"\"\"
{text}
\"\"\"

Return ONLY prose."""


class OriginalityAgent:
    section_title = "Uniqueness Pass"

    def __init__(self, llm=None) -> None:
        self._llm = llm

    @property
    def llm(self):
        if self._llm is None:
            self._llm = build_writer_llm(temperature=0.58)
        return self._llm

    def __call__(self, state: PaperState) -> dict:
        if not settings.enable_originality_polish:
            return {"turnitin_ready": False}

        sources: list[Work] = state.get("sources") or []
        contents: dict = dict(state.get("section_contents") or {})
        plan = plan_from_state(state)
        ordered_ids = [s.id for s in plan]
        registry: set[str] = set(state.get("phrase_registry") or [])

        print("  🔍 Uniqueness + AI-shield pass…")
        rewrites = 0

        for spec in plan:
            text = contents.get(spec.id)
            if not text:
                continue
            updated, n = self._ensure_clean(spec.title, text, sources, registry)
            rewrites += n
            if not settings.humanize_only_if_needed:
                updated = self._ai_shield(spec.title, updated, registry)
                rewrites += 1
                updated, n2 = self._fix_if_broken(
                    spec.title, updated, sources, registry,
                )
                rewrites += n2
            contents[spec.id] = updated
            registry |= build_phrase_registry(updated)

        abstract_out = state.get("abstract")
        if abstract_out:
            abstract_out, n = self._ensure_clean("Abstract", abstract_out, sources, registry)
            rewrites += n
            if not settings.humanize_only_if_needed:
                abstract_out = self._ai_shield("Abstract", abstract_out, registry)
                rewrites += 1
                abstract_out, n2 = self._fix_if_broken(
                    "Abstract", abstract_out, sources, registry,
                )
                rewrites += n2
            registry |= build_phrase_registry(abstract_out)

        contents, abstract_out, rewrites = self._certify_paper(
            contents,
            abstract_out,
            sources,
            ordered_ids,
            plan,
            registry,
            rewrites,
        )

        report = audit_full_paper(contents, abstract_out, sources, ordered_ids=ordered_ids)
        ready = report.ok

        if ready:
            print(f"  ✅ similarity + AI-shield safe ({rewrites} LLM rewrite(s))")
        else:
            print(f"  ⚠️  {len(report.issues)} issue(s) — review before submit")
            for issue in report.issues[:4]:
                print(f"     • {issue}")

        out: dict = {
            "section_contents": contents,
            "turnitin_ready": ready,
            "phrase_registry": list(registry),
        }
        if abstract_out is not None:
            out["abstract"] = abstract_out
        return out

    def humanize_section(
        self,
        title: str,
        text: str,
        *,
        sources: list[Work] | None = None,
        registry: set[str] | None = None,
    ) -> str:
        """De-AI a single section: fix originality issues + force human rhythm.

        Used by the per-section "Remove AI" action — keeps facts and citation
        tokens intact while rewriting AI-sounding prose.
        """
        reg = set(registry or [])
        cleaned, _ = self._ensure_clean(title, text, sources or [], reg)
        return self._ai_shield(title, cleaned, reg)

    def polish_section(
        self,
        title: str,
        text: str,
        *,
        sources: list[Work] | None = None,
        registry: set[str] | None = None,
    ) -> tuple[str, set[str]]:
        """Uniqueness + optional AI-shield for one section (re-edit path)."""
        reg = set(registry or [])
        updated, _ = self._ensure_clean(title, text, sources or [], reg)
        if not settings.humanize_only_if_needed:
            updated = self._ai_shield(title, updated, reg)
        reg |= build_phrase_registry(updated)
        return updated, reg

    def _fix_if_broken(
        self,
        title: str,
        text: str,
        sources: list[Work],
        registry: set[str],
    ) -> tuple[str, int]:
        """AI-shield can reintroduce template phrasing — scrub again if needed."""
        if audit_section(text, sources, phrase_registry=registry).ok:
            return text, 0
        return self._ensure_clean(title, text, sources, registry)

    def _certify_paper(
        self,
        contents: dict,
        abstract_out: str | None,
        sources: list[Work],
        ordered_ids: list[str],
        plan,
        registry: set[str],
        rewrites: int,
    ) -> tuple[dict, str | None, int]:
        """Extra passes on sections that still fail full-paper guards."""
        for _ in range(settings.originality_cert_rounds):
            report = audit_full_paper(
                contents, abstract_out, sources, ordered_ids=ordered_ids,
            )
            if report.ok:
                break
            failing = failing_section_ids(report.issues)
            if not failing:
                break

            for spec in plan:
                if spec.id not in failing:
                    continue
                text = contents.get(spec.id)
                if not text:
                    continue
                updated, n = self._ensure_clean(spec.title, text, sources, registry)
                rewrites += n
                if not settings.humanize_only_if_needed:
                    updated = self._ai_shield(spec.title, updated, registry)
                    rewrites += 1
                    updated, n2 = self._fix_if_broken(
                        spec.title, updated, sources, registry,
                    )
                    rewrites += n2
                contents[spec.id] = updated
                registry |= build_phrase_registry(updated)

            if "abstract" in failing and abstract_out:
                updated, n = self._ensure_clean("Abstract", abstract_out, sources, registry)
                rewrites += n
                if not settings.humanize_only_if_needed:
                    updated = self._ai_shield("Abstract", updated, registry)
                    rewrites += 1
                    updated, n2 = self._fix_if_broken(
                        "Abstract", updated, sources, registry,
                    )
                    rewrites += n2
                abstract_out = updated
                registry |= build_phrase_registry(abstract_out)

        return contents, abstract_out, rewrites

    def _ensure_clean(
        self, title: str, text: str, sources: list[Work], registry: set[str]
    ) -> tuple[str, int]:
        llm_calls = 0
        current = text
        for rnd in range(1, settings.originality_rounds + 1):
            report = audit_section(current, sources, phrase_registry=registry)
            if report.ok:
                return current, llm_calls
            # One combined rewrite (humanize + fix) per round — not two calls.
            current = self._rewrite(title, current, report.issues, registry)
            llm_calls += 1
        return current, llm_calls

    def _rewrite(
        self, title: str, text: str, issues: list[str], registry: set[str]
    ) -> str:
        try:
            body = truncate_text(text, 10000, label="section")
            messages = [
                SystemMessage(content=_SYSTEM),
                HumanMessage(
                    content=_COMBINED.format(
                        rules=ORIGINALITY_WRITING_RULES,
                        unique=UNIQUE_WRITING_RULES + "\n" + HUMANIZE_RULES,
                        forbidden=forbidden_phrases_prompt(registry),
                        title=title,
                        issues="\n".join(f"- {i}" for i in issues),
                        text=body,
                    )
                ),
            ]
            return self.llm.invoke(messages).content.strip()
        except Exception as exc:
            print(f"     ⚠️  rewrite failed ({title}): {exc}")
            return text

    def _ai_shield(self, title: str, text: str, registry: set[str]) -> str:
        """Mandatory final pass — humanize rhythm even when guards pass."""
        try:
            body = truncate_text(text, 10000, label="section")
            messages = [
                SystemMessage(content=_SYSTEM),
                HumanMessage(
                    content=(
                        f"{ORIGINALITY_WRITING_RULES}\n{AI_HUMANIZE_RULES}\n\n"
                        f"{forbidden_phrases_prompt(registry)}\n\n"
                        f"Section: **{title}**\n\n"
                        f"Rewrite for human-like rhythm (citations unchanged):\n\"\"\"\n{body}\n\"\"\"\n\n"
                        "Return ONLY prose."
                    )
                ),
            ]
            return self.llm.invoke(messages).content.strip()
        except Exception as exc:
            print(f"     ⚠️  AI-shield failed ({title}): {exc}")
            return text
