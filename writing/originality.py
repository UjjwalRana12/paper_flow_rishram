"""Turnitin pass optimisation — no external similarity API.

Goal: prose that is paraphrased throughout so it is likely to pass Turnitin when
you submit the PDF yourself. We prevent copying; we do not measure similarity.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from writing.bibliography import Work
from writing.uniqueness import (
    UNIQUE_WRITING_RULES,
    build_phrase_registry,
    check_internal_reuse,
    check_overused_words,
)

# Phrases that commonly trigger high similarity or AI-detection flags.
_BANNED_PHRASES = (
    "in recent years",
    "in recent times",
    "it is important to note",
    "it is worth noting",
    "it should be noted",
    "plays a crucial role",
    "plays a vital role",
    "plays a significant role",
    "a growing body of literature",
    "a growing body of research",
    "this paper aims to",
    "this study aims to",
    "the purpose of this paper",
    "the purpose of this study",
    "in today's world",
    "in today's society",
    "in the realm of",
    "in the field of",
    "delve into",
    "delving into",
    "it is evident that",
    "it is clear that",
    "needless to say",
    "at the end of the day",
    "a plethora of",
    "in conclusion, this paper",
    "in conclusion, this study",
    "this study seeks to",
    "this paper seeks to",
    "groundbreaking research",
    "cutting-edge",
    "state-of-the-art",
    "rapidly evolving",
    "shed light on",
    "sheds light on",
    "pave the way",
    "opens up new avenues",
    "numerous studies have shown",
    "extensive research has been conducted",
    "as mentioned earlier",
    "as discussed above",
    "it can be argued that",
    "from a holistic perspective",
    "holistic approach",
    "multifaceted",
    "paradigm shift",
    "leverage",
    "utilize",
    "facilitate",
    "furthermore, it is",
    "moreover, it is",
    "it is imperative",
    "in an era of",
    "the landscape of",
    "a comprehensive overview",
    "this underscores",
    "cannot be overstated",
    "serves as a",
    "plays a pivotal role",
    "in light of",
    "with regard to",
    "in terms of",
    "a nuanced understanding",
    "robust framework",
    "synergistic",
    "transformative potential",
    # Common AI-detector trigger phrases
    "it is essential to",
    "it is crucial to",
    "it is critical to",
    "this highlights the importance",
    "this demonstrates the importance",
    "a key takeaway",
    "in summary,",
    "to summarize,",
    "overall, this",
    "in essence,",
    "at its core,",
    "fundamentally,",
    "broadly speaking,",
    "it is no surprise that",
    "it goes without saying",
    "a testament to",
    "a wide range of",
    "a variety of",
    "myriad",
    "tapestry of",
    "intricate interplay",
    "rich tapestry",
    "ever-evolving",
    "ever changing",
    "in the ever",
    "navigate the complexities",
    "navigating the complexities",
    "foster a",
    "fostering a",
    "underscores the need",
    "serves to highlight",
    "sheds valuable light",
    "offers valuable insights",
    "provides valuable insights",
    "remains to be seen",
    "it bears noting",
    "notably,",
    "importantly,",
    "crucially,",
    "significantly,",
    "firstly,",
    "secondly,",
    "thirdly,",
    "lastly,",
    "in today's fast",
    "in an increasingly",
    "the advent of",
    "the rise of",
    "the proliferation of",
    "the intersection of",
    "the confluence of",
    "the nexus of",
    "the dichotomy between",
    "the juxtaposition of",
    "the implications of this",
    "the ramifications of",
    "the significance of this",
    "the potential to revolutionize",
    "game-changing",
    "ground-breaking",
    "next-generation",
    "best-in-class",
    "world-class",
    "double-edged sword",
    "tip of the iceberg",
    "silver lining",
    "perfect storm",
    "perfect example",
    "compelling evidence suggests",
    "research suggests that",
    "studies suggest that",
    "it has been shown that",
    "it is widely accepted",
    "it is well established",
    "it is well known",
    "as we have seen",
    "as previously mentioned",
    "as noted above",
    "as outlined above",
    "as discussed previously",
)

# Transition openers that AI text overuses — checked separately for density.
_AI_TRANSITIONS = (
    "furthermore", "moreover", "additionally", "in addition", "however",
    "therefore", "thus", "hence", "consequently", "nevertheless",
    "nonetheless", "accordingly", "in contrast", "on the other hand",
    "in conclusion", "to conclude", "in summary", "overall",
)

AI_SAFE_WRITING_RULES = """AI-DETECTION SAFE (mandatory — GPTZero / Turnitin AI / Copyleaks):
- Write with human burstiness: mix very short sentences (5–8 words) with longer ones (25–35 words).
- Never open more than one sentence in five with Furthermore/Moreover/Additionally/However/Therefore.
- Avoid numbered rhetorical lists (Firstly… Secondly…) and bullet-style prose in body text.
- Include at least one concrete detail, number, named entity, or field-specific term per paragraph.
- Allow slight asymmetry — not every paragraph needs the same shape or word count.
- Prefer plain Anglo-Saxon verbs (show, build, test) over Latinate filler (demonstrate, facilitate, utilize).
- Do not sound like a neutral encyclopaedia summary; write as one researcher making an argument.
- No em-dash chains or triple-adjective stacks ("innovative, comprehensive, and robust")."""

ORIGINALITY_WRITING_RULES = """TURNITIN-SAFE WRITING (mandatory):
- Every sentence must use fresh, author-owned wording. Cite ideas — never copy phrasing.
- Paraphrase all literature completely: new sentence structure AND new vocabulary.
- Vary how sentences begin; mix short and long sentences; avoid parallel templates.
- Do NOT reproduce 3+ consecutive words from any source metadata.
- Avoid stock academic filler, generic AI phrases, and repeated paragraph patterns.
- Write like one careful human scholar — precise, specific, not boilerplate.
- Quoted material is forbidden except in-text citation tokens like (Smith, 2020).

