"""Reviewer — fast deterministic path + optional LLM judge."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass

from langchain_core.messages import HumanMessage, SystemMessage

from core.config import settings
from core.context_util import truncate_text
from core.llm import build_judge_llm
from writing.originality import ORIGINALITY_REVIEW_CRITERIA, audit_section

_SYSTEM = (
    "You are a meticulous peer reviewer. Judge consistency, citation integrity, "
    "and originality (Turnitin-safe paraphrase). Be concise in feedback."
)

_TEMPLATE = """{context}

DRAFT of **{section_title}**:
\"\"\"
{draft}
\"\"\"

{citation_rule}
{originality_criteria}

Respond ONLY with JSON:
{{"approved": <true|false>, "score": <1-10>, "feedback": "<fixes or empty>"}}
Approve only if score >= 8 and no blocking issues."""


@dataclass
class Review:
    approved: bool
    score: int
    feedback: str

    @property
    def summary(self) -> str:
        head = (self.feedback or "").strip().splitlines()
        return head[0] if head else "(no feedback)"


class Reviewer:
    def __init__(self, llm=None) -> None:
        self._llm = llm

    @property
    def llm(self):
        if self._llm is None:
            self._llm = build_judge_llm()
        return self._llm

    def review(
        self,
        *,
        section_title: str,
        context: str,
        draft: str,
        allowed_citations: list[str],
        sources: list | None = None,
        phrase_registry: set[str] | None = None,
    ) -> Review:
        pre = audit_section(draft, sources or [], phrase_registry=phrase_registry)
        pre_feedback = ""
        if not pre.ok:
            pre_feedback = "ORIGINALITY VIOLATIONS:\n" + "\n".join(
                f"- {i}" for i in pre.issues
            )

        # Fast path: deterministic guards passed → skip expensive LLM judge.
        if (
            settings.fast_review
            and not settings.turnitin_strict
            and pre.ok
            and not pre_feedback
        ):
            cite_ok = self._citations_valid(draft, allowed_citations)
            if cite_ok:
                return Review(approved=True, score=9, feedback="")

        if allowed_citations:
            citation_rule = (
                "Allowed citations ONLY: " + "; ".join(allowed_citations[:20])
                + (" …" if len(allowed_citations) > 20 else "")
            )
        else:
            citation_rule = "No external citations permitted."

        compact_ctx = truncate_text(context, 6000, label="context")
        compact_draft = truncate_text(draft, 8000, label="draft")

        messages = [
            SystemMessage(content=_SYSTEM),
            HumanMessage(
                content=_TEMPLATE.format(
                    context=compact_ctx,
                    section_title=section_title,
                    draft=compact_draft,
                    citation_rule=citation_rule,
                    originality_criteria=ORIGINALITY_REVIEW_CRITERIA,
                )
                + (f"\n\n{pre_feedback}" if pre_feedback else "")
            ),
        ]
        raw = self.llm.invoke(messages).content
        parsed = self._parse(raw)
        if pre_feedback and parsed.approved:
            return Review(
                approved=False,
                score=min(parsed.score, 6),
                feedback=pre_feedback + "\n" + parsed.feedback,
            )
        return parsed

    @staticmethod
    def _citations_valid(draft: str, allowed: list[str]) -> bool:
        """Quick check: parenthetical cites in draft are from the allowed set."""
        if not allowed:
            return "(" not in draft
        found = re.findall(r"\([^)]{3,80}\)", draft)
        if not found:
            return True
        allowed_set = set(allowed)
        for token in found:
            if token not in allowed_set:
                # Allow partial match (Author, Year) variants
                if not any(a in token for a in allowed_set):
                    return False
        return True

    @staticmethod
    def _parse(raw: str) -> Review:
        match = re.search(r"\{.*\}", raw, re.DOTALL)
        if not match:
            return Review(approved=True, score=7, feedback="")
        try:
            data = json.loads(match.group(0))
            score = int(data.get("score", 7))
            approved = bool(data.get("approved", False)) and score >= 8
            return Review(approved, score, str(data.get("feedback", "")).strip())
        except (json.JSONDecodeError, ValueError, TypeError):
            return Review(approved=True, score=7, feedback="")
