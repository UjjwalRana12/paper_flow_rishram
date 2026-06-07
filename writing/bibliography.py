"""Internet bibliography via the Crossref REST API.

Crossref is free, needs no API key, and returns *real* scholarly metadata
(authors, year, title, venue, DOI). Grounding the reference list in real data
is what keeps the in-text citations and the References section honest.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field

import requests

from core.config import settings

_CROSSREF_URL = "https://api.crossref.org/works"

# Keep only real scholarly works — drops peer-review records, grants, datasets,
# components and other Crossref noise that should never appear as a citation.
_ALLOWED_TYPES = {
    "journal-article",
    "proceedings-article",
    "posted-content",      # preprints (arXiv, TechRxiv, …)
    "book-chapter",
    "book",
    "monograph",
    "report",
    "dissertation",
    "reference-entry",
}


@dataclass
class Work:
    authors: list[tuple[str, str]] = field(default_factory=list)  # (family, given)
    year: str | None = None
    title: str = "Untitled"
    venue: str | None = None
    doi: str | None = None
    suffix: str = ""  # disambiguation letter, e.g. the 'a' in (Smith, 2020a)

    def dedup_key(self) -> str:
        return (self.doi or self.title).lower().strip()

    def _lead(self) -> tuple[str, str]:
        families = [fam for fam, _ in self.authors if fam]
        lead = families[0] if families else self.title.split()[0]
        return lead.lower(), (self.year or "n.d.")

    @property
    def _year(self) -> str:
        return (self.year or "n.d.") + self.suffix

    def in_text(self) -> str:
        """Author-year token writers must copy verbatim, e.g. '(Smith et al., 2020a)'."""
        families = [fam for fam, _ in self.authors if fam]
        if not families:
            return f"({self.title.split()[0]}, {self._year})"
        if len(families) == 1:
            return f"({families[0]}, {self._year})"
        if len(families) == 2:
            return f"({families[0]} & {families[1]}, {self._year})"
        return f"({families[0]} et al., {self._year})"

    def apa(self) -> str:
        names = []
        for fam, given in self.authors:
            initials = " ".join(f"{p[0]}." for p in given.split() if p) if given else ""
            names.append(f"{fam}, {initials}".strip().rstrip(",") if fam else given)
        if not names:
            authors_str = "Unknown author"
        elif len(names) == 1:
            authors_str = names[0]
        else:
            authors_str = ", ".join(names[:-1]) + ", & " + names[-1]

        out = f"{authors_str} ({self._year}). {self.title}."
        if self.venue:
            out += f" *{self.venue}*."
        if self.doi:
            out += f" https://doi.org/{self.doi}"
        return out


def _disambiguate(works: list[Work]) -> list[Work]:
    """Append a/b/c suffixes when works share an author-year token."""
    groups: dict[tuple[str, str], list[Work]] = defaultdict(list)
    for w in works:
        groups[w._lead()].append(w)
    for group in groups.values():
        if len(group) > 1:
            for i, w in enumerate(group):
                w.suffix = chr(ord("a") + i)
    return works


def _parse_item(item: dict) -> Work:
    authors = [
        (a.get("family", "").strip(), a.get("given", "").strip())
        for a in item.get("author", [])
    ]
    title_list = item.get("title") or ["Untitled"]
    venue_list = item.get("container-title") or []
    parts = item.get("issued", {}).get("date-parts", [[None]])
    year = str(parts[0][0]) if parts and parts[0] and parts[0][0] else None
    return Work(
        authors=authors,
        year=year,
        title=title_list[0],
        venue=venue_list[0] if venue_list else None,
        doi=item.get("DOI"),
    )


def crossref_search(query: str, rows: int = 3) -> list[Work]:
    headers = {
        "User-Agent": f"z_Research_paper/1.0 (mailto:{settings.crossref_mailto})"
    }
    params = {
        "query": query,
        "rows": rows,
        "select": "DOI,title,author,issued,container-title,type",
    }
    resp = requests.get(_CROSSREF_URL, params=params, headers=headers, timeout=20)
    resp.raise_for_status()
    items = resp.json().get("message", {}).get("items", [])
    return [
        _parse_item(it)
        for it in items
        if it.get("type", "journal-article") in _ALLOWED_TYPES
    ]


def gather_sources(queries: list[str], max_sources: int) -> list[Work]:
    """Run Crossref queries in parallel, dedupe, and cap the total."""
    from concurrent.futures import ThreadPoolExecutor, as_completed

    seen: set[str] = set()
    out: list[Work] = []

    def _fetch(query: str) -> list[Work]:
        return crossref_search(query, rows=4)

    with ThreadPoolExecutor(max_workers=min(6, len(queries) or 1)) as pool:
        futures = {pool.submit(_fetch, q): q for q in queries}
        for fut in as_completed(futures):
            query = futures[fut]
            try:
                works = fut.result()
            except Exception as exc:
                print(f"     ⚠️  Crossref query failed ({query!r}): {exc}")
                continue
            for work in works:
                key = work.dedup_key()
                if key in seen:
                    continue
                seen.add(key)
                out.append(work)
                if len(out) >= max_sources:
                    pool.shutdown(wait=False, cancel_futures=True)
                    return _disambiguate(out)
    return _disambiguate(out)


def render_for_writers(sources: list[Work]) -> str:
    """Citation tokens for writers — titles deliberately withheld.

    Passing full paper titles is the #1 cause of Turnitin hits (models copy
    title phrasing). Writers get tokens only; they must paraphrase ideas.
    """
    if not sources:
        return ""
    lines = [
        "Available sources — cite ONLY these using the EXACT in-text token.",
        "You were NOT given titles or abstracts. Synthesise each source's "
        "likely contribution in fully original wording; never guess or quote "
        "paper titles:",
    ]
    for w in sources:
        kind = w.venue or "scholarly work"
        lines.append(f"- {w.in_text()} — {kind} ({w.year or 'n.d.'})")
    return "\n".join(lines)


def render_references(sources: list[Work]) -> str:
    """The final, formatted References section (Markdown)."""
    if not sources:
        return "*No external sources were retrieved for this draft.*"
    ordered = sorted(
        sources,
        key=lambda w: (
            (w.authors[0][0].lower() if w.authors and w.authors[0][0] else w.title.lower()),
            w.year or "",
        ),
    )
    note = (
        "*References retrieved live via the Crossref API; confirm each entry "
        "before submission.*"
    )
    return note + "\n\n" + "\n\n".join(w.apa() for w in ordered)
