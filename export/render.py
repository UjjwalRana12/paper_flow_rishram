"""Render the finished Markdown paper to HTML preview and PDF."""

from __future__ import annotations

import pathlib
import re

import markdown as md
from fpdf import FPDF

from export.paper_templates import get_print_template

_IMG_WIDTH = 460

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


def render_preview_html(markdown_text: str, template_id: str = "classic") -> str:
    """Full HTML page for in-browser preview."""
    tpl = get_print_template(template_id)
    body = markdown_to_html_body(markdown_text)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Preview — {tpl.name}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>{tpl.css}</style>
</head>
<body class="paper-preview">
  {body}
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
