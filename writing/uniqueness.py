"""Cross-paper uniqueness — keeps every section phrased differently.

Similarity search (Turnitin) flags repeated phrases within a document AND matches
to published text. This module tracks phrases already used in the paper and
forces each new section to use fresh wording.
"""

from __future__ import annotations

import re
from collections import Counter

# Very common academic bigrams/trigrams — allowed to repeat.
_COMMON = {
    "of the", "in the", "and the", "to the", "for the", "on the",
    "it is", "this is", "there is", "as well", "as a", "in a",
    "of a", "can be", "has been", "have been", "such as",
    "based on", "due to", "related to", "part of",
}

UNIQUE_WRITING_RULES = """UNIQUENESS (similarity-search + AI-detection safe):
- This paper must read as wholly original — no phrase reused from earlier sections.
- Use a distinctive authorial voice; avoid generic academic boilerplate entirely.
- Prefer concrete, specific claims over vague generalities.
- Never mirror sentence patterns from prior sections (vary syntax every paragraph).
- Choose unexpected but precise vocabulary — not the first cliché that comes to mind.
- Each section should feel independently authored, not copy-pasted from a template.
- Avoid symmetrical paragraph structures (problem → solution → benefit) repeated across sections.
- Mix active and passive voice deliberately; vary sentence length within each paragraph.
- Do not start consecutive sentences with the same word or grammatical pattern.
- Write as a specific scholar with a point of view — not a neutral AI summariser."""


def _normalize(text: str) -> str:
    return re.sub(r"\s+", " ", text.lower().strip())


def significant_ngrams(text: str, n: int = 5) -> set[str]:
    try:
        from core.config import settings
        if settings.turnitin_strict and n == 5:
            n = 4
    except Exception:
        pass
    words = re.findall(r"[a-z]{3,}", text.lower())
    if len(words) < n:
        return set()
    grams = {" ".join(words[i : i + n]) for i in range(len(words) - n + 1)}
    return {g for g in grams if g not in _COMMON and len(g) > 18}


def build_phrase_registry(*texts: str, n: int = 5) -> set[str]:
    out: set[str] = set()
    for t in texts:
        if t:
            out |= significant_ngrams(t, n)
    return out


def check_internal_reuse(text: str, registry: set[str]) -> list[str]:
    """Phrases in `text` that already appeared in earlier sections."""
    if not registry:
        return []
    hits: list[str] = []
    for gram in significant_ngrams(text):
        if gram in registry:
            hits.append(f'repeated phrase from earlier in paper: "{gram}"')
    return hits[:6]


def check_overused_words(text: str, threshold: float | None = None) -> list[str]:
    """Flag content words repeated too often (reads as non-unique / template)."""
    if threshold is None:
        try:
            from core.config import settings
            threshold = 0.035 if settings.turnitin_strict else 0.04
        except Exception:
            threshold = 0.04
    words = re.findall(r"[a-z]{5,}", text.lower())
    if len(words) < 80:
        return []
    counts = Counter(words)
    total = len(words)
    bad = [
        w for w, c in counts.most_common(8)
        if c / total > threshold and w not in {
            "which", "their", "these", "those", "through", "between",
            "within", "during", "under", "other", "about",
        }
    ]
    if bad:
        return [f'overused word "{bad[0]}" ({counts[bad[0]]}x) — vary vocabulary']
    return []


def forbidden_phrases_prompt(registry: set[str], limit: int = 25) -> str:
    if not registry:
        return ""
    sample = sorted(registry)[:limit]
    lines = "\n".join(f'  - "{p}"' for p in sample)
    return (
        "Phrases ALREADY used in earlier sections — do NOT reuse any of these "
        f"(or close variants):\n{lines}"
    )
