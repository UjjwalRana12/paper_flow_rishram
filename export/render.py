"""Render the finished Markdown paper to HTML preview and PDF."""

from __future__ import annotations

import base64
import pathlib
import re

import markdown as md
from fpdf import FPDF

from core.paths import FIGURES_DIR, OUTPUT_DIR, ROOT
from export.paper_templates import get_print_template

_IMG_WIDTH = 460
_IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".gif", ".webp"}

_REPLACEMENTS = {
    "‘": "'", "’": "'", "“": '"', "”": '"',
    "–": "-", "—": "--", "…": "...", "•": "-",
    "−": "-", "\u00a0": " ", "\u2009": " ", "\u200b": "",
    "′": "'", "″": '"',
}


def _to_latin1(text: str) -> str:
    for bad, good in _REPLACEMENTS.items():
        text = text.replace(bad, good)
    return text.encode("latin-1", "replace").decode("latin-1")


def markdown_to_html_body(markdown_text: str) -> str:
    html = md.markdown(markdown_text, extensions=["extra", "sane_lists"])
    return _to_latin1(html)


def _resolve_image_path(raw: str) -> pathlib.Path | None:
    p = pathlib.Path(raw)
    if p.is_absolute() and p.exists():
        return p
    for base in (FIGURES_DIR, OUTPUT_DIR, ROOT):
        candidate = base / raw
        if candidate.exists():
            return candidate
        candidate = base / p.name
        if candidate.exists():
            return candidate
    return None


def _inline_local_images(markdown_text: str) -> str:
    """Embed figure files as data URLs so browser preview iframes can render them."""

    def repl(match: re.Match[str]) -> str:
        alt, url = match.group(1), match.group(2).strip()
        if url.startswith(("http://", "https://", "data:")):
            return match.group(0)
        path = _resolve_image_path(url)
        if not path or path.suffix.lower() not in _IMAGE_SUFFIXES:
            return match.group(0)
        mime = {
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".gif": "image/gif",
            ".webp": "image/webp",
        }.get(path.suffix.lower(), "image/png")
        encoded = base64.b64encode(path.read_bytes()).decode("ascii")
        return f"![{alt}](data:{mime};base64,{encoded})"

    return re.sub(r"!\[([^\]]*)\]\(([^)]+)\)", repl, markdown_text)


_AUDIT_HIGHLIGHT_CSS = """
mark.audit-flag {
  background: #fef3c7;
  border-bottom: 2px solid #f59e0b;
  padding: 0 1px;
  border-radius: 2px;
}
mark.audit-flag-severe {
  background: #fee2e2;
  border-bottom: 2px solid #ef4444;
  padding: 0 1px;
  border-radius: 2px;
}
.audit-legend {
  position: sticky;
  top: 0;
  z-index: 10;
  margin: 0 0 1.25rem;
  padding: 0.65rem 0.85rem;
  border: 1px solid #fde68a;
  border-radius: 8px;
  background: #fffbeb;
  font-family: Inter, system-ui, sans-serif;
  font-size: 12px;
  color: #92400e;
}
.audit-legend strong { color: #78350f; }
"""


def apply_audit_highlights(
    html: str,
    *,
    moderate: list[str] | None = None,
    severe: list[str] | None = None,
    max_per_term: int = 8,
) -> str:
    """Wrap flagged phrases in preview HTML for visual audit map."""
    moderate = moderate or []
    severe = severe or []
    if not moderate and not severe:
        return html

    def wrap(text: str, terms: list[str], css_class: str) -> str:
        for term in sorted(set(terms), key=len, reverse=True):
            if len(term) < 4:
                continue
            pattern = re.compile(re.escape(term), re.IGNORECASE)

            def repl(match: re.Match[str]) -> str:
                return (
                    f'<mark class="{css_class}" title="Flagged by pre-submission audit">'
                    f"{match.group(0)}</mark>"
                )

            text, _ = pattern.subn(repl, text, count=max_per_term)
        return text

    html = wrap(html, severe, "audit-flag-severe")
    html = wrap(html, moderate, "audit-flag")
    return html


def render_preview_html(
    markdown_text: str,
    template_id: str = "classic",
    *,
    audit_highlights: list[str] | None = None,
    audit_severe: list[str] | None = None,
) -> str:
    """Full HTML page for in-browser preview."""
    tpl = get_print_template(template_id)
    body = markdown_to_html_body(_inline_local_images(markdown_text))
    if audit_highlights or audit_severe:
        body = apply_audit_highlights(
            body, moderate=audit_highlights, severe=audit_severe,
        )
    extra_css = _AUDIT_HIGHLIGHT_CSS if (audit_highlights or audit_severe) else ""
    legend = ""
    if audit_highlights or audit_severe:
        legend = (
            '<div class="audit-legend">'
            "<strong>Audit highlights</strong> — "
            '<mark class="audit-flag">amber</mark> template / rhythm flags · '
            '<mark class="audit-flag-severe">red</mark> source overlap / repeated phrases'
            "</div>"
        )
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Preview — {tpl.name}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>{tpl.css}{extra_css}</style>
</head>
<body class="paper-preview">
  {legend}{body}
</body>
</html>"""


def save_pdf(
    markdown_text: str,
    pdf_path: pathlib.Path,
    template_id: str = "classic",
) -> pathlib.Path:
    """Write markdown to PDF using the selected print template."""
    tpl = get_print_template(template_id)
    html = markdown_to_html_body(markdown_text)
    html = re.sub(r"<img ", f'<img width="{_IMG_WIDTH}" ', html)

    pdf = FPDF(format="A4")
    pdf.set_auto_page_break(auto=True, margin=tpl.margin_tb)
    pdf.set_margins(tpl.margin_lr, tpl.margin_tb, tpl.margin_lr)
    pdf.add_page()
    pdf.set_font(tpl.pdf_font, size=tpl.pdf_size)
    pdf.write_html(html)
    pdf.output(str(pdf_path))
    return pdf_path
