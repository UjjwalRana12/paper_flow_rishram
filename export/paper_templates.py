"""Print / preview templates for the finished research paper."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class PrintTemplate:
    id: str
    name: str
    description: str
    preview_color: str  # UI accent
    font_family: str
    pdf_font: str  # fpdf2 core font
    pdf_size: int
    margin_lr: int
    margin_tb: int
    css: str


def _base_css(vars: dict[str, str], template_id: str = "classic") -> str:
    extras = {
        "ieee": """
    body.template-ieee { border-top: 4px solid #00629b; }
    body.template-ieee h1 { text-transform: uppercase; letter-spacing: 0.04em; }
    body.template-ieee h2 { text-transform: uppercase; font-size: 0.95em; }
    """,
        "modern": """
    body.template-modern { background: linear-gradient(180deg, #f9fafb 0%, #fff 120px); }
    body.template-modern h2 { border-left: 4px solid #6366f1; padding-left: 0.65em; }
    body.template-modern p:first-of-type { font-size: 1.05em; color: #374151; }
    """,
        "portfolio": """
    body.template-portfolio h1 { font-weight: 400; letter-spacing: 0.08em; text-transform: uppercase; }
    body.template-portfolio h2 { font-style: italic; font-weight: 500; }
    body.template-portfolio img { box-shadow: 0 8px 24px rgba(0,0,0,0.12); }
    """,
        "classic": """
    body.template-classic h2:first-of-type { margin-top: 0.5em; }
    body.template-classic p { hyphens: auto; }
    """,
    }.get(template_id, "")
    return f"""
    * {{ box-sizing: border-box; }}
    body {{
      font-family: {vars['font']};
      font-size: {vars['size']};
      line-height: {vars['line']};
      color: #1a1a1a;
      max-width: {vars['width']};
      margin: 0 auto;
      padding: {vars['pad']};
      background: #fff;
    }}
    h1 {{
      font-size: {vars['h1']};
      font-weight: {vars['h1w']};
      text-align: {vars['h1align']};
      margin: 0 0 0.5em;
      color: {vars['h1color']};
      letter-spacing: {vars['h1track']};
    }}
    h2 {{
      font-size: {vars['h2']};
      font-weight: 600;
      margin: 1.6em 0 0.5em;
      color: {vars['h2color']};
      border-bottom: {vars['h2border']};
      padding-bottom: 0.25em;
    }}
    p {{ margin: 0 0 0.9em; text-align: {vars['palign']}; }}
    em {{ color: #555; font-style: italic; }}
    img {{
      max-width: 100%;
      height: auto;
      display: block;
      margin: 1.2em auto;
      border-radius: {vars['imgr']};
    }}
    ul, ol {{ margin: 0.5em 0 1em 1.4em; }}
    .meta {{
      text-align: {vars['h1align']};
      color: #666;
      font-size: 0.9em;
      margin-bottom: 2em;
      font-style: italic;
    }}
    .references h2 {{ border: none; }}
    @media print {{
      body {{ padding: 0; }}
    }}
    {extras}
    """


PRINT_TEMPLATES: dict[str, PrintTemplate] = {
    "classic": PrintTemplate(
        id="classic",
        name="Classic Academic",
        description="Traditional serif layout — ideal for journals and theses.",
        preview_color="#1e3a5f",
        font_family="Georgia, 'Times New Roman', serif",
        pdf_font="Times",
        pdf_size=12,
        margin_lr=25,
        margin_tb=22,
        css=_base_css({
            "font": "Georgia, 'Times New Roman', serif",
            "size": "12pt",
            "line": "1.75",
            "width": "720px",
            "pad": "48px 40px",
            "h1": "1.55em",
            "h1w": "700",
            "h1align": "center",
            "h1color": "#111",
            "h1track": "0.01em",
            "h2": "1.15em",
            "h2color": "#222",
            "h2border": "1px solid #ddd",
            "palign": "justify",
            "imgr": "0",
        }, "classic"),
    ),
    "ieee": PrintTemplate(
        id="ieee",
        name="IEEE Conference",
        description="Compact technical style — CS and engineering papers.",
        preview_color="#00629b",
        font_family="Arial, Helvetica, sans-serif",
        pdf_font="Helvetica",
        pdf_size=10,
        margin_lr=18,
        margin_tb=16,
        css=_base_css({
            "font": "Arial, Helvetica, sans-serif",
            "size": "10.5pt",
            "line": "1.5",
            "width": "680px",
            "pad": "36px 32px",
            "h1": "1.35em",
            "h1w": "700",
            "h1align": "left",
            "h1color": "#003366",
            "h1track": "0",
            "h2": "1.05em",
            "h2color": "#003366",
            "h2border": "2px solid #00629b",
            "palign": "left",
            "imgr": "2px",
        }, "ieee"),
    ),
    "modern": PrintTemplate(
        id="modern",
        name="Modern Journal",
        description="Clean open layout with generous whitespace.",
        preview_color="#6366f1",
        font_family="'Inter', system-ui, sans-serif",
        pdf_font="Helvetica",
        pdf_size=11,
        margin_lr=28,
        margin_tb=24,
        css=_base_css({
            "font": "'Inter', system-ui, sans-serif",
            "size": "11.5pt",
            "line": "1.8",
            "width": "700px",
            "pad": "56px 48px",
            "h1": "1.75em",
            "h1w": "600",
            "h1align": "left",
            "h1color": "#111827",
            "h1track": "-0.02em",
            "h2": "1.1em",
            "h2color": "#4f46e5",
            "h2border": "none",
            "palign": "left",
            "imgr": "8px",
        }, "modern"),
    ),
    "portfolio": PrintTemplate(
        id="portfolio",
        name="Architecture Portfolio",
        description="Editorial layout — emphasises figures and design narrative.",
        preview_color="#c2410c",
        font_family="'Palatino Linotype', Palatino, serif",
        pdf_font="Times",
        pdf_size=11,
        margin_lr=22,
        margin_tb=20,
        css=_base_css({
            "font": "'Palatino Linotype', Palatino, serif",
            "size": "11.5pt",
            "line": "1.7",
            "width": "740px",
            "pad": "40px 36px",
            "h1": "2em",
            "h1w": "400",
            "h1align": "center",
            "h1color": "#9a3412",
            "h1track": "0.04em",
            "h2": "1.2em",
            "h2color": "#292524",
            "h2border": "none",
            "palign": "left",
            "imgr": "4px",
        }, "portfolio"),
    ),
}


def list_print_templates() -> list[dict]:
    return [
        {
            "id": t.id,
            "name": t.name,
            "description": t.description,
            "preview_color": t.preview_color,
        }
        for t in PRINT_TEMPLATES.values()
    ]


def get_print_template(template_id: str) -> PrintTemplate:
    tid = template_id if template_id in PRINT_TEMPLATES else "classic"
    return PRINT_TEMPLATES[tid]