""" + AI_SAFE_WRITING_RULES + "\n" + UNIQUE_WRITING_RULES

ORIGINALITY_REVIEW_CRITERIA = """5. TURNITIN-SAFE ORIGINALITY (blocking if failed):
   - No 3+ word phrase copied from source titles or venue names.
   - No banned template / AI phrases.
   - No repetitive sentence openings across consecutive sentences.
   - Citations only use allowed tokens; all surrounding prose is fully paraphrased.
   Reject unless the section would likely pass plagiarism detection.
6. UNIQUENESS (blocking if failed):
   - No phrase reused from earlier sections in this paper.
   - Distinctive voice — not generic template prose.
   - Varied vocabulary; no single content word overused.
7. AI-DETECTION SAFE (blocking if failed):
   - Sentence length varies (not uniform 15–20 word sentences throughout).
   - Transition-word openers used sparingly.
   - No listicle / Firstly-Secondly structure; reads like human academic prose.
   Reject if the section would likely flag on AI writing detectors."""

HUMANIZE_RULES = """Humanize pass (similarity + AI detectors):
Rephrase wording throughout while keeping every fact, argument, and citation token
identical. Change at least half of each sentence's surface wording. Remove any
template or AI-sounding phrasing. Inject burstiness — one short punchy sentence
per paragraph. Do not add or remove claims."""

AI_HUMANIZE_RULES = """Final AI-shield pass:
Even if the prose is accurate, rewrite so it reads unmistakably human-written.
Break uniform rhythm. Replace transition-word sentence openers with varied syntax.
Swap Latinate verbs for plain ones where possible. Keep citation tokens exact."""


@dataclass
class OriginalityReport:
    ok: bool
    issues: list[str]

    @property
    def summary(self) -> str:
        return "; ".join(self.issues[:3]) if self.issues else ""


def _normalize(text: str) -> str:
    return re.sub(r"\s+", " ", text.lower().strip())


def _word_ngrams(text: str, n: int) -> set[str]:
    words = re.findall(r"[a-z0-9]+", text.lower())
    if len(words) < n:
        return set()
    return {" ".join(words[i : i + n]) for i in range(len(words) - n + 1)}


def _ngram_size() -> int:
    try:
        from core.config import settings
        return 3 if settings.turnitin_strict else 4
    except Exception:
        return 3


def source_title_ngrams(sources: list[Work], n: int | None = None) -> set[str]:
    n = n or _ngram_size()
    out: set[str] = set()
    for w in sources:
        out |= _word_ngrams(_normalize(w.title), n)
        if w.venue:
            out |= _word_ngrams(_normalize(w.venue), n)
    stop = {
        "of the", "in the", "and the", "for the", "on the", "to the",
        "in a", "of a", "and a", "is a", "as a",
    }
    min_len = 10 if n <= 3 else 12
    return {g for g in out if len(g) >= min_len and g not in stop}


def check_banned_phrases(text: str) -> list[str]:
    low = text.lower()
    return [p for p in _BANNED_PHRASES if p in low]


def check_source_overlap(text: str, sources: list[Work]) -> list[str]:
    if not sources:
        return []
    draft = _normalize(text)
    hits: list[str] = []
    for gram in source_title_ngrams(sources):
        if gram in draft:
            hits.append(f'lifted phrase from literature: "{gram}"')
    return hits[:8]


def check_repetitive_openers(text: str) -> list[str]:
    """Flag sections where too many sentences start the same way."""
    sentences = re.split(r"(?<=[.!?])\s+", text.strip())
    if len(sentences) < 4:
        return []
    openers: list[str] = []
    for s in sentences:
        words = re.findall(r"[A-Za-z]+", s)
        if len(words) >= 2:
            openers.append(f"{words[0].lower()} {words[1].lower()}")
    if not openers:
        return []
    from collections import Counter
    counts = Counter(openers)
    bad = [o for o, c in counts.items() if c >= 3]
    if bad:
        return [f'repetitive sentence openings: "{bad[0]}" used {counts[bad[0]]}x']
    return []


def _sentence_word_counts(text: str) -> list[int]:
    sentences = re.split(r"(?<=[.!?])\s+", text.strip())
    counts: list[int] = []
    for s in sentences:
        words = re.findall(r"[A-Za-z0-9]+", s)
        if len(words) >= 4:
            counts.append(len(words))
    return counts


def check_uniform_sentences(text: str) -> list[str]:
    """AI text often has very uniform sentence length."""
    counts = _sentence_word_counts(text)
    if len(counts) < 8:
        return []
    mean = sum(counts) / len(counts)
    variance = sum((c - mean) ** 2 for c in counts) / len(counts)
    std = variance ** 0.5
    if std < 4.5:
        return [f"sentence length too uniform (std {std:.1f}) — vary rhythm for AI detectors"]
    return []


def check_transition_density(text: str) -> list[str]:
    """Flag overuse of AI-favourite transition openers."""
    sentences = re.split(r"(?<=[.!?])\s+", text.strip())
    if len(sentences) < 6:
        return []
    hits = 0
    for s in sentences:
        low = s.lower().strip()
        for t in _AI_TRANSITIONS:
            if low.startswith(t):
                hits += 1
                break
    ratio = hits / len(sentences)
    if ratio > 0.22:
        return [f"too many transition-word openers ({hits}/{len(sentences)}) — reads AI-generated"]
    return []


def check_enumeration_patterns(text: str) -> list[str]:
    """Flag Firstly/Secondly listicle structure common in AI output."""
    low = text.lower()
    markers = ("firstly,", "secondly,", "thirdly,", "fourthly,", "lastly,", "first,", "second,", "third,")
    found = sum(1 for m in markers if m in low)
    if found >= 2:
        return ["listicle enumeration pattern (Firstly/Secondly…) — rewrite as flowing prose"]
    return []


def check_ai_patterns(text: str) -> list[str]:
    """Combined AI-detector heuristics."""
    issues: list[str] = []
    issues.extend(check_uniform_sentences(text))
    issues.extend(check_transition_density(text))
    issues.extend(check_enumeration_patterns(text))
    return issues


def audit_section(
    text: str,
    sources: list[Work],
    phrase_registry: set[str] | None = None,
) -> OriginalityReport:
    issues: list[str] = []
    issues.extend(f'template phrase: "{p}"' for p in check_banned_phrases(text))
    issues.extend(check_source_overlap(text, sources))
    issues.extend(check_repetitive_openers(text))
    issues.extend(check_overused_words(text))
    issues.extend(check_ai_patterns(text))
    if phrase_registry:
        issues.extend(check_internal_reuse(text, phrase_registry))
    return OriginalityReport(ok=not issues, issues=issues)


def audit_full_paper(
    section_contents: dict[str, str],
    abstract: str | None,
    sources: list[Work],
    *,
    ordered_ids: list[str] | None = None,
) -> OriginalityReport:
    issues: list[str] = []
    registry: set[str] = set()
    ids = ordered_ids or list(section_contents.keys())

    for sid in ids:
        text = section_contents.get(sid)
        if not text:
            continue
        rep = audit_section(text, sources, phrase_registry=registry)
        for i in rep.issues:
            issues.append(f"[{sid}] {i}")
        registry |= build_phrase_registry(text)

    if abstract:
        rep = audit_section(abstract, sources, phrase_registry=registry)
        for i in rep.issues:
            issues.append(f"[abstract] {i}")

    return OriginalityReport(ok=not issues, issues=issues)
